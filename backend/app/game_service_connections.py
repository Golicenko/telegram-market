"""Owner-bound, short-lived, encrypted CPM1 sessions. Passwords never persist."""

import hashlib
import hmac
import json
import re
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select

from .account_crypto import keyring, seal, unseal
from .auth import get_current_user
from .config import get_settings
from .database import AsyncSession, get_session
from .game_cpm1_provider import CPM1, ProviderFailure
from .models import (
    GameServiceConnection,
    GameServiceOperation,
    GameServiceSettings,
    User,
)


async def private_response(response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Vary"] = "X-Telegram-Init-Data"


router = APIRouter(
    prefix="/api/game-services/connections",
    tags=["game-services"],
    dependencies=[Depends(private_response)],
)


def now():
    return datetime.now(UTC)


def utc(value):
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def configured():
    if not re.fullmatch(
        r"AIza[A-Za-z0-9_-]{20,100}", get_settings().cpm_firebase_api_key
    ):
        return False
    try:
        keyring()
        return True
    except HTTPException:
        return False


def require_configured():
    if not configured():
        raise HTTPException(
            503,
            "Подключение CPM1 ещё не настроено: нужны CPM_FIREBASE_API_KEY и существующие ACCOUNT_SECRET_KEYS / ACCOUNT_SECRET_ACTIVE_KEY.",
        )


def private_digest(user_id, value):
    keys, active = keyring()
    raw = json.dumps(
        value, ensure_ascii=True, sort_keys=True, separators=(",", ":")
    ).encode()
    return hmac.new(
        keys[active],
        b"game-service-parameters:" + str(user_id).encode() + b":" + raw,
        hashlib.sha256,
    ).hexdigest()


def account_key(uid):
    return hashlib.sha256(("autoflow:cpm1:account:" + uid).encode()).hexdigest()


def context(row):
    return f"game-service-connection:{row.id}:{row.user_id}"


def snapshot(row):
    state = (
        "expired"
        if row.state in {"active", "connecting"} and utc(row.expires_at) <= now()
        else row.state
    )
    return {
        "id": row.id,
        "request_id": row.request_id,
        "state": state,
        "label": row.label,
        "created_at": row.created_at,
        "expires_at": row.expires_at,
    }


async def lock_user(session, user_id):
    user = await session.scalar(
        select(User)
        .where(User.id == user_id)
        .with_for_update(key_share=True)
        .execution_options(populate_existing=True)
    )
    if not user or user.is_blocked:
        raise HTTPException(403, "Доступ к подключению недоступен")
    return user


async def load_connection(session, user_id, connection_id):
    row = await session.scalar(
        select(GameServiceConnection)
        .where(GameServiceConnection.id == connection_id)
        .execution_options(populate_existing=True)
    )
    if not row or row.user_id != user_id:
        raise HTTPException(404, "Подключение не найдено")
    if (
        row.state != "active"
        or utc(row.expires_at) <= now()
        or not row.secret_ciphertext
    ):
        raise HTTPException(
            409,
            {
                "code": "game_session_expired",
                "message": "Войдите в игровой аккаунт ещё раз. Средства не списаны.",
            },
        )
    return row


async def identity_for(session, user_id, connection_id):
    row = await load_connection(session, user_id, connection_id)
    identity = unseal(context(row), row.secret_key_id, row.secret_ciphertext)
    if (
        not isinstance(identity, dict)
        or set(identity) != {"auth", "uid", "email"}
        or any(
            not isinstance(value, str) or not value or len(value) > 16000
            for value in identity.values()
        )
        or account_key(identity["uid"]) != row.account_key
    ):
        raise HTTPException(503, "Подключение требует повторного входа")
    return row, identity


class LoginPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: uuid.UUID
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128, repr=False)


async def connect(session, user_id, payload):
    require_configured()
    email = payload.email.strip()
    if not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", email):
        raise HTTPException(422, "Проверьте email игрового аккаунта")
    auth_digest = private_digest(
        user_id, {"email": email, "password": payload.password}
    )
    async with session.begin():
        user = await lock_user(session, user_id)
        old = await session.scalar(
            select(GameServiceConnection).where(
                GameServiceConnection.user_id == user_id,
                GameServiceConnection.request_id == payload.request_id,
            )
        )
        if old:
            if old.auth_digest != auth_digest:
                raise HTTPException(409, "Запрос уже связан с другим подключением")
            return snapshot(old)
        settings = await session.get(GameServiceSettings, 1)
        if not settings or not settings.enabled:
            raise HTTPException(409, "Раздел временно отключён")
        if user.role != "admin":
            recent = await session.scalar(
                select(func.count())
                .select_from(GameServiceConnection)
                .where(
                    GameServiceConnection.user_id == user_id,
                    GameServiceConnection.created_at > now() - timedelta(minutes=1),
                )
            )
            if recent >= 5:
                raise HTTPException(
                    429, "Слишком много попыток входа. Подождите минуту."
                )
        row = GameServiceConnection(
            id=uuid.uuid4(),
            user_id=user_id,
            request_id=payload.request_id,
            auth_digest=auth_digest,
            state="connecting",
            expires_at=now() + timedelta(minutes=2),
        )
        session.add(row)
        await session.flush()
        connection_id = row.id
    try:
        identity, seconds = await CPM1(get_settings().cpm_firebase_api_key).login(
            email, payload.password
        )
    except ProviderFailure:
        async with session.begin():
            await lock_user(session, user_id)
            row = await session.get(GameServiceConnection, connection_id)
            row.state = "failed"
        raise HTTPException(
            400,
            "Не удалось войти в CPM1. Проверьте данные или попробуйте позже. Пароль не сохранён.",
        ) from None
    finally:
        payload.password = ""
    async with session.begin():
        await lock_user(session, user_id)
        row = await session.get(GameServiceConnection, connection_id)
        if row.state != "connecting":
            raise HTTPException(409, "Подключение уже закрыто")
        row.secret_key_id, row.secret_ciphertext = seal(context(row), identity)
        local, domain = email.split("@", 1)
        row.label = local[:1] + "***@" + domain[:120]
        row.account_key, row.state = account_key(identity["uid"]), "active"
        row.expires_at = now() + timedelta(
            seconds=min(seconds - 30, get_settings().game_service_session_minutes * 60)
        )
        return snapshot(row)


@router.post("")
async def login(
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    # Generic bounded validation: never return a Pydantic error containing a password.
    chunks, total = [], 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > 16384:
            raise HTTPException(413, "Слишком большой запрос входа")
        chunks.append(chunk)
    try:
        payload = LoginPayload.model_validate(json.loads(b"".join(chunks)))
    except (ValueError, TypeError, RecursionError):
        raise HTTPException(422, "Проверьте поля входа") from None
    return await connect(session, user.id, payload)


@router.get("")
async def connections(
    user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)
):
    rows = (
        await session.scalars(
            select(GameServiceConnection)
            .where(
                GameServiceConnection.user_id == user.id,
                GameServiceConnection.state.in_(("active", "connecting")),
                GameServiceConnection.expires_at > now(),
            )
            .order_by(GameServiceConnection.created_at.desc())
            .limit(50)
        )
    ).all()
    return {"items": [snapshot(row) for row in rows], "configured": configured()}


@router.get("/by-request/{request_id}")
async def by_request(
    request_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    row = await session.scalar(
        select(GameServiceConnection).where(
            GameServiceConnection.user_id == user.id,
            GameServiceConnection.request_id == request_id,
        )
    )
    if not row:
        raise HTTPException(404, "Подключение не найдено")
    return snapshot(row)


@router.delete("/{connection_id}")
async def disconnect(
    connection_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    async with session.begin():
        await lock_user(session, user.id)
        row = await session.get(GameServiceConnection, connection_id)
        if not row or row.user_id != user.id:
            raise HTTPException(404, "Подключение не найдено")
        busy = await session.scalar(
            select(GameServiceOperation.id)
            .where(
                GameServiceOperation.connection_id == connection_id,
                GameServiceOperation.status.in_(("queued", "running")),
            )
            .limit(1)
        )
        if busy:
            raise HTTPException(
                409, "Дождитесь результата принятой операции перед отключением"
            )
        row.state, row.secret_ciphertext, row.secret_key_id = "revoked", None, None
    return {"id": connection_id, "state": "revoked"}
