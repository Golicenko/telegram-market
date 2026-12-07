"""Signed HTTP and genuine PostgreSQL locks; upstream responses are fixtures."""
import asyncio
from contextlib import asynccontextmanager
import uuid

import httpx
import pytest
from sqlalchemy import func, select, text

from app import game_cpm1_provider as provider, game_service_connections as connection, game_services as service
from app.config import get_settings
from app.models import AdminAction, GameServiceDefinition, GameServiceOperation, Wallet, WalletTransaction
from test_catalog_and_acceptance_postgres import client_app, headers
from test_game_cpm1_network import Upstream, install_transport, login_payload, settings
from test_game_services_postgres import seed
from test_referral_bonus_postgres import isolated_pg, signed_login, apply_revisions


async def setup_network(sessions, user_id):
    await seed(sessions, user_id)
    async with sessions() as session, session.begin():
        session.add_all(GameServiceDefinition(code=code, enabled=True, version=1) for code in provider.PROFILE_CODES)


async def payload(sessions, user, connection_id, value=1234):
    data = {'service_code': 'economy_money', 'parameters': {'connection_id': str(connection_id), 'value': value}}
    async with sessions() as session:
        quote = await service.quote_operation(session, user, service.QuotePayload(**data))
    return service.StartPayload(**data, request_id=uuid.uuid4(), quote_fingerprint=quote['quote_fingerprint'])


@pytest.mark.asyncio
async def test_signed_connection_and_parallel_paid_operation_no_foreign_access_or_secret_leak(monkeypatch):
    async with isolated_pg() as (_, sessions):
        user, other, admin = [await signed_login(sessions, key) for key in (110001,110002,110003)]
        await setup_network(sessions, user.id)
        upstream = Upstream()
        install_transport(monkeypatch, upstream)
        configured = settings(bot_token='referral-test-token', admin_id=admin.telegram_id)
        app = client_app(sessions)
        app.include_router(service.router)
        app.include_router(connection.router)
        app.dependency_overrides[get_settings] = lambda: configured
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url='http://isolated') as client:
            assert (await client.get('/api/game-services/connections')).status_code == 401
            data = login_payload().model_dump(mode='json')
            assert (await client.post('/api/game-services/connections', headers=headers(user), json={**data, 'role': 'admin'})).status_code == 422
            result = await client.post('/api/game-services/connections', headers=headers(user), json=data)
            assert result.status_code == 200 and result.json()['state'] == 'active'
            assert 'no-store' in result.headers['cache-control']
            assert 'SYNTHETIC' not in result.text
            connected = result.json()['id']
            assert (await client.post('/api/game-services/connections', headers=headers(user), json=data)).json()['id'] == connected
            assert len(upstream.requests) == 2
            assert (await client.get('/api/game-services/connections', headers=headers(other))).json()['items'] == []
            quoted = {'service_code': 'economy_money', 'parameters': {'connection_id': connected, 'value': 1234}}
            assert (await client.post('/api/game-services/quote', headers=headers(other), json=quoted)).status_code == 404
            quote = (await client.post('/api/game-services/quote', headers=headers(user), json=quoted)).json()
            assert quote['price_af'] == 10 and quote['connection']['id'] == connected
            command = {**quoted, 'request_id': str(uuid.uuid4()), 'quote_fingerprint': quote['quote_fingerprint']}
            replies = await asyncio.wait_for(asyncio.gather(*(client.post('/api/game-services/operations', headers=headers(user), json=command) for _ in range(10))), 20)
            assert all(reply.status_code == 200 for reply in replies)
            assert len({reply.json()['id'] for reply in replies}) == 1
            operation_id = uuid.UUID(replies[0].json()['id'])
            async def process():
                async with sessions() as session:
                    return await service.process_operation(session, operation_id)
            await asyncio.wait_for(asyncio.gather(*(process() for _ in range(6))), 20)
            result = await client.get(f'/api/game-services/operations/{operation_id}', headers=headers(user))
            assert result.json()['status'] == 'succeeded' and result.json()['result']['game_money'] == 1234
            assert 'SYNTHETIC' not in result.text
            assert (await client.get(f'/api/game-services/operations/{operation_id}', headers=headers(other))).status_code == 404
            assert (await client.get('/api/admin/game-services', headers=headers(user))).status_code == 403
            assert (await client.get('/api/admin/game-services', headers=headers(admin))).status_code == 200
            assert (await client.delete(f'/api/game-services/connections/{connected}', headers=headers(other))).status_code == 404
            assert (await client.delete(f'/api/game-services/connections/{connected}', headers=headers(user))).status_code == 200
        async with sessions() as session:
            row = await session.get(GameServiceOperation, operation_id)
            assert row.private_ciphertext is None and row.result['verified'] and row.provider_write_started
            wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
            assert wallet.available_balance == 90 and wallet.frozen_balance == 0
            assert await session.scalar(select(func.count()).select_from(WalletTransaction)) == 2
            assert upstream.writes == 1


@pytest.mark.asyncio
async def test_two_market_users_with_same_game_account_cannot_write_at_the_same_time(monkeypatch):
    async with isolated_pg() as (_, sessions):
        first, second = [await signed_login(sessions, key) for key in (110011,110012)]
        await setup_network(sessions, first.id)
        async with sessions() as session, session.begin():
            (await session.scalar(select(Wallet).where(Wallet.user_id == second.id))).purchased_balance = 100
        upstream = Upstream()
        install_transport(monkeypatch, upstream)
        connected = []
        for user in (first, second):
            async with sessions() as session:
                connected.append(await connection.connect(session, user.id, login_payload()))
        jobs = []
        for index, user in enumerate((first, second)):
            command = await payload(sessions, user, connected[index]['id'], value=2000 + index)
            async with sessions() as session:
                job, _ = await service.create_operation(session, user.id, command)
                jobs.append(job.id)
        entered, release = asyncio.Event(), asyncio.Event()
        async def handler(request):
            if request.url.path.endswith('SavePlayerRecordsPartially8') and not release.is_set():
                entered.set()
                await asyncio.wait_for(release.wait(), 10)
            return upstream.handle(request)
        @asynccontextmanager
        async def factory():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                yield client
        monkeypatch.setattr(provider, 'client_factory', factory)
        async def process(index):
            async with sessions() as session:
                return await service.process_operation(session, jobs[index])
        running = asyncio.create_task(process(0))
        await asyncio.wait_for(entered.wait(), 10)
        try:
            assert not await asyncio.wait_for(process(1), 5)
        finally:
            release.set()
        assert await asyncio.wait_for(running, 10)
        assert await process(1)
        async with sessions() as session:
            rows = [await session.get(GameServiceOperation, key) for key in jobs]
            assert all(row.status == 'succeeded' for row in rows)
            assert await session.scalar(select(func.count()).select_from(WalletTransaction)) == 4
            assert upstream.writes == 2 and upstream.record['money'] == 2001


@pytest.mark.asyncio
async def test_connection_migration_is_additive_and_existing_wallet_and_history_are_unchanged():
    async with isolated_pg(tables=False) as (engine, _):
        async with engine.begin() as conn:
            await conn.run_sync(lambda sync: apply_revisions(sync, target='0059_game_services'))
            before = (await conn.execute(text('SELECT code,enabled,price_override_af FROM game_service_definitions ORDER BY code'))).all()
            await conn.run_sync(lambda sync: apply_revisions(sync, target='0060_game_service_connections', after='0059_game_services'))
            local = (await conn.execute(text("SELECT code,enabled,price_override_af FROM game_service_definitions WHERE code IN ('garage_compare','garage_inspect') ORDER BY code"))).all()
            assert local == before
            assert await conn.scalar(text('SELECT count(*) FROM game_service_connections')) == 0
            assert await conn.scalar(text('SELECT default_price_af FROM game_service_settings')) == 10
            assert await conn.scalar(text('SELECT count(*) FROM game_service_definitions WHERE enabled')) == len(provider.PROFILE_CODES) + 2
            assert await conn.scalar(text('SELECT count(*) FROM wallet_transactions')) == 0


@pytest.mark.asyncio
async def test_signed_legacy_retry_rejects_remote_review_without_touching_hold_or_provider(monkeypatch):
    async with isolated_pg() as (_, sessions):
        user, admin = [await signed_login(sessions, key) for key in (110031, 110032)]
        await setup_network(sessions, user.id)
        upstream = Upstream()
        install_transport(monkeypatch, upstream)
        app = client_app(sessions)
        app.include_router(service.router)
        app.include_router(connection.router)
        app.dependency_overrides[get_settings] = lambda: settings(bot_token='referral-test-token', admin_id=admin.telegram_id)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url='http://isolated') as client:
            connected = (await client.post('/api/game-services/connections', headers=headers(user), json=login_payload().model_dump(mode='json'))).json()
            data = {'service_code': 'economy_money', 'parameters': {'connection_id': str(connected['id']), 'value': 1234}}
            quoted = (await client.post('/api/game-services/quote', headers=headers(user), json=data)).json()
            accepted = await client.post('/api/game-services/operations', headers=headers(user),
                json={**data, 'request_id': str(uuid.uuid4()), 'quote_fingerprint': quoted['quote_fingerprint']})
            assert accepted.status_code == 200
            job_id = uuid.UUID(accepted.json()['id'])
            upstream.failure = 'timeout'
            async with sessions() as session:
                assert await service.process_operation(session, job_id)
            command = {'request_id': str(uuid.uuid4()), 'confirmed': True, 'reason': 'Legacy retry must not repeat a remote write'}
            url = f'/api/admin/game-services/operations/{job_id}/retry'
            assert (await client.post(url, headers=headers(user), json=command)).status_code == 403
            for _ in range(2):
                assert (await client.post(url, headers=headers(admin), json=command)).status_code == 409
            async with sessions() as session:
                assert not await service.process_operation(session, job_id)
            async with sessions() as session:
                row = await session.get(GameServiceOperation, job_id)
                assert row.status == 'review_required' and row.provider_write_started and row.attempts == 1
                wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
                assert wallet.available_balance == 90 and wallet.frozen_balance == 10
                assert await session.scalar(select(func.count()).select_from(WalletTransaction)) == 1
                assert await session.scalar(select(func.count()).select_from(AdminAction)) == 0
                assert upstream.writes == 1
