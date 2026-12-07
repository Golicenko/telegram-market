"""CPM1 adapter for the server contract in the owner's cpm1_bot.py.

No imported bot, donor credentials, email-only token cache or disabled TLS.
Only explicit typed actions on the authenticated player's own profile are routed.
Each mutating request has a durable write-intent callback and is NEVER retried.
"""

import asyncio
import copy
import json
import math
import re
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import httpx

from .config import get_settings
from .game_cpm1_codec import (
    MAX_BYTES,
    bounded_decompress,
    checked_payload,
    decode_player_record,
    strict_json,
)

BASE = "https://europe-west1-cp-multiplayer.cloudfunctions.net/"
AUTH = "https://identitytoolkit.googleapis.com/v1/"
RANK = "https://cpm-1.ogames.kz/api/progress-service/v1/rating"
ROUTES = {
    "login": (AUTH + "accounts:signInWithPassword", "POST", False),
    "lookup": (AUTH + "accounts:lookup", "POST", False),
    "identity": (AUTH + "accounts:update", "POST", True),
    "profile": (BASE + "GetPlayerRecords3", "POST", False),
    "profile_save": (BASE + "SavePlayerRecordsPartially8", "POST", True),
    "cars": (BASE + "GetAllCars2", "POST", False),
    "rank_get": (RANK, "GET", False),
    "rank_set": (RANK + "/update", "POST", True),
}
HEADERS = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Accept-Encoding": "identity",
    "User-Agent": "UnityPlayer/2022.3.62f2 (UnityWebRequest/1.0, libcurl/8.10.1-DEV)",
    "X-Unity-Version": "2022.3.62f2",
}

PROFILE_CODES = frozenset(
    {
        "account_change_id",
        "account_fix",
        "account_refresh",
        "economy_money",
        "economy_coins",
        "economy_rank",
        "unlock_w16",
        "unlock_horns",
        "unlock_fuel",
        "unlock_damage",
        "unlock_animations",
        "unlock_wheels",
        "unlock_houses",
        "unlock_levels",
        "unlock_male_clothes",
        "unlock_female_clothes",
        "unlock_all",
        "garage_cloud_inspect",
        "garage_cloud_export",
        "account_change_email",
        "account_change_password",
    }
)
READ_CODES = frozenset(
    {"account_refresh", "garage_cloud_inspect", "garage_cloud_export"}
)
CONTROL_CODES = frozenset(
    {
        "account_login",
        "account_saved_list",
        "account_saved_switch",
        "account_saved_delete",
        "account_logout",
    }
)


class ProviderFailure(Exception):
    def __init__(self, code="provider_unavailable", *, uncertain=False):
        super().__init__(code)
        self.code, self.uncertain = code, uncertain


@asynccontextmanager
async def client_factory():
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(25, connect=8),
        follow_redirects=False,
        trust_env=False,
        verify=True,
    ) as client:
        yield client


class CPM1:
    def __init__(self, api_key, identity=None, before_write=None):
        self.api_key = api_key
        self.identity = identity or {}
        self.before_write = before_write
        self.wrote = False

    async def request(self, route, payload=None):
        if route not in ROUTES:
            raise ProviderFailure("route_not_allowed")
        url, method, write = ROUTES[route]
        prior_write = self.wrote
        if write and not self.before_write:
            raise ProviderFailure("write_not_authorized")
        if self.before_write:
            await self.before_write(write)
        headers = dict(HEADERS)
        token = self.identity.get("auth")
        if route not in {"login", "lookup", "identity"}:
            if not token:
                raise ProviderFailure("session_expired")
            headers[
                "X-Firebase-Token" if route.startswith("rank_") else "Authorization"
            ] = f"Bearer {token}"
        if route.startswith("rank_"):
            headers.update(
                {"X-Client-Platform": "ANDROID", "X-Client-Version": "4.9.11"}
            )
        if route == "cars":
            headers.update(
                {
                    "User-Agent": "CarParking/265 CFNetwork/3860.600.12 Darwin/25.5.0",
                    "X-Client-Platform": "IOS",
                    "X-Client-Version": "4.9.10",
                    "X-Client-Deviceid": str(uuid.uuid4()).upper(),
                    "X-Request-Nonce": str(uuid.uuid4()),
                }
            )
        params = (
            {"key": self.api_key} if route in {"login", "lookup", "identity"} else None
        )
        # Once the request can have left this process, timeout/5xx/invalid body is
        # uncertain for writes. Do not retry or automatically release a paid hold.
        if write:
            self.wrote = True
        try:
            async with client_factory() as client:
                async with client.stream(
                    method,
                    url,
                    json=payload if method != "GET" else None,
                    params=params,
                    headers=headers,
                ) as response:
                    chunks, size = [], 0
                    if response.is_stream_consumed:
                        chunks = [response.content]
                        size = len(response.content)
                    else:
                        async for chunk in response.aiter_raw():
                            size += len(chunk)
                            if size > MAX_BYTES:
                                raise ProviderFailure(
                                    "provider_response_too_large", uncertain=self.wrote
                                )
                            chunks.append(chunk)
                    if size > MAX_BYTES:
                        raise ProviderFailure(
                            "provider_response_too_large", uncertain=self.wrote
                        )
                    encoding = response.headers.get(
                        "content-encoding", "identity"
                    ).lower()
                    status = response.status_code
            raw = b"".join(chunks)
            if encoding != "identity":
                if encoding not in {"gzip", "deflate", "br"}:
                    raise ProviderFailure(
                        "unsupported_response_encoding", uncertain=self.wrote
                    )
                raw = bounded_decompress(raw)
                if raw is None:
                    raise ProviderFailure(
                        "invalid_response_encoding", uncertain=self.wrote
                    )
            data = await asyncio.to_thread(strict_json, raw.decode("utf-8"))
        except ProviderFailure:
            raise
        except (httpx.HTTPError, ValueError, UnicodeError, RecursionError):
            raise ProviderFailure(
                "provider_result_unknown" if self.wrote else "provider_unavailable",
                uncertain=self.wrote,
            ) from None
        if status != 200 or isinstance(data, dict) and data.get("error"):
            # A rejected first write cannot debit game state. After any previous
            # write in a composite action retain the hold for partial outcome review.
            code = "provider_rejected"
            if status in {401, 403}:
                code = "session_expired"
            if status == 429:
                code = "provider_rate_limited"
            error = data.get("error", {}) if isinstance(data, dict) else {}
            error_code = (
                str(error.get("message", "")).split(" : ")[0]
                if isinstance(error, dict)
                else ""
            )
            # Arbitrary game-function 4xx can be partial. Only a known explicit
            # first auth/identity rejection proves there was no mutation.
            rejected = (
                status in {401, 403}
                and error_code
                in {
                    "PERMISSION_DENIED",
                    "UNAUTHENTICATED",
                    "INVALID_ID_TOKEN",
                    "TOKEN_EXPIRED",
                }
                or route == "identity"
                and status in {400, 422}
                and error_code
                in {
                    "EMAIL_EXISTS",
                    "INVALID_EMAIL",
                    "WEAK_PASSWORD",
                    "CREDENTIAL_TOO_OLD_LOGIN_AGAIN",
                    "INVALID_ID_TOKEN",
                    "TOKEN_EXPIRED",
                    "OPERATION_NOT_ALLOWED",
                    "USER_DISABLED",
                }
            )
            if rejected:
                self.wrote = prior_write
            raise ProviderFailure(
                code, uncertain=prior_write if rejected else self.wrote
            )
        return data

    async def login(self, email, password):
        data = await self.request(
            "login",
            {
                "email": email,
                "password": password,
                "returnSecureToken": True,
                "clientType": "CLIENT_TYPE_ANDROID",
            },
        )
        if not isinstance(data, dict) or not all(
            isinstance(data.get(k), str) and data[k] for k in ("idToken", "localId")
        ):
            raise ProviderFailure("invalid_auth_response")
        checked = await self.request("lookup", {"idToken": data["idToken"]})
        users = checked.get("users", []) if isinstance(checked, dict) else []
        if (
            len(users) != 1
            or users[0].get("localId") != data["localId"]
            or users[0].get("disabled")
        ):
            raise ProviderFailure("invalid_auth_response")
        try:
            expires = min(3600, max(60, int(data.get("expiresIn", 3600))))
        except (ValueError, TypeError):
            raise ProviderFailure("invalid_auth_response") from None
        return {
            "auth": data["idToken"],
            "uid": data["localId"],
            "email": email,
        }, expires

    async def profile(self):
        data = await self.request("profile", {"data": None})
        try:
            return await asyncio.to_thread(
                decode_player_record,
                data["result"],
                self.identity["uid"],
                self.identity["email"],
            )
        except (ValueError, TypeError, KeyError, RecursionError):
            raise ProviderFailure(
                "unsupported_player_record", uncertain=self.wrote
            ) from None

    async def cars(self):
        data = await self.request("cars", {"data": ""})
        if isinstance(data, str):
            try:
                data = strict_json(data)
            except (ValueError, RecursionError):
                data = None
        if (
            isinstance(data, dict)
            and "result" not in data
            and isinstance(data.get("data"), dict)
        ):
            data = data["data"]
        value = data.get("result") if isinstance(data, dict) else None
        if isinstance(value, str):
            try:
                value = strict_json(value)
            except (ValueError, RecursionError):
                value = None
        if (
            not isinstance(value, list)
            or len(value) > 1000
            or any(not isinstance(car, dict) for car in value)
        ):
            raise ProviderFailure("invalid_garage_response", uncertain=self.wrote)
        return value

    async def save_profile(self, original, changes):
        record = {**copy.deepcopy(original), **changes}
        payload = await asyncio.to_thread(
            checked_payload, record, self.identity["uid"], original, set(changes)
        )
        data = await self.request(
            "profile_save",
            {"data": {"data": payload, "deviceId": self.identity["uid"][:8]}},
        )
        if not acknowledged(data):
            raise ProviderFailure("provider_result_unknown", uncertain=True)
        actual = await self.profile()
        if not all(
            same_value(actual.get(key), value) for key, value in changes.items()
        ):
            raise ProviderFailure("verification_failed", uncertain=True)
        return actual


def acknowledged(value):
    if value is True or type(value) is int and value == 1:
        return True
    if isinstance(value, str):
        return value in {"1", "true"}
    return isinstance(value, dict) and any(
        acknowledged(value[k]) for k in ("result", "ok", "success") if k in value
    )


def same_value(left, right):
    if isinstance(left, bool) or isinstance(right, bool):
        return type(left) is type(right) and left == right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return (
            math.isfinite(left)
            and math.isfinite(right)
            and math.isclose(left, right, rel_tol=1e-6, abs_tol=1e-5)
        )
    if isinstance(left, list) and isinstance(right, list):
        return len(left) == len(right) and all(
            same_value(a, b) for a, b in zip(left, right)
        )
    if isinstance(left, dict) and isinstance(right, dict):
        return set(left) == set(right) and all(
            same_value(left[k], right[k]) for k in right
        )
    return type(left) is type(right) and left == right


def normalize_remote(code, parameters):
    if code not in PROFILE_CODES or not isinstance(parameters, dict):
        raise ValueError("Unsupported action")
    with_value = {
        "economy_money",
        "economy_coins",
        "account_change_id",
        "account_change_email",
        "account_change_password",
    }
    expected = {"connection_id", "value"} if code in with_value else {"connection_id"}
    if set(parameters) != expected:
        raise ValueError("Unexpected fields")
    result = {"connection_id": str(uuid.UUID(str(parameters["connection_id"])))}
    if code in {"economy_money", "economy_coins"}:
        value = parameters["value"]
        if type(value) is not int or not 1 <= value <= (
            50000000 if code == "economy_money" else 500000
        ):
            raise ValueError("Invalid amount")
        result["value"] = value
    elif code == "account_change_id":
        value = parameters["value"]
        if not isinstance(value, str) or not re.fullmatch(
            r"[A-Za-z0-9_-]{1,32}", value.strip()
        ):
            raise ValueError("Invalid game ID")
        result["value"] = value.strip().upper()
    elif code == "account_change_email":
        value = parameters["value"]
        if (
            not isinstance(value, str)
            or len(value) > 254
            or not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", value)
        ):
            raise ValueError("Invalid email")
        result["value"] = value.strip()
    elif code == "account_change_password":
        value = parameters["value"]
        if (
            not isinstance(value, str)
            or not 6 <= len(value) <= 128
            or any(ord(char) < 32 for char in value)
        ):
            raise ValueError("Invalid password")
        result["value"] = value
    return result


def profile_changes(code, parameters, record):
    record = copy.deepcopy(record)
    if code in {"economy_money", "economy_coins", "account_change_id"}:
        return {
            {
                "economy_money": "money",
                "economy_coins": "coin",
                "account_change_id": "localID",
            }[code]: parameters["value"]
        }
    floats_map = {
        "unlock_w16": [32],
        "unlock_horns": [27, 28, 29, 30, 31],
        "unlock_fuel": [3],
        "unlock_damage": [34],
    }
    if code in floats_map:
        values = list(record.get("floats") or [])
        while len(values) < 35:
            values.append(0.0)
        for index in floats_map[code]:
            values[index] = 1.0
        return {"floats": values}
    if code in {"unlock_animations", "unlock_wheels", "unlock_houses"}:
        if code == "unlock_animations":
            return {
                "animations": sorted(
                    set(record.get("animations", []) + list(range(301)))
                ),
                "emojiPacks": [0, 1],
            }
        integers = list(record.get("integers") or [])
        while len(integers) < 113:
            integers.append(0)
        for index in (
            [0, 1, 2, 3, 4, 5, 110, 111, 112]
            if code == "unlock_wheels"
            else [8, 110, 111, 112]
        ):
            integers[index] = 1
        return {
            "integers": integers,
            **(
                {"wheels": sorted(set(record.get("wheels", []) + list(range(73, 221))))}
                if code == "unlock_wheels"
                else {}
            ),
        }
    if code == "unlock_levels":
        return {"LevelsDoneTime": [0] + [120 if i == 43 else 1 for i in range(1, 110)]}
    if code in {"unlock_male_clothes", "unlock_female_clothes"}:
        gender = "male" if code == "unlock_male_clothes" else "female"
        values = json.loads(
            Path(__file__)
            .with_name("game_cpm1_equipment.json")
            .read_text(encoding="utf-8")
        )
        return {
            "personEquipmentsMale"
            if gender == "male"
            else "personEquipmentsFemale": values[gender]
        }
    if code == "account_fix":
        floats = list(record.get("floats", [])[:55])
        integers = list(record.get("integers", [])[:120])
        floats.extend([0.0] * (55 - len(floats)))
        integers.extend([0] * (120 - len(integers)))
        fixed_f = [
            (173.0 if not v else float(v))
            if i == 1
            else (2.0 if not v else float(v))
            if i == 54
            else 0.0
            if isinstance(v, (int, float)) and v > 1
            else float(v or 0.0)
            for i, v in enumerate(floats)
        ]
        fixed_i = [
            (int(v) if v else 7)
            if i == 113
            else 0
            if isinstance(v, (int, float)) and v > 1
            else int(v or 0)
            for i, v in enumerate(integers)
        ]
        fixed_f[0] = 1.0
        return {"floats": fixed_f, "integers": fixed_i}
    if code == "unlock_all":
        changes = {}
        for name in (
            "unlock_w16",
            "unlock_horns",
            "unlock_damage",
            "unlock_fuel",
            "unlock_animations",
            "unlock_wheels",
            "unlock_houses",
            "unlock_levels",
        ):
            changes.update(profile_changes(name, {}, {**record, **changes}))
        return changes
    raise ValueError("Unsupported profile change")


def profile_result(record):
    def amount(value):
        return value if type(value) is int and 0 <= value <= 2147483647 else None

    return {
        "kind": "cpm1_profile",
        "source": "game_server",
        "verified": True,
        "profile_name": str(record.get("Name", ""))[:120],
        "game_id": str(record.get("localID", ""))[:64],
        "game_money": amount(record.get("money")),
        "game_coins": amount(record.get("coin")),
    }


async def execute_remote(code, parameters, identity, before_write):
    """Return public result, updated identity, optional private garage export."""
    client = CPM1(
        get_settings().cpm_firebase_api_key, copy.deepcopy(identity), before_write
    )
    try:
        if code in {"garage_cloud_inspect", "garage_cloud_export"}:
            from .game_service_adapters import _project_car

            cars = await client.cars()
            projection = [_project_car(car) for car in cars]
            result = {
                "kind": "garage_inspect",
                "readonly": True,
                "source": "game_server",
                "verified": True,
                "cars_count": len(cars),
                "cars": projection,
                "warning": "Гараж получен с сервера CPM1 для подключённого аккаунта. Это не доказательство передачи аккаунта.",
            }
            if code == "garage_cloud_export":
                result["export_available"] = True
            return (
                result,
                None,
                {"cars": cars} if code == "garage_cloud_export" else None,
            )
        if code in {"account_change_email", "account_change_password"}:
            field = "email" if code == "account_change_email" else "password"
            changed = await client.request(
                "identity",
                {
                    "idToken": identity["auth"],
                    field: parameters["value"],
                    "returnSecureToken": True,
                },
            )
            if not isinstance(changed, dict) or not isinstance(
                changed.get("idToken"), str
            ):
                raise ProviderFailure("verification_failed", uncertain=True)
            replacement = {**identity, "auth": changed["idToken"]}
            if field == "email":
                replacement["email"] = parameters["value"]
            lookup = await client.request("lookup", {"idToken": replacement["auth"]})
            users = lookup.get("users", []) if isinstance(lookup, dict) else []
            if (
                len(users) != 1
                or users[0].get("localId") != identity["uid"]
                or field == "email"
                and str(users[0].get("email", "")).casefold()
                != parameters["value"].casefold()
            ):
                raise ProviderFailure("verification_failed", uncertain=True)
            if field == "password":
                replacement, _ = await client.login(
                    identity["email"], parameters["value"]
                )
                if replacement["uid"] != identity["uid"]:
                    raise ProviderFailure("verification_failed", uncertain=True)
            return (
                {
                    "kind": "cpm1_action",
                    "source": "game_server",
                    "verified": True,
                    "summary": "Email изменён."
                    if field == "email"
                    else "Пароль изменён.",
                },
                replacement,
                None,
            )
        record = await client.profile()
        if code == "account_refresh":
            return profile_result(record), None, None
        if code != "economy_rank":
            changes = profile_changes(code, parameters, record)
            record = await client.save_profile(record, changes)
        if code in {"economy_rank", "unlock_all"}:
            fields = (
                "time",
                "cars",
                "car_fix",
                "car_collided",
                "car_exchange",
                "car_trade",
                "car_wash",
                "slicer_cut",
                "drift_max",
                "drift",
                "cargo",
                "delivery",
                "race_win",
                "taxi",
                "levels",
                "gifts",
                "fuel",
                "offroad",
                "speed_banner",
                "reactions",
                "run",
                "real_estate",
                "t_distance",
                "treasure",
                "block_post",
                "push_ups",
                "burnt_tire",
                "passanger_distance",
            )
            rating = {key: 100000 for key in fields}
            rating.update(time=1000000, cars=100, race_win=5000)
            await client.request("rank_set", {"RatingData": rating})
            actual = await client.request("rank_get")
            if (
                not isinstance(actual, dict)
                or type(actual.get("rank")) is not int
                or actual["rank"] < 6
            ):
                raise ProviderFailure("verification_failed", uncertain=True)
        return (
            {
                **profile_result(record),
                "summary": "Изменения подтверждены ответом и повторным чтением сервера.",
            },
            None,
            None,
        )
    except ProviderFailure:
        raise
    except Exception:
        # Never echo upstream payloads, names, credentials or decoder exceptions.
        raise ProviderFailure(
            "provider_execution_error", uncertain=client.wrote
        ) from None
