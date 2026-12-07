"""Real UI/signed API/PostgreSQL; the external CPM1 provider is intercepted."""
import asyncio
import os
from pathlib import Path
import socket

import pytest
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, select
import uvicorn

from app import game_service_connections as connection, game_services as service
from app.config import get_settings
from app.models import GameServiceOperation, Wallet, WalletTransaction, StarPayment
from test_catalog_and_acceptance_postgres import client_app
from test_game_cpm1_network import Upstream, install_transport, settings
from test_game_cpm1_network_postgres import setup_network
from test_game_services_browser_postgres import local_worker
from test_referral_bonus_postgres import isolated_pg, signed_login
from test_referrals import init_data


@pytest.mark.asyncio
@pytest.mark.skipif(os.environ.get('RUN_GAME_CPM1_BROWSER') != '1', reason='Opt-in isolated browser/DB/provider fixture required')
async def test_game_cpm1_full_ui_and_provider_contract(monkeypatch):
    root = Path(__file__).resolve().parents[2]
    async with isolated_pg() as (_, sessions):
        user, admin = [await signed_login(sessions, key) for key in (110101, 110102)]
        await setup_network(sessions, user.id)
        upstream = Upstream()
        install_transport(monkeypatch, upstream)
        app = client_app(sessions)
        app.include_router(service.router)
        app.include_router(connection.router)
        configured = settings().model_copy(update={'bot_token': 'referral-test-token', 'admin_id': admin.telegram_id})
        app.dependency_overrides[get_settings] = lambda: configured
        app.mount('/', StaticFiles(directory=root / 'webapp', html=True))
        listener = socket.socket()
        listener.bind(('127.0.0.1', 0))
        listener.listen(128)
        server = uvicorn.Server(uvicorn.Config(app, log_level='error', lifespan='off'))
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
            env = {**os.environ, 'GAME_CPM1_TEST_URL': f'http://127.0.0.1:{listener.getsockname()[1]}',
                'GAME_CPM1_USER_AUTH': init_data(user.telegram_id), 'GAME_CPM1_ADMIN_AUTH': init_data(admin.telegram_id)}
            process = await asyncio.create_subprocess_exec(os.environ.get('NODE_BINARY', 'node'),
                str(root / 'webapp/tests/game-cpm1-live-browser.cjs'), env=env,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            output, _ = await asyncio.wait_for(process.communicate(), timeout=180)
            assert process.returncode == 0, output.decode('utf-8', errors='replace')
            print(output.decode('utf-8', errors='replace'))
            async with sessions() as session:
                jobs = list((await session.scalars(select(GameServiceOperation))).all())
                assert len(jobs) == 2 and all(job.status == 'succeeded' and job.result['verified'] for job in jobs)
                assert all(job.result['source'] == 'game_server' and job.private_ciphertext is None for job in jobs)
                assert all('SYNTHETIC' not in str(job.parameters) + str(job.result) for job in jobs)
                paid = next(job for job in jobs if job.user_id == user.id)
                free = next(job for job in jobs if job.user_id == admin.id)
                assert paid.price_af == 10 and not paid.admin_free and free.price_af == 0 and free.admin_free
                wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
                assert wallet.available_balance == 90 and wallet.frozen_balance == 0
                assert await session.scalar(select(func.count()).select_from(WalletTransaction)) == 2
                assert await session.scalar(select(func.count()).select_from(StarPayment)) == 0
                assert upstream.writes == 2 and upstream.record['money'] == 1234 and upstream.record['coin'] == 1234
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
