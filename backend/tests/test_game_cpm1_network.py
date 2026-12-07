"""Provider contract fixtures, actual crypto/wallet/worker, no external requests."""

# ruff: noqa: F811 -- imported pytest fixtures
import base64
from contextlib import asynccontextmanager
import copy
import json
import struct
import uuid
from datetime import timedelta

import brotli
from fastapi import HTTPException
import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.schema import CreateTable

from app import account_crypto, game_cpm1_codec as wire, game_cpm1_provider as provider
from app import game_service_connections as connection, game_services as service
from app.config import Settings
from app.models import (
    GameServiceConnection,
    GameServiceDefinition,
    Wallet,
    WalletTransaction,
    AdminAction,
)
from test_game_services import game_db  # noqa: F401
from test_chat_lifecycle_db import db  # noqa: F401


def settings(**overrides):
    # Instantiate normally so Settings' server-owned administrator validator runs.
    # model_copy(update=...) deliberately skips validation and would not merge ADMIN_ID.
    return Settings(
        _env_file=None,
        **{
            "bot_token": "",
            "cpm_firebase_api_key": "AIza" + "T" * 35,
            "account_secret_keys": {"test": base64.b64encode(b"t" * 32).decode()},
            "account_secret_active_key": "test",
            **overrides,
        },
    )


class Upstream:
    def __init__(self):
        self.record = {
            "Name": "CPM Test",
            "localID": "AB12",
            "money": 100,
            "coin": 5,
            "floats": [0.0] * 55,
            "integers": [0] * 120,
            "allData": "original",
        }
        self.requests, self.writes = [], 0
        self.failure = None
        self.uid, self.auth = "owned-firebase-uid", "SYNTHETIC_GAME_TOKEN"
        self.email, self.password, self.rank = (
            "own@example.test",
            "SYNTHETIC_LOGIN_PASSWORD",
            0,
        )

    def handle(self, request):
        self.requests.append((request.method, request.url.host, request.url.path))
        body = json.loads(request.content) if request.content else {}
        path = request.url.path
        if path.endswith("accounts:signInWithPassword"):
            if body.get("password") != self.password or body.get("email") != self.email:
                return httpx.Response(
                    400, json={"error": {"message": "INVALID_LOGIN_CREDENTIALS"}}
                )
            return httpx.Response(
                200,
                json={
                    "idToken": self.auth,
                    "localId": self.uid,
                    "expiresIn": "3600",
                    "refreshToken": "MUST_NOT_STORE_REFRESH",
                },
            )
        if path.endswith("accounts:lookup"):
            assert body["idToken"] == self.auth
            return httpx.Response(
                200,
                json={"users": [{"localId": self.uid, "email": self.email}]},
            )
        if path.endswith("accounts:update"):
            assert body["idToken"] == self.auth
            self.writes += 1
            self.email = body.get("email", self.email)
            self.password = body.get("password", self.password)
            self.auth = "SYNTHETIC_REPLACEMENT_TOKEN"
            return httpx.Response(
                200,
                json={"localId": self.uid, "idToken": self.auth, "email": self.email},
            )
        if "progress-service/v1/rating" in path:
            assert request.headers.get("X-Firebase-Token") == "Bearer " + self.auth
            if request.method == "POST":
                self.writes += 1
                assert body["RatingData"]["race_win"] == 5000
                self.rank = 6
            return httpx.Response(200, json={"rank": self.rank})
        assert request.headers.get("Authorization") == "Bearer " + self.auth
        if path.endswith("GetPlayerRecords3"):
            raw = base64.b64encode(json.dumps(self.record).encode()).decode()
            return httpx.Response(200, json={"result": raw})
        if path.endswith("GetAllCars2"):
            assert body == {"data": ""}
            assert request.headers["X-Client-Platform"] == "IOS"
            assert request.headers["X-Request-Nonce"]
            return httpx.Response(
                200,
                json={
                    "result": json.dumps(
                        [{"CarID": 7, "Vynils": [], "ownerAccountID": self.uid}]
                    )
                },
            )
        if path.endswith("SavePlayerRecordsPartially8"):
            self.writes += 1
            if self.failure == "rejected":
                return httpx.Response(
                    403, json={"error": {"message": "PERMISSION_DENIED"}}
                )
            raw = brotli.decompress(
                wire.xor_bytes(
                    base64.b64decode(body["data"]["data"]), wire.make_xor_key(self.uid)
                )
            )
            count, offset = struct.unpack_from("<i", raw)[0], 4
            names = dict(wire.FIELD_MAPPING)
            equipment = {
                fid: (parent, key, kind)
                for parent, mapping in (
                    ("personEquipmentsMale", wire.MALE_EQUIP_FIELD_MAPPING),
                    ("personEquipmentsFemale", wire.FEMALE_EQUIP_FIELD_MAPPING),
                )
                for fid, key, kind in mapping
            }
            for _ in range(count):
                fid, size = struct.unpack_from("<hi", raw, offset)
                offset += 6
                reader = wire.Reader(raw[offset : offset + size])
                if fid in {1, 3, 5}:
                    value = reader.read_string()
                elif fid in {2, 4}:
                    value = reader.read_int()
                elif fid in wire.FLOAT_LIST_FIELDS:
                    value = reader.read_list(reader.read_float)
                elif fid in wire.INT_LIST_FIELDS:
                    value = reader.read_list(reader.read_int)
                elif fid in equipment:
                    parent, key, kind = equipment[fid]
                    value = (
                        reader.read_int()
                        if kind == "int"
                        else reader.read_list(reader.read_int)
                    )
                    if self.failure != "verify":
                        self.record.setdefault(parent, {})[key] = value
                    offset += size
                    continue
                else:
                    raise AssertionError("Unexpected test field")
                if self.failure != "verify":
                    self.record[names[fid]] = value
                offset += size
            if self.failure == "timeout":
                raise httpx.ReadTimeout("SYNTHETIC_PRIVATE_ERROR", request=request)
            if self.failure == 'partial_4xx':
                return httpx.Response(400, json={'error': {'message': 'PARTIAL_SAVE_FAILED'}})
            return httpx.Response(200, json={"result": 1})
        raise AssertionError("Unexpected provider request: " + path)


def install_transport(monkeypatch, upstream):
    configured = settings()
    for module in (connection, account_crypto, provider):
        monkeypatch.setattr(module, "get_settings", lambda: configured)

    @asynccontextmanager
    async def factory():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(upstream.handle)
        ) as client:
            yield client

    monkeypatch.setattr(provider, "client_factory", factory)


@pytest.fixture
def network_db(game_db, monkeypatch):
    bridge, buyer, other, listing = game_db
    with bridge.bind.begin() as conn:
        conn.execute(CreateTable(GameServiceConnection.__table__))
    with bridge.session.begin():
        bridge.session.add_all(
            GameServiceDefinition(code=code, enabled=True, version=1)
            for code in provider.PROFILE_CODES
        )
    upstream = Upstream()
    install_transport(monkeypatch, upstream)
    return bridge, buyer, other, upstream


def login_payload(request_id=None, password="SYNTHETIC_LOGIN_PASSWORD"):
    return connection.LoginPayload(
        request_id=request_id or uuid.uuid4(),
        email="own@example.test",
        password=password,
    )


async def remote_payload(bridge, user, connection_id, code="economy_money", value=1234):
    parameters = {"connection_id": str(connection_id)}
    if code in {
        "economy_money",
        "economy_coins",
        "account_change_id",
        "account_change_email",
        "account_change_password",
    }:
        parameters["value"] = value
    with bridge.session.begin():
        quote = await service.quote_operation(
            bridge, user, service.QuotePayload(service_code=code, parameters=parameters)
        )
    return service.StartPayload(
        service_code=code,
        parameters=parameters,
        request_id=uuid.uuid4(),
        quote_fingerprint=quote["quote_fingerprint"],
    )


@pytest.mark.asyncio
async def test_real_transport_contract_login_verifies_password_and_never_uses_email_cache(
    network_db,
):
    bridge, buyer, _, upstream = network_db
    request_id = uuid.uuid4()
    result = await connection.connect(bridge, buyer.id, login_payload(request_id))
    assert result["state"] == "active" and result["label"] == "o***@example.test"
    assert "SYNTHETIC" not in json.dumps(result, default=str)
    assert (await connection.connect(bridge, buyer.id, login_payload(request_id)))[
        "id"
    ] == result["id"]
    assert len(upstream.requests) == 2
    with pytest.raises(HTTPException) as error:
        await connection.connect(
            bridge, buyer.id, login_payload(password="WRONG_PASSWORD")
        )
    assert error.value.status_code == 400
    with bridge.session.begin():
        row = bridge.session.get(GameServiceConnection, result["id"])
        assert b"SYNTHETIC" not in row.secret_ciphertext and row.state == "active"
        secret = account_crypto.unseal(
            connection.context(row), row.secret_key_id, row.secret_ciphertext
        )
        assert set(secret) == {"auth", "uid", "email"}
        assert "password" not in json.dumps(secret) and "refresh" not in json.dumps(
            secret
        )
        assert (
            bridge.session.scalar(select(func.count()).select_from(WalletTransaction))
            == 0
        )


@pytest.mark.asyncio
async def test_provider_write_verified_and_af_consumed_once(network_db):
    bridge, buyer, _, upstream = network_db
    connected = await connection.connect(bridge, buyer.id, login_payload())
    payload = await remote_payload(bridge, buyer, connected["id"])
    job, replayed = await service.create_operation(bridge, buyer.id, payload)
    assert not replayed and job.parameters == {"connection_id": str(connected["id"])}
    assert await service.process_operation(bridge, job.id)
    assert upstream.record["money"] == 1234 and upstream.writes == 1
    assert not await service.process_operation(bridge, job.id)
    assert (await service.create_operation(bridge, buyer.id, payload))[1]
    with bridge.session.begin():
        assert (
            job.status == "succeeded"
            and job.result["game_money"] == 1234
            and job.result["source"] == "game_server"
        )
        assert job.private_ciphertext is None
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer.id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 0
        assert (
            bridge.session.scalar(select(func.count()).select_from(WalletTransaction))
            == 2
        )


@pytest.mark.asyncio
@pytest.mark.parametrize("failure", ["timeout", "verify", "partial_4xx"])
async def test_unknown_or_unverified_write_never_retries_or_releases_hold(
    network_db, failure
):
    bridge, buyer, _, upstream = network_db
    connected = await connection.connect(bridge, buyer.id, login_payload())
    job, _ = await service.create_operation(
        bridge, buyer.id, await remote_payload(bridge, buyer, connected["id"])
    )
    upstream.failure = failure
    assert await service.process_operation(bridge, job.id)
    assert upstream.writes == 1
    assert not await service.process_operation(bridge, job.id)
    with bridge.session.begin():
        assert (
            job.status == "review_required"
            and job.result is None
            and job.provider_write_started
        )
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer.id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 10
        assert "SYNTHETIC" not in str(job.error_message)
    next_payload = await remote_payload(bridge, buyer, connected["id"])
    with pytest.raises(HTTPException) as error:
        await service.create_operation(bridge, buyer.id, next_payload)
    assert error.value.status_code == 409


@pytest.mark.asyncio
async def test_confirmed_rejection_releases_original_hold_and_expired_connection_cannot_pay(
    network_db,
):
    bridge, buyer, _, upstream = network_db
    connected = await connection.connect(bridge, buyer.id, login_payload())
    job, _ = await service.create_operation(
        bridge, buyer.id, await remote_payload(bridge, buyer, connected["id"])
    )
    upstream.failure = "rejected"
    assert await service.process_operation(bridge, job.id)
    with bridge.session.begin():
        assert job.status == "failed_released"
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer.id))
        assert wallet.available_balance == 200 and wallet.frozen_balance == 0
        bridge.session.get(GameServiceConnection, connected["id"]).expires_at = (
            connection.now() - timedelta(seconds=1)
        )
    with pytest.raises(HTTPException):
        await remote_payload(bridge, buyer, connected["id"])


@pytest.mark.asyncio
async def test_cross_user_session_and_mutated_private_envelope_fail_closed(network_db):
    bridge, buyer, other, _ = network_db
    buyer_id = buyer.id
    connected = await connection.connect(bridge, buyer_id, login_payload())
    with pytest.raises(HTTPException) as error:
        await remote_payload(bridge, other, connected["id"])
    assert error.value.status_code == 404
    payload = await remote_payload(bridge, buyer, connected["id"])
    job, _ = await service.create_operation(bridge, buyer_id, payload)
    with bridge.session.begin():
        job.private_ciphertext = b"NOT_AN_AUTHENTICATED_ENVELOPE"
    assert await service.process_operation(bridge, job.id)
    with bridge.session.begin():
        assert job.status == "failed_released" and not job.provider_write_started


@pytest.mark.asyncio
async def test_admin_free_network_operation_without_wallet(network_db):
    bridge, buyer, _, upstream = network_db
    with bridge.session.begin():
        buyer.role = "admin"
        bridge.session.delete(
            bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer.id))
        )
    connected = await connection.connect(bridge, buyer.id, login_payload())
    payload = await remote_payload(bridge, buyer, connected["id"])
    job, _ = await service.create_operation(bridge, buyer.id, payload)
    assert await service.process_operation(bridge, job.id)
    with bridge.session.begin():
        assert job.status == "succeeded" and job.price_af == 0 and job.admin_free
        assert (
            bridge.session.scalar(select(func.count()).select_from(WalletTransaction))
            == 0
        )
        assert upstream.writes == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("code", sorted(provider.PROFILE_CODES))
async def test_every_enabled_network_action_executes_its_provider_contract_and_settles(
    network_db, code
):
    bridge, buyer, other, upstream = network_db
    buyer_id = buyer.id
    connected = await connection.connect(bridge, buyer_id, login_payload())
    value = {
        "account_change_id": "NEW_GAME_ID",
        "account_change_email": "new@example.test",
        "account_change_password": "SYNTHETIC_NEW_PASSWORD",
    }.get(code, 1234)
    command = await remote_payload(
        bridge, buyer, connected["id"], code=code, value=value
    )
    job, _ = await service.create_operation(bridge, buyer_id, command)
    assert await service.process_operation(bridge, job.id)
    with bridge.session.begin():
        assert (
            job.status == "succeeded"
            and job.result["verified"]
            and job.result["source"] == "game_server"
        )
        assert upstream.writes == (
            0 if code in provider.READ_CODES else 2 if code == "unlock_all" else 1
        )
        assert "SYNTHETIC_NEW_PASSWORD" not in json.dumps(job.parameters) + json.dumps(
            job.result
        )
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer_id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 0
    if code == "garage_cloud_export":
        with bridge.session.begin():
            data = await service.export_result(job.id, user=buyer, session=bridge)
            assert data["cars"][0]["ownerAccountID"] == upstream.uid
        with pytest.raises(HTTPException) as error, bridge.session.begin():
            await service.export_result(job.id, user=other, session=bridge)
        assert error.value.status_code == 404


@pytest.mark.asyncio
async def test_stale_write_intent_is_not_replayed_and_expired_secrets_are_erased(
    network_db,
):
    bridge, buyer, _, upstream = network_db
    connected = await connection.connect(bridge, buyer.id, login_payload())
    job, _ = await service.create_operation(
        bridge, buyer.id, await remote_payload(bridge, buyer, connected["id"])
    )
    await service.claim_operation(bridge, job.id)
    with bridge.session.begin():
        job.provider_write_started = True
        job.claimed_at = service.now_utc() - timedelta(seconds=61)
        job.created_at = service.now_utc() - timedelta(minutes=31)
        bridge.session.get(GameServiceConnection, connected["id"]).expires_at = (
            connection.now() - timedelta(seconds=1)
        )
    assert not await service.process_operation(bridge, job.id)
    assert upstream.writes == 0
    await service.cleanup_private(bridge)
    with bridge.session.begin():
        assert job.status == "review_required" and job.private_ciphertext is None
        row = bridge.session.get(GameServiceConnection, connected["id"])
        assert row.state == "expired" and row.secret_ciphertext is None


def test_wire_payload_and_bounded_decoders_and_known_transforms():
    original = {
        "Name": "P",
        "money": 1,
        "coin": 2,
        "localID": "AB1",
        "allData": "original",
    }
    for raw in (
        json.dumps(original).encode(),
        brotli.compress(json.dumps(original).encode()),
    ):
        encoded = base64.b64encode(raw).decode()
        assert wire.decode_player_record(encoded, "UID") == original
    with pytest.raises(ValueError):
        wire.bounded_decompress(brotli.compress(b"x" * (wire.MAX_BYTES + 2), quality=0))
    with pytest.raises(ValueError):
        wire.Reader(b"\x00").read_int()
    with pytest.raises(ValueError):
        wire.strict_json('{"x":1,"x":2}')
    for code in (
        provider.PROFILE_CODES
        - provider.READ_CODES
        - {"economy_rank", "account_change_password", "account_change_email"}
    ):
        parameters = {"value": 12}
        changes = provider.profile_changes(code, parameters, copy.deepcopy(original))
        encoded = wire.checked_payload(
            {**original, **changes}, "UID", original, set(changes)
        )
        assert isinstance(encoded, str) and encoded


@pytest.mark.asyncio
async def test_expired_queued_job_releases_its_hold_even_behind_an_unknown_write(network_db):
    bridge, buyer, _, upstream = network_db
    buyer_id = buyer.id
    connected = await connection.connect(bridge, buyer_id, login_payload())
    first, _ = await service.create_operation(bridge, buyer_id, await remote_payload(bridge, buyer, connected['id']))
    second, _ = await service.create_operation(bridge, buyer_id, await remote_payload(bridge, buyer, connected['id'], value=3333))
    upstream.failure = 'timeout'
    assert await service.process_operation(bridge, first.id)
    with bridge.session.begin():
        bridge.session.get(GameServiceConnection, connected['id']).expires_at = connection.now() - timedelta(seconds=1)
    assert await service.process_operation(bridge, second.id)
    with bridge.session.begin():
        assert first.status == 'review_required' and second.status == 'failed_released'
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer_id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 10
        assert upstream.writes == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("outcome", ["completed", "refunded"])
async def test_manual_review_uses_atomic_existing_hold_and_audit_once(
    network_db, outcome
):
    bridge, buyer, actor, upstream = network_db
    buyer_id, actor_id = buyer.id, actor.id
    with bridge.session.begin():
        actor.role = "admin"
    connected = await connection.connect(bridge, buyer_id, login_payload())
    payload = await remote_payload(bridge, buyer, connected["id"])
    job, _ = await service.create_operation(bridge, buyer_id, payload)
    upstream.failure = "timeout"
    await service.process_operation(bridge, job.id)
    command = service.ResolutionPayload(
        request_id=uuid.uuid4(),
        confirmed=True,
        reason="Test administrator verified provider outcome",
        outcome=outcome,
    )
    result = await service.settle_operation(
        bridge, job.id, buyer_id, None, None, resolution=(actor_id, command)
    )
    assert not result["replayed"]
    assert (
        await service.settle_operation(
            bridge, job.id, buyer_id, None, None, resolution=(actor_id, command)
        )
    )["replayed"]
    with bridge.session.begin():
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer_id))
        assert (
            wallet.available_balance == (190 if outcome == "completed" else 200)
            and wallet.frozen_balance == 0
        )
        assert (
            bridge.session.scalar(select(func.count()).select_from(WalletTransaction))
            == 2
        )
        assert bridge.session.scalar(select(func.count()).select_from(AdminAction)) == 1
        assert upstream.writes == 1


@pytest.mark.asyncio
async def test_old_admin_retry_cannot_replay_an_unknown_remote_write(network_db):
    bridge, buyer, actor, upstream = network_db
    buyer_id = buyer.id
    with bridge.session.begin():
        actor.role = "admin"
    connected = await connection.connect(bridge, buyer_id, login_payload())
    job, _ = await service.create_operation(
        bridge, buyer_id, await remote_payload(bridge, buyer, connected["id"])
    )
    job_id = job.id
    upstream.failure = "timeout"
    assert await service.process_operation(bridge, job_id)
    command = service.AdminBase(
        request_id=uuid.uuid4(), confirmed=True, reason="Attempt old local retry route"
    )
    with pytest.raises(HTTPException) as error:
        await service.apply_admin(bridge, actor, command, retry_id=job_id)
    assert error.value.status_code == 409
    assert not await service.process_operation(bridge, job_id)
    with bridge.session.begin():
        assert bridge.session.get(service.GameServiceOperation, job_id).status == "review_required"
        wallet = bridge.session.scalar(select(Wallet).where(Wallet.user_id == buyer_id))
        assert wallet.available_balance == 190 and wallet.frozen_balance == 10
        assert bridge.session.scalar(select(func.count()).select_from(WalletTransaction)) == 1
        assert bridge.session.scalar(select(func.count()).select_from(AdminAction)) == 0
        assert upstream.writes == 1
