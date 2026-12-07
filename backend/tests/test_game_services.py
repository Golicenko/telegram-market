"""Actual SQLite wallet/history/rollback, no original bot or external game account."""
# ruff: noqa: F811 -- imported pytest fixture
import json
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.schema import CreateTable

from app import game_services as service
from app.models import (AdminAction, GameServiceAdminCommand, GameServiceDefinition, GameServiceOperation,
                        GameServiceSettings, Notification, User, Wallet, WalletTransaction)
from test_chat_lifecycle_db import db as db


def definitions():
    return [GameServiceDefinition(code=code, enabled=True, price_override_af=None, version=1)
            for code in ("garage_inspect", "garage_compare")]


@pytest.fixture
def game_db(db):
    bridge, buyer, seller, listing = db
    bridge.bind = bridge.session.bind
    with bridge.bind.begin() as conn:
        for model in (GameServiceSettings, GameServiceDefinition, GameServiceOperation, GameServiceAdminCommand, AdminAction):
            conn.execute(CreateTable(model.__table__))
    with bridge.session.begin():
        bridge.session.add(GameServiceSettings(id=1, enabled=True, default_price_af=10, version=1))
        bridge.session.add_all(definitions())
    return bridge, buyer, seller, listing


def parameters(code="garage_inspect"):
    raw = json.dumps({"account_uid": "must-not-persist", "password": "never-save", "cars": [{"CarID": 7, "Name": "Test", "Vynils": [], "auth_token": "never-save"}]})
    return {"garage_json": raw} if code == "garage_inspect" else {"expected_json": raw, "actual_json": raw}


async def start_payload(bridge, user_id, code="garage_inspect", request_id=None):
    with bridge.session.begin():
        user = bridge.session.get(User, user_id)
        quote = await service.quote_operation(bridge, user, service.QuotePayload(service_code=code, parameters=parameters(code)))
    return service.StartPayload(service_code=code, parameters=parameters(code), request_id=request_id or uuid.uuid4(),
                                quote_fingerprint=quote["quote_fingerprint"])


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["garage_inspect", "garage_compare"])
async def test_ten_af_reserve_success_only_once_zero_completion_debit_and_safe_history(game_db, code):
    bridge, buyer, _, _ = game_db
    user_id = buyer.id
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        wallet.purchased_balance, wallet.earned_balance, wallet.bonus_balance = map(Decimal, (3, 5, 4))
    payload = await start_payload(bridge, user_id, code)
    operation, replayed = await service.create_operation(bridge, user_id, payload)
    assert not replayed and operation.price_af == 10 and operation.status == "queued"
    assert (operation.funding_purchased, operation.funding_earned, operation.funding_bonus) == (3, 3, 4)
    assert "never-save" not in json.dumps(operation.parameters) and "account_uid" not in json.dumps(operation.parameters)
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        assert wallet.available_balance == 2 and wallet.frozen_balance == 10
    assert (await service.create_operation(bridge, user_id, payload))[1]
    assert await service.process_operation(bridge, operation.id)
    assert not await service.process_operation(bridge, operation.id)
    assert (await service.create_operation(bridge, user_id, payload))[1]
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        assert wallet.available_balance == 2 and wallet.frozen_balance == 0
        assert wallet.total_earned == 0 and operation.status == "succeeded"
        entries = bridge.session.scalars(select(WalletTransaction).order_by(WalletTransaction.created_at, WalletTransaction.id)).all()
        assert len(entries) == 2 and sum(row.amount for row in entries) == -10
        completed = next(row for row in entries if row.transaction_type == "game_service_completed")
        assert completed.amount == 0 and completed.available_before == completed.available_after == 2
        assert completed.frozen_before == 10 and completed.frozen_after == 0
        assert operation.completed_ledger_id == completed.id
        assert bridge.session.scalar(select(func.count()).select_from(Notification)) == 1


@pytest.mark.asyncio
async def test_admin_free_without_wallet_lookup_or_market_usage_cap(game_db, monkeypatch):
    bridge, buyer, _, _ = game_db
    user_id = buyer.id
    with bridge.session.begin():
        buyer.role = "admin"
        bridge.session.delete(bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id)))
    original_scalar = bridge.scalar
    async def no_wallet(query):
        assert query.column_descriptions[0].get("entity") is not Wallet, "Free administrator must not query a wallet"
        return await original_scalar(query)
    monkeypatch.setattr(bridge, "scalar", no_wallet)
    ids = set()
    for _ in range(5):
        payload = await start_payload(bridge, user_id)
        operation, _ = await service.create_operation(bridge, user_id, payload)
        ids.add(operation.id)
        assert operation.price_af == 0 and operation.admin_free
        assert await service.process_operation(bridge, operation.id)
    assert len(ids) == 5
    with bridge.session.begin():
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 0
        assert bridge.session.scalar(select(func.count()).select_from(GameServiceOperation)) == 5


@pytest.mark.asyncio
async def test_confirmed_error_releases_exact_original_sources_and_error_does_not_echo_input(game_db, monkeypatch):
    bridge, buyer, _, _ = game_db
    user_id = buyer.id
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        wallet.purchased_balance, wallet.earned_balance, wallet.bonus_balance = map(Decimal, (3, 5, 4))
    payload = await start_payload(bridge, user_id)
    operation, _ = await service.create_operation(bridge, user_id, payload)
    def failed(*_):
        raise ValueError("a hypothetical private input must not be reflected")
    monkeypatch.setattr(service, "execute_local", failed)
    await service.process_operation(bridge, operation.id)
    assert operation.status == "failed_released" and "private input" not in operation.error_message
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        assert (wallet.purchased_balance, wallet.earned_balance, wallet.bonus_balance) == (3, 5, 4)
        assert wallet.frozen_balance == 0
        assert sum(bridge.session.scalars(select(WalletTransaction.amount)).all()) == 0
    assert not await service.process_operation(bridge, operation.id)


@pytest.mark.asyncio
async def test_unknown_stays_reserved_admin_retry_uses_same_reserve_then_completes(game_db, monkeypatch):
    bridge, buyer, admin, _ = game_db
    user_id, admin_id = buyer.id, admin.id
    with bridge.session.begin():
        admin.role = "admin"
    operation, _ = await service.create_operation(bridge, user_id, await start_payload(bridge, user_id))
    original = service.execute_local
    def unknown(*_):
        raise RuntimeError("unknown")
    monkeypatch.setattr(service, "execute_local", unknown)
    await service.process_operation(bridge, operation.id)
    assert operation.status == "review_required"
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 10
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 1
    command = service.AdminBase(request_id=uuid.uuid4(), reason="Retry deterministic local computation", confirmed=True)
    assert not (await service.apply_admin(bridge, admin, command, retry_id=operation.id))["replayed"]
    assert (await service.apply_admin(bridge, admin, command, retry_id=operation.id))["replayed"]
    monkeypatch.setattr(service, "execute_local", original)
    await service.process_operation(bridge, operation.id)
    with bridge.session.begin():
        assert bridge.session.get(User, admin_id).role == "admin"
        assert operation.status == "succeeded"
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 2
        assert bridge.session.scalar(select(func.count()).select_from(AdminAction)) == 1


@pytest.mark.asyncio
async def test_insufficient_price_source_change_and_stale_price_do_not_create_jobs(game_db):
    bridge, buyer, _, _ = game_db
    user_id = buyer.id
    payload = await start_payload(bridge, user_id)
    with bridge.session.begin():
        bridge.session.get(GameServiceSettings, 1).default_price_af = 11
        bridge.session.get(GameServiceSettings, 1).version += 1
    with pytest.raises(HTTPException) as error:
        await service.create_operation(bridge, user_id, payload)
    assert error.value.detail["code"] == "game_service_quote_changed"
    with bridge.session.begin():
        bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id)).purchased_balance = 0
    payload = await start_payload(bridge, user_id)
    with pytest.raises(HTTPException) as error:
        await service.create_operation(bridge, user_id, payload)
    assert error.value.status_code == 402
    with bridge.session.begin():
        assert bridge.session.scalar(select(func.count()).select_from(GameServiceOperation)) == 0
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 0


@pytest.mark.asyncio
async def test_disabled_remote_invalid_parameters_never_reserve_and_admin_cannot_enable_remote(game_db):
    bridge, buyer, admin, _ = game_db
    buyer_id, admin_id = buyer.id, admin.id
    with bridge.session.begin():
        admin.role = "admin"
    remote = next(item["code"] for item in service.SERVICES if not item["adapter"])
    with pytest.raises(HTTPException) as error:
        await service.quote_operation(bridge, admin, service.QuotePayload(service_code=remote, parameters={}))
    assert error.value.status_code == 409
    with pytest.raises(HTTPException):
        await service.apply_admin(bridge, admin, service.DefinitionPayload(request_id=uuid.uuid4(), reason="Attempt remote toggle", confirmed=True,
            enabled=True, price_override_af=None), service_code=remote)
    payload = service.StartPayload(service_code="garage_inspect", parameters={"password": "not-stored"}, request_id=uuid.uuid4(), quote_fingerprint="0" * 64)
    with pytest.raises(HTTPException) as error:
        await service.create_operation(bridge, buyer_id, payload)
    assert error.value.status_code == 422
    with bridge.session.begin():
        bridge.session.get(GameServiceSettings, 1).enabled = False
        assert bridge.session.get(User, admin_id).role == "admin"
    with pytest.raises(HTTPException) as error:
        await service.create_operation(bridge, buyer_id, await start_payload(bridge, buyer_id))
    assert error.value.status_code == 409
    with bridge.session.begin():
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 0


@pytest.mark.asyncio
async def test_restart_recovers_only_pure_local_running_job_and_no_late_double_settlement(game_db):
    bridge, buyer, _, _ = game_db
    user_id = buyer.id
    operation, _ = await service.create_operation(bridge, user_id, await start_payload(bridge, user_id))
    old_claim = await service.claim_operation(bridge, operation.id)
    with bridge.session.begin():
        operation.claimed_at = service.now_utc() - timedelta(seconds=61)
    assert await service.process_operation(bridge, operation.id)
    assert not await service.settle_operation(bridge, operation.id, old_claim[0], old_claim[1], "failed_released")
    with bridge.session.begin():
        assert operation.status == "succeeded" and operation.attempts == 2
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 2


@pytest.mark.asyncio
async def test_changed_funding_requires_new_confirmation_and_same_key_cannot_change_parameters(game_db):
    bridge, buyer, _, _ = game_db
    user_id = buyer.id
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        wallet.purchased_balance, wallet.bonus_balance = Decimal(100), Decimal(5)
    original = await start_payload(bridge, user_id)
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        wallet.purchased_balance, wallet.bonus_balance = Decimal(105), Decimal(0)
    with pytest.raises(HTTPException) as error:
        await service.create_operation(bridge, user_id, original)
    assert error.value.detail["code"] == "game_service_quote_changed"
    updated = await start_payload(bridge, user_id)
    operation, _ = await service.create_operation(bridge, user_id, updated)
    changed = updated.model_copy(update={"parameters": {"garage_json": '[{"CarID":8}]'}})
    with pytest.raises(HTTPException) as error:
        await service.create_operation(bridge, user_id, changed)
    assert error.value.detail["code"] == "game_service_request_conflict"
    with bridge.session.begin():
        assert bridge.session.get(GameServiceOperation, operation.id).status == "queued"
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 1


@pytest.mark.asyncio
async def test_one_global_price_and_optional_override_are_audited_and_do_not_reprice_existing_job(game_db):
    bridge, buyer, admin, _ = game_db
    user_id = buyer.id
    with bridge.session.begin():
        admin.role = "admin"
    operation, _ = await service.create_operation(bridge, user_id, await start_payload(bridge, user_id))
    global_command = service.SettingsPayload(enabled=True, default_price_af=15, request_id=uuid.uuid4(), confirmed=True, reason="Change uniform future price")
    assert not (await service.apply_admin(bridge, admin, global_command))["replayed"]
    assert (await service.apply_admin(bridge, admin, global_command))["replayed"]
    with bridge.session.begin():
        for code in ("garage_inspect", "garage_compare"):
            quote = await service.quote_operation(bridge, buyer, service.QuotePayload(service_code=code, parameters=parameters(code)))
            assert quote["price_af"] == 15
    override = service.DefinitionPayload(enabled=True, price_override_af=20, request_id=uuid.uuid4(), confirmed=True, reason="Explicit future service override")
    await service.apply_admin(bridge, admin, override, service_code="garage_compare")
    with bridge.session.begin():
        quote = await service.quote_operation(bridge, buyer, service.QuotePayload(service_code="garage_compare", parameters=parameters("garage_compare")))
        assert quote["price_af"] == 20
        assert operation.price_af == 10
    disabled = service.SettingsPayload(enabled=False, default_price_af=15, request_id=uuid.uuid4(), confirmed=True, reason="Stop new requests, keep paid work")
    await service.apply_admin(bridge, admin, disabled)
    assert await service.process_operation(bridge, operation.id)
    with bridge.session.begin():
        assert operation.status == "succeeded" and operation.price_af == 10
        assert bridge.session.scalar(select(func.count()).select_from(AdminAction)) == 3


@pytest.mark.asyncio
async def test_credential_shaped_or_nonfinite_result_is_not_saved_or_billed_again(game_db, monkeypatch):
    bridge, buyer, _, _ = game_db
    user_id = buyer.id
    operation, _ = await service.create_operation(bridge, user_id, await start_payload(bridge, user_id))
    monkeypatch.setattr(service, "execute_local", lambda *_: {"password": "not-stored"})
    await service.process_operation(bridge, operation.id)
    with bridge.session.begin():
        assert operation.status == "review_required" and operation.result is None
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 10
    assert not service.result_is_safe({"value": float("nan")})


@pytest.mark.asyncio
async def test_settlement_fails_closed_for_wrong_recipient_even_with_valid_claim(game_db):
    bridge, buyer, other, _ = game_db
    buyer_id, other_id = buyer.id, other.id
    operation, _ = await service.create_operation(bridge, buyer_id, await start_payload(bridge, buyer_id))
    claim = await service.claim_operation(bridge, operation.id)
    assert not await service.settle_operation(bridge, operation.id, other_id, claim[1], "failed_released")
    with bridge.session.begin():
        assert operation.status == "running"
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer_id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 10
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 1
    assert await service.settle_operation(bridge, operation.id, buyer_id, claim[1], "failed_released")
    with bridge.session.begin():
        assert operation.status == "failed_released"
        assert wallet.available_balance == 200 and wallet.frozen_balance == 0
