"""Integration projections: real isolated PostgreSQL, never a game-server call."""
import uuid

import pytest
from sqlalchemy import func, select

from app import game_services as service, owner_finance
from app.message_notifications import claim_delivery
from app.models import GameServiceOperation, Notification, User, Wallet, WalletTransaction
from test_game_services_postgres import request_payload, seed
from test_referral_bonus_postgres import isolated_pg, signed_login


@pytest.mark.asyncio
async def test_only_confirmed_paid_service_is_income_not_reserve_or_admin_free_use():
    async with isolated_pg() as (_, sessions):
        user = await signed_login(sessions, 101301)
        admin = await signed_login(sessions, 101302)
        await seed(sessions, user.id)
        payload = await request_payload(sessions, user)
        async with sessions() as session:
            paid, _ = await service.create_operation(session, user.id, payload)
        async with sessions() as session:
            report = await owner_finance.report_data(session, admin.id, all_time=True)
            assert report["summary"]["platform_income_af"] == "0.00"
            assert not any(row["key"] == "game_services" for row in report["sources"])
        async with sessions() as session:
            assert await service.process_operation(session, paid.id)
        async with sessions() as session, session.begin():
            (await session.get(User, admin.id)).role = "admin"
        admin.role = "admin"
        free_payload = await request_payload(sessions, admin)
        async with sessions() as session:
            free, _ = await service.create_operation(session, admin.id, free_payload)
        async with sessions() as session:
            assert await service.process_operation(session, free.id)
        async with sessions() as session:
            report = await owner_finance.report_data(session, admin.id, all_time=True)
            source = next(row for row in report["sources"] if row["key"] == "game_services")
            assert (source["amount"], source["count"], source["unit"]) == ("10.00", 1, "AF")
            assert report["summary"]["platform_income_af"] == "10.00"
            assert report["summary"]["stars_received"] == "0.00" and report["summary"]["net_profit"] is None
            assert await session.scalar(select(func.count()).select_from(WalletTransaction).where(WalletTransaction.user_id == admin.id)) == 0
            assert (await session.get(GameServiceOperation, free.id)).price_af == 0


@pytest.mark.asyncio
async def test_result_uses_existing_outbox_and_blocked_bot_does_not_block_settlement():
    async with isolated_pg() as (_, sessions):
        user = await signed_login(sessions, 101311)
        await seed(sessions, user.id)
        payload = await request_payload(sessions, user)
        async with sessions() as session:
            operation, _ = await service.create_operation(session, user.id, payload)
        async with sessions() as session:
            assert await service.process_operation(session, operation.id)
        async with sessions() as session:
            assert await claim_delivery(session, user.id, service.now_utc()) is None
        async with sessions() as session, session.begin():
            notice = await session.scalar(select(Notification).where(Notification.notification_type == "game_service_result"))
            assert notice.delivery_status == "suppressed" and "never-save" not in notice.body
            assert (await session.get(GameServiceOperation, operation.id)).status == "succeeded"
            wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
            assert wallet.available_balance == 90 and wallet.frozen_balance == 0
            (await session.get(User, user.id)).bot_started = True
        next_payload = await request_payload(sessions, user, code="garage_compare", request_id=uuid.uuid4())
        async with sessions() as session:
            next_job, _ = await service.create_operation(session, user.id, next_payload)
        async with sessions() as session:
            assert await service.process_operation(session, next_job.id)
        async with sessions() as session:
            delivery = await claim_delivery(session, user.id, service.now_utc())
            assert delivery["params"] == {"view": "game-services"}
            assert "never-save" not in delivery["text"]


def test_completed_wallet_row_does_not_represent_a_second_debit():
    from sqlalchemy.dialects import postgresql

    query = str(owner_finance.operations(uuid.uuid4()).select().compile(dialect=postgresql.dialect()))
    assert "game_service_operations.completed_ledger_id" in query
    assert "game_service_operations.price_af" in query
