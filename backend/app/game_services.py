"""Approved local utilities, durable jobs and the existing source-preserving AF wallet.

No imported Telegram bot, game login, external executor, or client-owned status.
Lock order: User -> configuration/Operation -> Wallet -> Notification. Local
executors run outside DB transactions and may be safely recovered after restart.
"""
import asyncio
import hashlib
import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import func, or_, select, text

from .auth import get_current_user, require_admin
from .database import AsyncSession, SessionLocal, get_session
from .game_service_adapters import execute_local, normalize_parameters
from .game_service_catalog import APPROVED_LOCAL_CODES, CATEGORIES, SERVICES
from .models import (AdminAction, GameServiceAdminCommand, GameServiceDefinition,
                     GameServiceOperation, GameServiceSettings, Notification, User, Wallet)
from .services import (consume_purchase_hold, hold_for_purchase, money,
                       release_purchase_hold, wallet_snapshot, wallet_transaction)

async def private_response(response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Vary"] = "X-Telegram-Init-Data"


router = APIRouter(prefix="/api", tags=["game-services"], dependencies=[Depends(private_response)])
logger = logging.getLogger("autoflow.game_services")
MAX_BODY_BYTES = 5 * 1024 * 1024
STATES = ("queued", "running", "succeeded", "failed_released", "review_required")
ZERO_FUNDING = (Decimal(0), Decimal(0), Decimal(0))


def now_utc():
    return datetime.now(UTC)


def utc(value):
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=True,
                                     separators=(",", ":")).encode()).hexdigest()


def metadata(code):
    item = next((item for item in SERVICES if item["code"] == code), None)
    if not item:
        raise HTTPException(404, "Услуга не найдена")
    return item


def approved(code):
    return code in APPROVED_LOCAL_CODES and any(item["code"] == code and item.get("adapter") == code for item in SERVICES)


def safe_parameters(code, parameters):
    metadata(code)
    if not approved(code):
        raise HTTPException(409, {"code": "game_service_unavailable", "message":
            "Для этой операции пока не подключён проверенный исполнитель. Средства не списаны."})
    try:
        return normalize_parameters(code, parameters)
    except (ValueError, TypeError, RecursionError):
        raise HTTPException(422, "Проверьте JSON гаража и поля формы. Данные не сохранены, средства не списаны.") from None


async def payload_from(request, model):
    """Bound the wire body before JSON parsing; never reflect validation input."""
    parts, size = [], 0
    async for part in request.stream():
        size += len(part)
        if size > MAX_BODY_BYTES:
            raise HTTPException(413, "Слишком большой запрос. Уменьшите JSON гаража.")
        parts.append(part)
    try:
        return model.model_validate(json.loads(b"".join(parts)))
    except (ValueError, TypeError, ValidationError, RecursionError):
        raise HTTPException(422, "Некорректный запрос. Проверьте поля формы.") from None


def price_for(user, settings, definition):
    if user.role == "admin":
        return money(0)
    return money(definition.price_override_af if definition.price_override_af is not None else settings.default_price_af)


def funding_values(wallet, price):
    if not price:
        return ZERO_FUNDING
    bonus = min(money(wallet.bonus_balance or 0) if wallet else Decimal(0), price)
    purchased = min(money(wallet.purchased_balance or 0) if wallet else Decimal(0), price - bonus)
    earned = min(money(wallet.earned_balance or 0) if wallet else Decimal(0), price - bonus - purchased)
    return purchased, earned, bonus


def quote_digest(user, settings, definition, parameters, price, funding):
    return digest({"user_id": str(user.id), "admin_free": user.role == "admin", "service_code": definition.code,
                   "settings_version": settings.version, "definition_version": definition.version,
                   "parameter_digest": digest(parameters), "price_af": str(price),
                   "funding": [str(money(value)) for value in funding]})


async def configuration(session, code, lock=False):
    metadata(code)
    if not approved(code):
        safe_parameters(code, {})  # Same unconditional executor gate, including admins.
    settings_query = select(GameServiceSettings).where(GameServiceSettings.id == 1)
    definition_query = select(GameServiceDefinition).where(GameServiceDefinition.code == code)
    if lock:
        settings_query = settings_query.with_for_update(read=True).execution_options(populate_existing=True)
        definition_query = definition_query.with_for_update(read=True).execution_options(populate_existing=True)
    settings = await session.scalar(settings_query)
    definition = await session.scalar(definition_query)
    if not settings or not definition:
        raise HTTPException(503, "Условия услуги ещё не настроены. Попробуйте позже.")
    if not settings.enabled or not definition.enabled:
        raise HTTPException(409, {"code": "game_service_disabled", "message": "Услуга временно отключена. Средства не списаны."})
    return settings, definition


async def lock_user(session, user_id, *, skip_locked=False):
    user = await session.scalar(select(User).where(User.id == user_id)
        .with_for_update(key_share=True, skip_locked=skip_locked).execution_options(populate_existing=True))
    if not user:
        if skip_locked:
            return None
        raise HTTPException(404, "Пользователь не найден")
    if user.is_blocked:
        raise HTTPException(403, "Пользователь заблокирован")
    return user


class QuotePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    service_code: str = Field(min_length=1, max_length=64, pattern=r"^[a-z0-9_]+$")
    parameters: dict


class StartPayload(QuotePayload):
    request_id: uuid.UUID
    quote_fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")


async def quote_operation(session, user, payload):
    parameters = safe_parameters(payload.service_code, payload.parameters)
    settings, definition = await configuration(session, payload.service_code)
    price = price_for(user, settings, definition)
    # Admin privileges are decided by server auth, before ANY wallet lookup.
    wallet = (await session.scalar(select(Wallet).where(Wallet.user_id == user.id))) if user.role != "admin" else None
    funding = funding_values(wallet, price)
    available = money(wallet.available_balance if wallet else 0)
    missing = money(max(Decimal(0), price - available))
    return {"server_now": now_utc(), "service_code": payload.service_code, "price_af": price,
            "admin_free": user.role == "admin", "quote_fingerprint": quote_digest(user, settings, definition, parameters, price, funding),
            "funding": dict(zip(("purchased", "earned", "bonus"), funding)),
            "available_af": None if user.role == "admin" else available, "missing_af": missing,
            "can_execute": missing == 0}


async def create_operation(session, user_id, payload):
    parameters = safe_parameters(payload.service_code, payload.parameters)
    parameter_digest = digest(parameters)
    async with session.begin():
        user = await lock_user(session, user_id)
        old = await session.scalar(select(GameServiceOperation).where(GameServiceOperation.user_id == user_id,
            GameServiceOperation.request_id == payload.request_id))
        if old:
            if old.service_code != payload.service_code or old.parameter_digest != parameter_digest or old.quote_fingerprint != payload.quote_fingerprint:
                raise HTTPException(409, {"code": "game_service_request_conflict", "message":
                    "Этот запрос уже связан с другой операцией. Откройте её историю или начните новую операцию."})
            return old, True
        settings, definition = await configuration(session, payload.service_code, lock=True)
        price = price_for(user, settings, definition)
        wallet = (await session.scalar(select(Wallet).where(Wallet.user_id == user_id).with_for_update()
                  .execution_options(populate_existing=True))) if user.role != "admin" else None
        funding = funding_values(wallet, price)
        available = money(wallet.available_balance if wallet else 0)
        if price and (not wallet or available < price):
            raise HTTPException(402, {"code": "insufficient_af_coins", "purpose": "game_service",
                "message": "Недостаточно AF Coins. Пополните баланс.", "price_af": str(price),
                "available_af": str(available), "missing_af": str(money(price - available))})
        if payload.quote_fingerprint != quote_digest(user, settings, definition, parameters, price, funding):
            raise HTTPException(409, {"code": "game_service_quote_changed", "message":
                "Стоимость или источники оплаты изменились. Проверьте новый расчёт перед подтверждением."})
        operation = GameServiceOperation(id=uuid.uuid4(), user_id=user_id, request_id=payload.request_id,
            service_code=definition.code, title=metadata(definition.code)["title"], parameters=parameters,
            parameter_digest=parameter_digest, quote_fingerprint=payload.quote_fingerprint, price_af=price,
            admin_free=user.role == "admin", funding_purchased=funding[0], funding_earned=funding[1],
            funding_bonus=funding[2], status="queued", stage="queued", attempts=0)
        if price:
            before = wallet_snapshot(wallet)
            actual_funding = hold_for_purchase(wallet, price)
            if actual_funding != funding:
                raise HTTPException(409, "Источники резерва не совпадают")
            wallet.version += 1
            entry = wallet_transaction(wallet, "game_service_reserved", -price, *before,
                f"Резерв для услуги «{operation.title}»: {price} AF", external_reference=f"game-service:{operation.id}:reserve", funding=funding)
            entry.id = uuid.uuid4()
            session.add(entry)
            await session.flush()
            operation.reserved_ledger_id = entry.id
        session.add(operation)
        await session.flush()
    return operation, False


def operation_output(operation, *, result=False, identity=None):
    value = {key: getattr(operation, key) for key in (
        "id", "request_id", "service_code", "title", "status", "stage", "price_af", "admin_free",
        "created_at", "started_at", "finished_at", "error_code", "error_message")}
    value.update(result=operation.result if result else None, result_available=operation.status == "succeeded")
    if identity:
        value.update(user_id=identity.id, name=" ".join(filter(None, (identity.first_name, identity.last_name))),
                     username=identity.username, telegram_id=identity.telegram_id)
    return value


async def catalog_output(session, user):
    settings = await session.get(GameServiceSettings, 1)
    definitions = {row.code: row for row in (await session.scalars(select(GameServiceDefinition))).all()}
    services = []
    for source in SERVICES:
        definition = definitions.get(source["code"])
        allowed = approved(source["code"])
        enabled = bool(definition and definition.enabled)
        available = bool(settings and settings.enabled and enabled and allowed)
        reason = None
        if not allowed:
            reason = source.get("unavailable_reason") or "Проверенный исполнитель этой операции пока не подключён."
        elif not settings or not settings.enabled:
            reason = "Раздел временно отключён."
        elif not enabled:
            reason = "Услуга временно отключена."
        value = {key: source.get(key) for key in ("code", "title", "category", "description")}
        value.update(approved=allowed, enabled=enabled, available=available, disabled_reason=reason,
            price_override_af=definition.price_override_af if definition else None,
            price_af=price_for(user, settings, definition) if settings and definition else (0 if user.role == "admin" else settings.default_price_af if settings else None))
        services.append(value)
    return {"server_now": now_utc(), "enabled": bool(settings and settings.enabled),
            "default_price_af": settings.default_price_af if settings else None,
            "admin_free": user.role == "admin", "categories": CATEGORIES, "services": services}


@router.get("/game-services")
async def catalog(response: Response, user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)):
    response.headers["Cache-Control"] = "private, no-store"
    return await catalog_output(session, user)


@router.post("/game-services/quote")
async def quote(request: Request, response: Response, user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)):
    response.headers["Cache-Control"] = "private, no-store"
    return await quote_operation(session, user, await payload_from(request, QuotePayload))


@router.post("/game-services/operations")
async def start(request: Request, response: Response, user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)):
    response.headers["Cache-Control"] = "private, no-store"
    operation, replayed = await create_operation(session, user.id, await payload_from(request, StartPayload))
    return {**operation_output(operation, result=True), "replayed": replayed}


async def counts_for(session, *conditions):
    rows = (await session.execute(select(GameServiceOperation.status, func.count()).where(*conditions)
                                  .group_by(GameServiceOperation.status))).all()
    counts = dict.fromkeys(STATES, 0)
    counts.update(dict(rows))
    return {**counts, "total": sum(counts.values())}


@router.get("/game-services/operations")
async def history(limit: int = Query(default=25, ge=1, le=100), offset: int = Query(default=0, ge=0, le=10000),
                  user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)):
    conditions = [GameServiceOperation.user_id == user.id]
    rows = list((await session.scalars(select(GameServiceOperation).where(*conditions)
        .order_by(GameServiceOperation.created_at.desc(), GameServiceOperation.id.desc()).offset(offset).limit(limit + 1))).all())
    return {"items": [operation_output(row) for row in rows[:limit]], "has_more": len(rows) > limit,
            "counts": await counts_for(session, *conditions)}


@router.get("/game-services/operations/by-request/{request_id}")
async def by_request(request_id: uuid.UUID, user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)):
    row = await session.scalar(select(GameServiceOperation).where(GameServiceOperation.user_id == user.id,
        GameServiceOperation.request_id == request_id))
    if not row:
        raise HTTPException(404, "Операция не найдена")
    return operation_output(row, result=True)


@router.get("/game-services/operations/{operation_id}")
async def detail(operation_id: uuid.UUID, user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)):
    row = await session.get(GameServiceOperation, operation_id)
    if not row or row.user_id != user.id and user.role != "admin":
        raise HTTPException(404, "Операция не найдена")
    return operation_output(row, result=True)


async def claim_operation(session, operation_id):
    async with session.begin():
        user_id = await session.scalar(select(GameServiceOperation.user_id).where(GameServiceOperation.id == operation_id))
        if not user_id:
            return None
        # Do not use auth lock_user: already paid work survives a user block and
        # must finish/release safely. Recipient-first ordering matches the outbox.
        user = await session.scalar(select(User.id).where(User.id == user_id).with_for_update(key_share=True, skip_locked=True))
        if user is None:
            return None
        row = await session.scalar(select(GameServiceOperation).where(GameServiceOperation.id == operation_id)
            .with_for_update(skip_locked=True).execution_options(populate_existing=True))
        stale = row and row.status == "running" and row.claimed_at and utc(row.claimed_at) <= now_utc() - timedelta(seconds=60)
        if not row or row.status != "queued" and not stale:
            return None
        if not approved(row.service_code):
            row.status, row.stage = "review_required", "review_required"
            row.error_code, row.error_message = "executor_unavailable", "Исполнитель операции недоступен. Требуется проверка."
            return None
        row.status, row.stage = "running", "processing"
        row.claim_token, row.claimed_at = uuid.uuid4(), now_utc()
        row.started_at = row.started_at or row.claimed_at
        row.attempts += 1
        return row.user_id, row.claim_token, row.service_code, row.parameters


def result_is_safe(result):
    """Defense in depth: no credential-shaped keys can enter history/results."""
    if not isinstance(result, dict):
        return False
    try:
        encoded = json.dumps(result, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    except (ValueError, TypeError, RecursionError):
        return False
    if len(encoded.encode()) > 2 * 1024 * 1024:
        return False
    forbidden = ("password", "passwd", "token", "email", "account_uid", "refresh", "credential", "secret")
    pending = [result]
    while pending:
        value = pending.pop()
        if isinstance(value, dict):
            if any(any(part in str(key).lower() for part in forbidden) for key in value):
                return False
            pending.extend(value.values())
        elif isinstance(value, list):
            pending.extend(value)
    return True


async def settle_operation(session, operation_id, user_id, claim_token, outcome, result=None):
    async with session.begin():
        await session.scalar(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
        row = await session.scalar(select(GameServiceOperation).where(GameServiceOperation.id == operation_id)
            .with_for_update().execution_options(populate_existing=True))
        if not row or row.user_id != user_id or row.status != "running" or row.claim_token != claim_token:
            return False
        if outcome == "succeeded" and not result_is_safe(result):
            outcome = "review_required"
        if outcome == "review_required":
            row.status, row.stage = "review_required", "review_required"
            row.error_code = "execution_unconfirmed"
            row.error_message = ("Результат не подтверждён. Средства не списывались; повторная оплата не нужна." if row.admin_free else
                                 "Результат не подтверждён. Резерв сохранён до проверки; повторная оплата не нужна.")
            return True
        if outcome not in {"succeeded", "failed_released"}:
            raise ValueError("Unsupported internal outcome")
        if not row.admin_free:
            wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user_id).with_for_update()
                .execution_options(populate_existing=True))
            if not wallet:
                raise HTTPException(409, "Кошелёк резерва не найден")
            before = wallet_snapshot(wallet)
            funding = (row.funding_purchased, row.funding_earned, row.funding_bonus)
            if outcome == "succeeded":
                consume_purchase_hold(wallet, *funding)
                kind, amount, suffix = "game_service_completed", Decimal(0), "complete"
                description = f"Услуга «{row.title}» выполнена: {row.price_af} AF оплачены из резерва. Повторного списания нет."
            else:
                release_purchase_hold(wallet, *funding)
                kind, amount, suffix = "game_service_released", row.price_af, "release"
                description = f"Подтверждённая ошибка услуги «{row.title}»: резерв {row.price_af} AF возвращён в исходные источники."
            wallet.version += 1
            entry = wallet_transaction(wallet, kind, amount, *before, description,
                external_reference=f"game-service:{row.id}:{suffix}", funding=funding)
            entry.id = uuid.uuid4()
            session.add(entry)
            await session.flush()
            if outcome == "succeeded":
                row.completed_ledger_id = entry.id
            else:
                row.released_ledger_id = entry.id
        row.status, row.stage = outcome, "completed" if outcome == "succeeded" else "failed"
        row.finished_at = now_utc()
        row.result = result if outcome == "succeeded" else None
        row.error_code = None if outcome == "succeeded" else "operation_failed"
        row.error_message = None if outcome == "succeeded" else ("Операция не выполнена. Средства не списывались." if row.admin_free else "Операция не выполнена. Резерв AF возвращён на баланс.")
        session.add(Notification(user_id=user_id, notification_type="game_service_result",
            title="Результат игровой услуги", body=f"{row.title}: " + ("операция выполнена. Результат доступен в истории услуг." if outcome == "succeeded" else row.error_message),
            payload={"game_service_operation_id": str(row.id)}, delivery_status="pending"))
    return True


async def process_operation(session, operation_id):
    claimed = await claim_operation(session, operation_id)
    if not claimed:
        return False
    user_id, token, code, parameters = claimed
    try:
        result = await asyncio.to_thread(execute_local, code, parameters)
        outcome = "succeeded"
    except (ValueError, TypeError):
        # These adapters are pure local computations: a known validation failure
        # cannot have mutated a game account. No remote executor is reachable.
        outcome, result = "failed_released", None
    except Exception as exc:
        logger.error("game_service_result_unknown operation_id=%s error_type=%s", operation_id, type(exc).__name__)
        outcome, result = "review_required", None
    return await settle_operation(session, operation_id, user_id, token, outcome, result)


async def run_worker():
    while True:
        try:
            async with SessionLocal() as session:
                ids = list((await session.scalars(select(GameServiceOperation.id).where(or_(
                    GameServiceOperation.status == "queued", (GameServiceOperation.status == "running") &
                    (GameServiceOperation.claimed_at <= now_utc() - timedelta(seconds=60))))
                    .order_by(GameServiceOperation.created_at, GameServiceOperation.id).limit(20))).all())
            for operation_id in ids:
                async with SessionLocal() as session:
                    await process_operation(session, operation_id)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.error("game_service_worker_failed error_type=%s", type(exc).__name__)
        await asyncio.sleep(2)


class AdminBase(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: uuid.UUID
    confirmed: Literal[True]
    reason: str = Field(min_length=3, max_length=1000)


class SettingsPayload(AdminBase):
    enabled: bool
    default_price_af: Decimal = Field(gt=0, le=1000000, max_digits=18, decimal_places=2)


class DefinitionPayload(AdminBase):
    enabled: bool
    price_override_af: Decimal | None = Field(default=None, gt=0, le=1000000, max_digits=18, decimal_places=2)


def settings_output(settings):
    return {"enabled": settings.enabled, "default_price_af": str(money(settings.default_price_af)), "version": settings.version}


async def apply_admin(session, admin, payload, *, service_code=None, retry_id=None):
    if admin.role != "admin" or admin.is_blocked:
        raise HTTPException(403, "Требуются права администратора")
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise HTTPException(422, "Укажите причину")
    if service_code:
        metadata(service_code)
        if payload.enabled and not approved(service_code):
            raise HTTPException(409, "Нельзя включить услугу без подключённого проверенного исполнителя")
    values = payload.model_dump(mode="json", exclude={"request_id", "confirmed"})
    values.update(service_code=service_code, retry_id=str(retry_id) if retry_id else None)
    async with session.begin():
        # Serialize first insertion of an actor-scoped idempotency key before
        # locking a recipient (retry), matching all recipient-first workers.
        if session.bind.dialect.name == "postgresql":
            await session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
                {"key": f"game_service_admin:{admin.id}:{payload.request_id}"})
        old = await session.scalar(select(GameServiceAdminCommand).where(GameServiceAdminCommand.admin_id == admin.id,
            GameServiceAdminCommand.request_id == payload.request_id))
        if old:
            if old.parameters != values:
                raise HTTPException(409, "Идентификатор административного запроса уже используется")
            return {**old.result, "replayed": True}
        if retry_id:
            user_id = await session.scalar(select(GameServiceOperation.user_id).where(GameServiceOperation.id == retry_id))
            if not user_id:
                raise HTTPException(404, "Операция не найдена")
            await session.scalar(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
            operation = await session.scalar(select(GameServiceOperation).where(GameServiceOperation.id == retry_id)
                .with_for_update().execution_options(populate_existing=True))
            if operation.status != "review_required" or not approved(operation.service_code):
                raise HTTPException(409, "Можно повторно проверить только локальную операцию с неподтверждённым результатом")
            before = {"status": operation.status, "attempts": operation.attempts}
            operation.status, operation.stage = "queued", "queued"
            operation.error_code = operation.error_message = None
            after = {"operation_id": str(operation.id), "status": operation.status}
            target_type, target_id, action = "game_service_operation", operation.id, "game_service_retry"
        else:
            await session.scalar(select(User.id).where(User.id == admin.id).with_for_update(key_share=True))
            settings = await session.scalar(select(GameServiceSettings).where(GameServiceSettings.id == 1).with_for_update())
            if not settings:
                raise HTTPException(503, "Настройки игровых услуг не найдены. Проверьте миграции.")
            if service_code:
                definition = await session.scalar(select(GameServiceDefinition).where(GameServiceDefinition.code == service_code).with_for_update())
                before = ({"enabled": definition.enabled, "price_override_af": str(definition.price_override_af) if definition.price_override_af is not None else None,
                           "version": definition.version} if definition else None)
                if not definition:
                    definition = GameServiceDefinition(code=service_code, enabled=False, version=0)
                    session.add(definition)
                definition.enabled, definition.price_override_af = payload.enabled, payload.price_override_af
                definition.version += 1
                after = {"enabled": definition.enabled, "price_override_af": str(payload.price_override_af) if payload.price_override_af is not None else None,
                         "version": definition.version}
                target_type, target_id, action = "game_service_definition", None, "game_service_definition_changed"
            else:
                before = settings_output(settings)
                settings.enabled, settings.default_price_af = payload.enabled, money(payload.default_price_af)
                settings.version += 1
                after = settings_output(settings)
                target_type, target_id, action = "game_service_settings", None, "game_service_settings_changed"
        session.add(AdminAction(admin_id=admin.id, action=action, target_type=target_type, target_id=target_id,
            reason=reason, metadata_json={"before": before, "after": after, "service_code": service_code}))
        session.add(GameServiceAdminCommand(admin_id=admin.id, request_id=payload.request_id, parameters=values, result=after))
    return {**after, "replayed": False}


@router.get("/admin/game-services")
async def admin_overview(admin: User = Depends(require_admin), session: AsyncSession = Depends(get_session)):
    data = await catalog_output(session, admin)
    settings = await session.get(GameServiceSettings, 1)
    return {**data, "settings": settings_output(settings) if settings else None, "counts": await counts_for(session)}


@router.put("/admin/game-services/settings")
async def admin_settings(request: Request, admin: User = Depends(require_admin), session: AsyncSession = Depends(get_session)):
    return await apply_admin(session, admin, await payload_from(request, SettingsPayload))


@router.put("/admin/game-services/definitions/{service_code}")
async def admin_definition(service_code: str, request: Request, admin: User = Depends(require_admin), session: AsyncSession = Depends(get_session)):
    return await apply_admin(session, admin, await payload_from(request, DefinitionPayload), service_code=service_code)


@router.post("/admin/game-services/operations/{operation_id}/retry")
async def admin_retry(operation_id: uuid.UUID, request: Request, admin: User = Depends(require_admin), session: AsyncSession = Depends(get_session)):
    return await apply_admin(session, admin, await payload_from(request, AdminBase), retry_id=operation_id)


@router.get("/admin/game-services/operations")
async def admin_history(service_code: str | None = None, status: Literal["queued", "running", "succeeded", "failed_released", "review_required"] | None = None,
                        user_id: uuid.UUID | None = None, limit: int = Query(default=25, ge=1, le=100), offset: int = Query(default=0, ge=0, le=10000),
                        admin: User = Depends(require_admin), session: AsyncSession = Depends(get_session)):
    conditions = []
    if service_code:
        conditions.append(GameServiceOperation.service_code == service_code)
    if status:
        conditions.append(GameServiceOperation.status == status)
    if user_id:
        conditions.append(GameServiceOperation.user_id == user_id)
    rows = (await session.execute(select(GameServiceOperation, User).join(User, User.id == GameServiceOperation.user_id)
        .where(*conditions).order_by(GameServiceOperation.created_at.desc(), GameServiceOperation.id.desc()).offset(offset).limit(limit + 1))).all()
    return {"items": [operation_output(row, identity=user) for row, user in rows[:limit]],
            "has_more": len(rows) > limit, "counts": await counts_for(session, *conditions)}
