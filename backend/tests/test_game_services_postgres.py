"""Signed HTTP, genuine PostgreSQL locks/migration and local diagnostics only."""
import asyncio
import json
import uuid
from datetime import timedelta

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import func, select, text

from app import game_services as service
from app.config import Settings, get_settings
from app.models import (AdminAction, GameServiceOperation, GameServiceSettings,
                        Notification, User, Wallet, WalletTransaction)
from test_catalog_and_acceptance_postgres import client_app, headers
from test_referral_bonus_postgres import apply_revisions, isolated_pg, signed_login
from test_game_services import definitions, parameters


async def seed(sessions, user_id, balance=100):
    async with sessions() as session, session.begin():
        session.add(GameServiceSettings(id=1, enabled=True, default_price_af=10, version=1))
        session.add_all(definitions())
        wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user_id))
        wallet.purchased_balance = balance


async def request_payload(sessions, user, code="garage_inspect", request_id=None):
    async with sessions() as session:
        quote = await service.quote_operation(session, user, service.QuotePayload(service_code=code, parameters=parameters(code)))
    return service.StartPayload(service_code=code, parameters=parameters(code), request_id=request_id or uuid.uuid4(),
                                quote_fingerprint=quote["quote_fingerprint"])


@pytest.mark.asyncio
async def test_parallel_replay_reserves_once_worker_once_and_completion_has_no_second_visible_debit():
    async with isolated_pg() as (_, sessions):
        user = await signed_login(sessions, 100501)
        await seed(sessions, user.id)
        payload = await request_payload(sessions, user)
        async def create():
            async with sessions() as session:
                row, replayed = await service.create_operation(session, user.id, payload)
                return row.id, replayed
        results = await asyncio.wait_for(asyncio.gather(*(create() for _ in range(12))), 20)
        assert len({row[0] for row in results}) == 1 and sum(not row[1] for row in results) == 1
        operation_id = results[0][0]
        async def execute():
            async with sessions() as session:
                return await service.process_operation(session, operation_id)
        await asyncio.wait_for(asyncio.gather(*(execute() for _ in range(8))), 20)
        assert (await create())[1]
        async with sessions() as session:
            operation = await session.get(GameServiceOperation, operation_id)
            assert operation.status == "succeeded" and operation.result["readonly"]
            assert "never-save" not in json.dumps(operation.parameters) and "account_uid" not in json.dumps(operation.parameters)
            wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
            assert wallet.available_balance == 90 and wallet.frozen_balance == 0
            assert await session.scalar(select(func.count()).select_from(WalletTransaction)) == 2
            assert await session.scalar(select(func.sum(WalletTransaction.amount))) == -10
            assert (await session.get(WalletTransaction, operation.completed_ledger_id)).amount == 0
            assert await session.scalar(select(func.count()).select_from(Notification)) == 1


@pytest.mark.asyncio
async def test_two_distinct_jobs_cannot_overdraw_last_ten_af():
    async with isolated_pg() as (_, sessions):
        user = await signed_login(sessions, 100511)
        await seed(sessions, user.id, 10)
        first, second = [await request_payload(sessions, user) for _ in range(2)]
        async def create(payload):
            async with sessions() as session:
                try:
                    row, _ = await service.create_operation(session, user.id, payload)
                    return row.id
                except HTTPException as error:
                    return error.status_code
        outcomes = await asyncio.wait_for(asyncio.gather(create(first), create(second)), 15)
        assert sum(isinstance(value, uuid.UUID) for value in outcomes) == 1 and outcomes.count(402) == 1
        async with sessions() as session:
            wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
            assert wallet.available_balance == 0 and wallet.frozen_balance == 10
            assert await session.scalar(select(func.count()).select_from(GameServiceOperation)) == 1


@pytest.mark.asyncio
async def test_signed_api_admin_free_without_wallet_rbac_history_and_no_remote_flag_bypass():
    async with isolated_pg() as (_, sessions):
        user, other, admin, support = [await signed_login(sessions, number) for number in (100521, 100522, 100523, 100524)]
        await seed(sessions, user.id)
        async with sessions() as session, session.begin():
            await session.delete(await session.scalar(select(Wallet).where(Wallet.user_id == admin.id)))
        app = client_app(sessions)
        app.include_router(service.router)
        app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, bot_token="referral-test-token",
            admin_id=admin.telegram_id, support_telegram_ids={support.telegram_id}, debug=False)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://isolated") as client:
            assert (await client.get("/api/game-services")).status_code == 401
            catalog = await client.get("/api/game-services", headers=headers(user))
            assert catalog.status_code == 200 and "no-store" in catalog.headers["cache-control"]
            available = [item for item in catalog.json()["services"] if item["available"]]
            assert len(available) == 2 and {item["price_af"] for item in available} == {10}
            assert all(item["price_override_af"] is None for item in available)
            remote = next(item["code"] for item in catalog.json()["services"] if not item["approved"])
            for actor in (user, support):
                assert (await client.get("/api/admin/game-services", headers=headers(actor))).status_code == 403
            quote_data = {"service_code": "garage_inspect", "parameters": parameters()}
            admin_quote = (await client.post("/api/game-services/quote", headers=headers(admin), json=quote_data)).json()
            assert admin_quote["admin_free"] and admin_quote["price_af"] == 0 and admin_quote["available_af"] is None
            command = {**quote_data, "request_id": str(uuid.uuid4()), "quote_fingerprint": admin_quote["quote_fingerprint"]}
            result = await client.post("/api/game-services/operations", headers=headers(admin), json=command)
            assert result.status_code == 200 and result.json()["price_af"] == 0
            admin_operation_id = uuid.UUID(result.json()["id"])
            async with sessions() as session:
                assert await service.process_operation(session, admin_operation_id)
            assert (await client.get(f"/api/game-services/operations/{admin_operation_id}", headers=headers(user))).status_code == 404
            admin_result = await client.get(f"/api/game-services/operations/{admin_operation_id}", headers=headers(admin))
            assert admin_result.json()["status"] == "succeeded" and admin_result.json()["admin_free"]
            assert (await client.get(f"/api/game-services/operations/by-request/{command['request_id']}", headers=headers(admin))).json()["id"] == str(admin_operation_id)
            support_quote = await client.post("/api/game-services/quote", headers=headers(support), json=quote_data)
            assert support_quote.json()["price_af"] == 10 and not support_quote.json()["admin_free"]
            forged = await client.post("/api/game-services/operations", headers=headers(user), json={**command, "admin_free": True, "price_af": 0})
            assert forged.status_code == 422 and "never-save" not in forged.text
            blocked = await client.post("/api/game-services/quote", headers=headers(admin), json={"service_code": remote, "parameters": {}})
            assert blocked.status_code == 409
            remote_enable = await client.put(f"/api/admin/game-services/definitions/{remote}", headers=headers(admin),
                json={"enabled": True, "price_override_af": None, "request_id": str(uuid.uuid4()), "confirmed": True, "reason": "Cannot bypass an absent executor"})
            assert remote_enable.status_code == 409
            settings = {"enabled": True, "default_price_af": 12, "request_id": str(uuid.uuid4()), "confirmed": True, "reason": "Explicit new uniform price"}
            assert (await client.put("/api/admin/game-services/settings", headers=headers(user), json=settings)).status_code == 403
            assert (await client.put("/api/admin/game-services/settings", headers=headers(admin), json={**settings, "confirmed": False})).status_code == 422
            assert not (await client.put("/api/admin/game-services/settings", headers=headers(admin), json=settings)).json()["replayed"]
            assert (await client.put("/api/admin/game-services/settings", headers=headers(admin), json=settings)).json()["replayed"]
            own_history = (await client.get("/api/game-services/operations?limit=1", headers=headers(admin))).json()
            assert own_history["counts"]["succeeded"] == own_history["counts"]["total"] == 1
            assert own_history["items"][0]["result"] is None and own_history["items"][0]["result_available"]
            assert (await client.get("/api/game-services/operations", headers=headers(other))).json()["items"] == []
        async with sessions() as session:
            assert await session.scalar(select(func.count()).select_from(WalletTransaction)) == 0
            assert await session.scalar(select(func.count()).select_from(AdminAction)) == 1


@pytest.mark.asyncio
async def test_worker_recipient_first_lease_recovery_and_late_result_cannot_double_settle():
    async with isolated_pg() as (_, sessions):
        user = await signed_login(sessions, 100531)
        await seed(sessions, user.id)
        payload = await request_payload(sessions, user)
        async with sessions() as session:
            row, _ = await service.create_operation(session, user.id, payload)
            operation_id = row.id
        async with sessions() as busy, busy.begin():
            await busy.scalar(select(User).where(User.id == user.id).with_for_update())
            async with sessions() as worker:
                assert not await asyncio.wait_for(service.process_operation(worker, operation_id), 3)
        async with sessions() as session:
            old_claim = await service.claim_operation(session, operation_id)
        async with sessions() as session, session.begin():
            (await session.get(GameServiceOperation, operation_id)).claimed_at = service.now_utc() - timedelta(seconds=61)
        async with sessions() as session:
            assert await service.process_operation(session, operation_id)
        async with sessions() as session:
            assert not await service.settle_operation(session, operation_id, user.id, old_claim[1], "failed_released")
        async with sessions() as session:
            row = await session.get(GameServiceOperation, operation_id)
            assert row.status == "succeeded" and row.attempts == 2
            assert await session.scalar(select(func.count()).select_from(WalletTransaction)) == 2


@pytest.mark.asyncio
async def test_additive_migration_one_central_price_no_overrides_and_existing_wallet_unchanged():
    async with isolated_pg(tables=False) as (engine, _):
        async with engine.begin() as connection:
            await connection.run_sync(lambda sync: apply_revisions(sync, target="0058_withdrawal_methods_vip"))
            user_id, wallet_id = uuid.uuid4(), uuid.uuid4()
            await connection.execute(text("INSERT INTO users(id,telegram_id,role,first_name,is_blocked) VALUES(:id,100541,'user','Existing',false)"), {"id": user_id})
            await connection.execute(text("INSERT INTO wallets(id,user_id,purchased_balance,earned_balance,purchased_frozen_balance,earned_frozen_balance,total_earned,version) VALUES(:id,:user,100,0,0,0,0,0)"), {"id": wallet_id, "user": user_id})
            await connection.run_sync(lambda sync: apply_revisions(sync, target="0059_game_services", after="0058_withdrawal_methods_vip"))
            assert await connection.scalar(text("SELECT default_price_af FROM game_service_settings WHERE id=1")) == 10
            rows = (await connection.execute(text("SELECT code,enabled,price_override_af FROM game_service_definitions ORDER BY code"))).all()
            assert rows == [("garage_compare", True, None), ("garage_inspect", True, None)]
            assert await connection.scalar(text("SELECT purchased_balance FROM wallets WHERE id=:id"), {"id": wallet_id}) == 100
            assert await connection.scalar(text("SELECT count(*) FROM game_service_operations")) == 0
