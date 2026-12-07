"""Bounded offline diagnostics, separated from the source bot's credentials/network.

No original-module import, remote API, credential collection, archive decoding,
binary deserialization or game mutation is performed. Only the safe projection
returned by normalize_parameters may be persisted in an operation record.
"""

from collections import Counter
from functools import lru_cache
import json
import math
from pathlib import Path
import re

from .game_service_catalog import is_local_service

MAX_JSON_BYTES = 2 * 1024 * 1024
MAX_JSON_DEPTH = 12
MAX_CARS = 1000
MAX_NAME_LENGTH = 120
INVALID_JSON = "Некорректный JSON гаража. Загрузите JSON-массив автомобилей или объект с полем cars."
INSPECT_WARNING = "Анализируется только предоставленный JSON: ID модели, название и наличие винилов. Данные в игре не запрашиваются и не изменяются."
COMPARE_WARNING = "Сравниваются только ID модели, название и наличие винилов в двух предоставленных JSON. Это не проверка игрового аккаунта и не подтверждение полных данных или успешной передачи."


@lru_cache(maxsize=1)
def _car_names():
    # Audited literal CAR_NAMES (235 entries), not an import of the source bot.
    return json.loads(Path(__file__).with_name("game_service_car_names.json").read_text(encoding="utf-8"))


def _unique_pairs(pairs):
    result, seen = {}, set()
    for key, value in pairs:
        canonical = key.casefold()
        if canonical in seen:
            raise ValueError(INVALID_JSON)
        seen.add(canonical)
        result[key] = value
    return result


def _number(value):
    if len(value) > 40:
        raise ValueError(INVALID_JSON)
    parsed = float(value)
    if not math.isfinite(parsed):
        raise ValueError(INVALID_JSON)
    return parsed


def _integer(value):
    if len(value.lstrip("-")) > 20:
        raise ValueError(INVALID_JSON)
    return int(value)


def _nonfinite(_value):
    raise ValueError(INVALID_JSON)


def _check_json_depth(raw):
    depth, in_string, escaped = 0, False, False
    for character in raw:
        if in_string:
            if escaped:
                escaped = False
            elif character == "\\":
                escaped = True
            elif character == '"':
                in_string = False
        elif character == '"':
            in_string = True
        elif character in "[{":
            depth += 1
            if depth > MAX_JSON_DEPTH:
                raise ValueError("JSON слишком глубоко вложен. Допустимо не более 12 уровней.")
        elif character in "]}":
            depth -= 1
            if depth < 0:
                raise ValueError(INVALID_JSON)


def _parse_cars(raw):
    if not isinstance(raw, str):
        raise ValueError(INVALID_JSON)
    try:
        if len(raw) > MAX_JSON_BYTES or len(raw.encode("utf-8")) > MAX_JSON_BYTES:
            raise ValueError("JSON слишком большой. Максимальный размер файла — 2 МБ.")
    except UnicodeError:
        raise ValueError(INVALID_JSON) from None
    if not raw.strip():
        raise ValueError(INVALID_JSON)
    _check_json_depth(raw)
    try:
        data = json.loads(raw.removeprefix("\ufeff"), object_pairs_hook=_unique_pairs,
                          parse_constant=_nonfinite, parse_float=_number, parse_int=_integer)
    except (ValueError, RecursionError, UnicodeError, OverflowError):
        raise ValueError(INVALID_JSON) from None
    cars = data.get("cars") if isinstance(data, dict) else data
    if not isinstance(cars, list) or len(cars) > MAX_CARS:
        raise ValueError("Нужен список автомобилей: не более 1000 записей в одном JSON.")
    if any(not isinstance(car, dict) for car in cars):
        raise ValueError("Каждая запись автомобиля должна быть JSON-объектом.")
    return [_project_car(car) for car in cars]


def _pick(car, *aliases):
    lower = {key.casefold(): value for key, value in car.items()}
    for key in aliases:
        value = lower.get(key.casefold())
        if value is not None and value != "" and value != [] and value != {}:
            return value
    return None


def _car_id(value):
    if value is None:
        return ""
    if type(value) is int and 0 <= value <= 2147483647:
        return str(value)
    if isinstance(value, str) and re.fullmatch(r"[0-9]{1,10}", value.strip()):
        number = int(value.strip())
        if number <= 2147483647:
            return str(number)
    raise ValueError("Car ID должен быть неотрицательным целым идентификатором модели.")


def _project_car(car):
    car_id = _car_id(_pick(car, "CarID", "car_id", "ID"))
    raw_name = _pick(car, "CarModel", "Model", "Name", "CarName")
    if raw_name is not None and not isinstance(raw_name, str):
        raise ValueError("Название автомобиля должно быть текстом.")
    name = _car_names().get(car_id) or raw_name or (f"Car {car_id}" if car_id else "Модель не указана")
    if any((ord(char) < 32 and char not in "\t\n\r") or 127 <= ord(char) <= 159 for char in name):
        raise ValueError("Название автомобиля содержит недопустимые символы.")
    try:
        name.encode("utf-8")
    except UnicodeError:
        raise ValueError("Название автомобиля содержит недопустимые символы.") from None
    name = " ".join(name.split())[:MAX_NAME_LENGTH]
    vinyl = _pick(car, "Vynils", "Vinyls", "has_vinyl")
    has_vinyl = bool(vinyl)
    if isinstance(vinyl, str) and vinyl.strip().casefold() in {"", "0", "null", "false"}:
        has_vinyl = False
    # No raw record, account UID, credentials, token or vinyl payload survives.
    return {"car_id": car_id, "name": name, "has_vinyl": has_vinyl}


def normalize_parameters(code, parameters):
    if not is_local_service(code):
        raise ValueError("Эта операция ещё не подключена к проверенному исполнителю.")
    keys = {"garage_json"} if code == "garage_inspect" else {"expected_json", "actual_json"}
    if not isinstance(parameters, dict) or set(parameters) != keys:
        raise ValueError("Параметры операции не соответствуют выбранной услуге.")
    raw_files = list(parameters.values())
    if any(not isinstance(raw, str) for raw in raw_files):
        raise ValueError(INVALID_JSON)
    try:
        if (sum(map(len, raw_files)) > MAX_JSON_BYTES
                or sum(len(raw.encode("utf-8")) for raw in raw_files) > MAX_JSON_BYTES):
            raise ValueError("JSON слишком большой. Суммарный размер файлов — не более 2 МБ.")
    except UnicodeError:
        raise ValueError(INVALID_JSON) from None
    if code == "garage_inspect":
        return {"garage": _parse_cars(parameters["garage_json"])}
    return {"expected": _parse_cars(parameters["expected_json"]), "actual": _parse_cars(parameters["actual_json"])}


def _safe_cars(cars):
    if not isinstance(cars, list) or len(cars) > MAX_CARS:
        raise ValueError("Некорректные сохранённые параметры операции.")
    result = []
    for car in cars:
        if (not isinstance(car, dict) or set(car) != {"car_id", "name", "has_vinyl"}
                or not isinstance(car["car_id"], str) or len(car["car_id"]) > 10
                or not isinstance(car["name"], str) or len(car["name"]) > MAX_NAME_LENGTH
                or type(car["has_vinyl"]) is not bool):
            raise ValueError("Некорректные сохранённые параметры операции.")
        if car["car_id"]:
            if _car_id(car["car_id"]) != car["car_id"]:
                raise ValueError("Некорректные сохранённые параметры операции.")
        if any(ord(char) < 32 or 127 <= ord(char) <= 159 for char in car["name"]):
            raise ValueError("Некорректные сохранённые параметры операции.")
        try:
            car["name"].encode("utf-8")
        except UnicodeError:
            raise ValueError("Некорректные сохранённые параметры операции.") from None
        result.append(dict(car))
    return result


def execute_local(code, parameters):
    if not is_local_service(code):
        raise ValueError("Эта операция ещё не подключена к проверенному исполнителю.")
    expected_keys = {"garage"} if code == "garage_inspect" else {"expected", "actual"}
    if not isinstance(parameters, dict) or set(parameters) != expected_keys:
        raise ValueError("Некорректные сохранённые параметры операции.")
    common = {"kind": code, "readonly": True, "source": "uploaded_json"}
    if code == "garage_inspect":
        cars = _safe_cars(parameters["garage"])
        return {**common, "cars_count": len(cars), "cars": cars, "warning": INSPECT_WARNING}
    expected, actual = _safe_cars(parameters["expected"]), _safe_cars(parameters["actual"])
    # Source compare_car_data used sets and lost duplicate multiplicity. Counter
    # preserves repeats and flags unexpected extras in this safe projection.
    def fingerprints(cars):
        return Counter((car["car_id"], car["name"], car["has_vinyl"]) for car in cars)
    expected_counts, actual_counts = fingerprints(expected), fingerprints(actual)
    unmatched = sum((expected_counts - actual_counts).values())
    unexpected = sum((actual_counts - expected_counts).values())
    status = "INCOMPLETE" if len(actual) < len(expected) else "CHECK_DIFFERENCES" if unmatched or unexpected else "COUNT_MATCHED"
    return {**common, "status": status, "expected_car_count": len(expected), "actual_car_count": len(actual),
            "missing_car_count": max(0, len(expected) - len(actual)),
            "unmatched_expected_car_records": unmatched, "unexpected_actual_car_records": unexpected,
            "exact_match": not unmatched and not unexpected, "warning": COMPARE_WARNING}
