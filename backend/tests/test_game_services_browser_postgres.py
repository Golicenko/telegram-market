"""Real browser -> signed API -> worker -> disposable PostgreSQL, never production."""
import asyncio
import json
import os
from pathlib import Path
import socket

import pytest
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, select
import uvicorn

from app import game_services as service
from app.config import Settings, get_settings
from app.models import (GameServiceOperation, GameServiceSettings, Notification,
                        StarPayment, Wallet, WalletTransaction)
from test_catalog_and_acceptance_postgres import client_app
from test_game_services import definitions
from test_referral_bonus_postgres import isolated_pg, signed_login
from test_referrals import init_data


async def local_worker(sessions, stop):
    """Use exactly the supplied test sessions, not production SessionLocal/outbox."""
    while not stop.is_set():
        async with sessions() as session:
            ids = list((await session.scalars(select(GameServiceOperation.id)
                .where(GameServiceOperation.status == "queued")
                .order_by(GameServiceOperation.created_at).limit(10))).all())
        for operation_id in ids:
            async with sessions() as session:
                await service.process_operation(session, operation_id)
        try:
            await asyncio.wait_for(stop.wait(), timeout=.05)
        except TimeoutError:
            pass


@pytest.mark.asyncio
@pytest.mark.skipif(os.environ.get("RUN_GAME_SERVICES_BROWSER") != "1",
                    reason="Opt-in Playwright and dedicated disposable PostgreSQL required")
async def test_real_game_services_browser():
    root = Path(__file__).resolve().parents[2]
    async with isolated_pg() as (_, sessions):
        user = await signed_login(sessions, 100801)
        admin = await signed_login(sessions, 100802)
        async with sessions() as session, session.begin():
            session.add(GameServiceSettings(id=1, enabled=True, default_price_af=10, version=1))
            session.add_all(definitions())
            wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
            wallet.purchased_balance = 100
            # Full Mini App bootstrap has an existing required-wallet contract.
            # Wallet-less admin operations are separately exercised over signed HTTP.
            admin_wallet = await session.scalar(select(Wallet).where(Wallet.user_id == admin.id))
            assert admin_wallet.available_balance == admin_wallet.frozen_balance == 0
        application = client_app(sessions)
        application.include_router(service.router)
        application.dependency_overrides[get_settings] = lambda: Settings(
            _env_file=None, bot_token="referral-test-token", admin_id=admin.telegram_id, debug=False)
        application.mount("/", StaticFiles(directory=root / "webapp", html=True))
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        listener.listen(128)
        # Disable the real application's bot/webhook and financial background workers.
        server = uvicorn.Server(uvicorn.Config(application, log_level="error", lifespan="off"))
        server_task = asyncio.create_task(server.serve(sockets=[listener]))
        stop = asyncio.Event()
        worker_task = asyncio.create_task(local_worker(sessions, stop))
        process = None
        try:
            for _ in range(100):
                if server.started:
                    break
                await asyncio.sleep(.02)
            assert server.started
            env = {**os.environ,
                "GAME_SERVICES_TEST_URL": f"http://127.0.0.1:{listener.getsockname()[1]}",
                "GAME_SERVICES_USER_AUTH": init_data(user.telegram_id),
                "GAME_SERVICES_ADMIN_AUTH": init_data(admin.telegram_id)}
            process = await asyncio.create_subprocess_exec(os.environ.get("NODE_BINARY", "node"),
                str(root / "webapp/tests/game-services-live-browser.cjs"), env=env,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            output, _ = await asyncio.wait_for(process.communicate(), timeout=180)
            assert process.returncode == 0, output.decode("utf-8", errors="replace")
            print(output.decode("utf-8", errors="replace"))
            assert not worker_task.done(), "Test worker failed before the browser completed"
            async with sessions() as session:
                operations = list((await session.scalars(select(GameServiceOperation))).all())
                assert len(operations) == 2
                paid = next(row for row in operations if row.user_id == user.id)
                free = next(row for row in operations if row.user_id == admin.id)
                assert all(row.status == "succeeded" and row.result["cars_count"] == 2 for row in operations)
                assert paid.price_af == 10 and not paid.admin_free
                assert free.price_af == 0 and free.admin_free
                assert free.reserved_ledger_id is free.completed_ledger_id is free.released_ledger_id is None
                assert all(row.parameters.keys() == {"garage"} for row in operations)
                assert all("SYNTHETIC_PRIVATE" not in json.dumps(row.parameters) + json.dumps(row.result)
                           for row in operations)
                wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
                assert wallet.available_balance == wallet.purchased_balance == 90
                assert wallet.frozen_balance == wallet.earned_balance == wallet.bonus_balance == 0
                admin_wallet = await session.scalar(select(Wallet).where(Wallet.user_id == admin.id))
                assert admin_wallet.available_balance == admin_wallet.frozen_balance == 0
                ledger = list((await session.scalars(select(WalletTransaction))).all())
                assert len(ledger) == 2
                assert {row.transaction_type: row.amount for row in ledger} == {
                    "game_service_reserved": -10, "game_service_completed": 0}
                assert {row.id for row in ledger} == {paid.reserved_ledger_id, paid.completed_ledger_id}
                assert all(row.user_id == user.id for row in ledger)
                assert await session.scalar(select(func.count()).select_from(Notification)
                    .where(Notification.notification_type == "game_service_result")) == 2
                assert await session.scalar(select(func.count()).select_from(StarPayment)) == 0
        finally:
            if process and process.returncode is None:
                process.kill()
                await process.wait()
            stop.set()
            try:
                await asyncio.wait_for(worker_task, timeout=10)
            finally:
                server.should_exit = True
                await server_task
                listener.close()
