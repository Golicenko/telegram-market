"""Offline functions operate on a small public projection, never game credentials."""

import ast
import hashlib
import json
from pathlib import Path
import sys

import pytest

from app import game_service_adapters as adapter
from app.game_service_catalog import APPROVED_LOCAL_CODES, CATEGORIES, SERVICES, SOURCE_SHA256, is_local_service
from app.game_cpm1_provider import PROFILE_CODES, CONTROL_CODES


def inspect(raw):
    value = json.dumps(raw, ensure_ascii=False) if not isinstance(raw, str) else raw
    return adapter.normalize_parameters("garage_inspect", {"garage_json": value})


def compare(expected, actual):
    safe = adapter.normalize_parameters("garage_compare", {
        "expected_json": json.dumps(expected), "actual_json": json.dumps(actual),
    })
    return adapter.execute_local("garage_compare", safe)


def test_complete_menu_catalog_separates_local_network_and_control_adapters():
    assert {row["code"] for row in CATEGORIES} == {"account", "economy", "cars", "unlocks", "generator", "garage", "history"}
    codes = [row["code"] for row in SERVICES]
    assert len(codes) == len(set(codes))
    assert APPROVED_LOCAL_CODES == {"garage_inspect", "garage_compare"}
    assert {row["code"] for row in SERVICES if row["adapter"]} == APPROVED_LOCAL_CODES | PROFILE_CODES | CONTROL_CODES
    assert all(row["source_functions"] and row["source_lines"] for row in SERVICES)
    assert all(row["unavailable_reason"] for row in SERVICES if not row["adapter"])
    assert {f"cars_model_{number}" for number in (266, 263, 268, 267, 265, 276, 274, 275, 258, 264)} <= set(codes)
    for code in ("unlock_smoke", "unlock_police"):
        row = next(row for row in SERVICES if row["code"] == code)
        assert "уже в исходном боте" in row["unavailable_reason"]
    assert not any("cpm2" in row["code"] for row in SERVICES)
    assert not is_local_service(None) and not is_local_service({"code": "garage_inspect"})


def test_bundled_car_names_are_only_the_source_literal_not_a_source_import():
    names = adapter._car_names()
    assert len(names) == 235
    assert all(isinstance(key, str) and isinstance(value, str) for key, value in names.items())
    assert min(map(int, names)) == 0 and max(map(int, names)) == 274
    assert "cpm1_bot" not in sys.modules
    source = ast.parse(Path(adapter.__file__).read_text(encoding="utf-8"))
    imports = {node.module.split(".")[0] for node in ast.walk(source) if isinstance(node, ast.ImportFrom) and node.module}
    imports |= {name.name.split(".")[0] for node in ast.walk(source) if isinstance(node, ast.Import) for name in node.names}
    assert not imports & {"requests", "aiohttp", "telebot", "socket", "subprocess", "importlib", "cpm1_bot"}
    assert not any(isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in {"eval", "exec", "compile"} for node in ast.walk(source))


def test_original_source_remains_byte_identical_when_owner_attachment_is_available():
    path = Path("C:/Users/Admin/Desktop/cpm1_bot.py")
    if not path.is_file():
        pytest.skip("Owner attachment is intentionally not shipped in Git or Docker")
    assert hashlib.sha256(path.read_bytes()).hexdigest() == SOURCE_SHA256


@pytest.mark.parametrize("wrapped", [False, True])
def test_inspect_accepts_list_or_source_export_and_discards_all_private_fields(wrapped):
    cars = [{"CarID": 0, "Name": "Ignored custom name for known model", "password": "DO-NOT-STORE",
             "email": "private@example.org", "token": "SECRET-TOKEN", "owner": {"refresh_token": "REFRESH"},
             "Vinyls": [{"data": "PRIVATE-RAW-VINYL"}]},
            {"car_id": "999", "CarName": "Custom car", "Vinyls": "0", "FirebaseUID": "PRIVATE-UID"}]
    raw = {"export_type": "cpm1_garage_info_read_only", "account_uid": "ACCOUNT-UID", "email": "ROOT-MAIL",
           "password": "ROOT-PASSWORD", "cars": cars} if wrapped else cars
    safe = inspect(raw)
    assert set(safe) == {"garage"}
    result = adapter.execute_local("garage_inspect", safe)
    assert result["readonly"] and result["source"] == "uploaded_json" and result["cars_count"] == 2
    assert result["cars"][0] == {"car_id": "0", "name": adapter._car_names()["0"], "has_vinyl": True}
    assert result["cars"][1] == {"car_id": "999", "name": "Custom car", "has_vinyl": False}
    for value in (safe, result):
        text = json.dumps(value)
        for secret in ("DO-NOT-STORE", "private@example.org", "SECRET-TOKEN", "REFRESH", "PRIVATE-RAW-VINYL", "PRIVATE-UID", "ACCOUNT-UID", "ROOT-MAIL", "ROOT-PASSWORD"):
            assert secret not in text
    result["cars"][0]["name"] = "Changed outside adapter"
    assert safe["garage"][0]["name"] == adapter._car_names()["0"]


def test_no_missing_id_is_invented_and_empty_garage_is_a_real_empty_result():
    assert inspect([{"Name": "Unknown ID"}])["garage"][0]["car_id"] == ""
    result = adapter.execute_local("garage_inspect", inspect([]))
    assert result["cars_count"] == 0 and result["cars"] == []
    assert "не запрашиваются и не изменяются" in result["warning"]


@pytest.mark.parametrize("value,expected", [(None, False), (False, False), (0, False), ([], False), ({}, False),
                                            ("0", False), ("NULL", False), ("false", False),
                                            ([{}], True), ({"raw": "not returned"}, True), (2, True), ("encoded", True)])
def test_vinyl_presence_is_a_boolean_not_an_exposed_payload(value, expected):
    assert inspect([{"CarID": 999, "Vinyls": value}])["garage"][0]["has_vinyl"] is expected


@pytest.mark.parametrize("raw", ["", "not-json", "{", "42", "true", "null", '{}', '{"cars":null}',
                                '{"cars":{}}', '[null]', '[true]', '["PRIVATE-INVALID-RECORD"]'])
def test_bad_structure_has_safe_error_without_echoing_input(raw):
    with pytest.raises(ValueError) as error:
        inspect(raw)
    if len(raw) > 15:
        assert raw not in str(error.value)
    assert "PRIVATE-INVALID-RECORD" not in str(error.value)


@pytest.mark.parametrize("raw", ['{"cars":[],"cars":[]}', '[{"CarID":1,"carid":2}]',
                                '{"cars":[],"metadata":NaN}', '{"cars":[],"metadata":Infinity}',
                                '{"cars":[],"metadata":-Infinity}', '{"cars":[],"metadata":1e9999}',
                                '{"cars":[],"metadata":123456789012345678901}'])
def test_duplicate_keys_and_unbounded_or_nonfinite_numbers_are_rejected(raw):
    with pytest.raises(ValueError):
        inspect(raw)


def test_json_size_depth_and_count_limits_and_escaped_brackets():
    with pytest.raises(ValueError, match="2 МБ"):
        inspect(" " * (adapter.MAX_JSON_BYTES + 1))
    with pytest.raises(ValueError, match="2 МБ"):
        inspect(json.dumps({"cars": [], "ignored": "😀" * (adapter.MAX_JSON_BYTES // 4)}, ensure_ascii=False))
    with pytest.raises(ValueError, match="12"):
        inspect('[' * 13 + ']' * 13)
    with pytest.raises(ValueError, match="1000"):
        inspect([{}] * 1001)
    assert len(inspect([{}] * 1000)["garage"]) == 1000
    value = inspect([{"CarID": 999, "name": 'Escaped " [ { } ] \\ name'}])
    assert "Escaped" in value["garage"][0]["name"]


def test_comparison_combined_utf8_size_is_bounded_before_parsing():
    partial = json.dumps({"cars": [], "ignored": "x" * (adapter.MAX_JSON_BYTES // 2)})
    with pytest.raises(ValueError, match="2 МБ"):
        adapter.normalize_parameters("garage_compare", {"expected_json": partial, "actual_json": partial})
    exact = "[]" + " " * (adapter.MAX_JSON_BYTES - 4)
    assert adapter.normalize_parameters("garage_compare", {"expected_json": exact, "actual_json": "[]"}) == {"expected": [], "actual": []}
    with pytest.raises(ValueError, match="Некорректный"):
        adapter.normalize_parameters("garage_compare", {"expected_json": "[]", "actual_json": "\ud800"})


@pytest.mark.parametrize("value", [True, False, -1, 2147483648, "2147483648", "12345678901", "not-an-id", 1.0, {}, []])
def test_car_id_cannot_be_a_private_string_or_wrong_scalar(value):
    # Empty dict/list values are treated as absent by the source pick rule.
    if value in ({}, []):
        assert inspect([{"CarID": value}])["garage"][0]["car_id"] == ""
    else:
        with pytest.raises(ValueError):
            inspect([{"CarID": value}])


def test_car_names_are_bounded_plain_data_and_invalid_storage_characters_are_rejected():
    assert inspect([{"CarID": 999, "Name": "x" * 1000}])["garage"][0]["name"] == "x" * adapter.MAX_NAME_LENGTH
    assert inspect([{"CarID": "000274"}])["garage"][0]["car_id"] == "274"
    assert inspect([{"CarID": 999, "Name": "<script>alert(1)</script>"}])["garage"][0]["name"] == "<script>alert(1)</script>"
    for value in ("bad\x00name", "bad\ud800name", "bad\x7fname"):
        with pytest.raises(ValueError, match="недопустимые"):
            inspect(json.dumps([{"CarID": 999, "Name": value}]))
    with pytest.raises(ValueError):
        inspect([{"CarID": 999, "Name": {"password": "SECRET"}}])


@pytest.mark.parametrize("code,parameters", [("garage_inspect", {}), ("garage_inspect", {"garage_json": "[]", "password": "SECRET"}),
                                           ("garage_compare", {"expected_json": "[]"}),
                                           ("garage_compare", {"expected_json": "[]", "actual_json": "[]", "admin": True})])
def test_unknown_or_missing_operation_parameters_cannot_change_price_or_rights(code, parameters):
    with pytest.raises(ValueError) as error:
        adapter.normalize_parameters(code, parameters)
    assert "SECRET" not in str(error.value)


def test_all_remote_operations_stay_unexecutable_even_with_admin_parameters():
    for row in SERVICES:
        if row["code"] in APPROVED_LOCAL_CODES:
            continue
        for function in (adapter.normalize_parameters, adapter.execute_local):
            with pytest.raises(ValueError, match="не подключена"):
                function(row["code"], {"admin": True, "price": 0, "password": "SECRET"})


def test_comparison_preserves_duplicate_multiplicity_and_flags_missing_changed_and_extra_records():
    car = {"CarID": 999, "Name": "A"}
    same = compare([car, car], [car, car])
    assert same["status"] == "COUNT_MATCHED" and same["exact_match"]
    assert same["readonly"] and same["source"] == "uploaded_json"
    missing = compare([car, car], [car])
    assert missing["status"] == "INCOMPLETE" and missing["missing_car_count"] == missing["unmatched_expected_car_records"] == 1
    changed = compare([car, car], [car, {"CarID": 999, "Name": "B"}])
    assert changed["status"] == "CHECK_DIFFERENCES" and changed["missing_car_count"] == 0
    assert changed["unmatched_expected_car_records"] == changed["unexpected_actual_car_records"] == 1
    extra = compare([car], [car, car])
    assert extra["status"] == "CHECK_DIFFERENCES" and extra["unexpected_actual_car_records"] == 1
    assert not extra["exact_match"]


def test_comparison_is_order_independent_and_explicitly_only_a_safe_projection():
    a, b = {"CarID": 999, "Name": "A"}, {"CarID": 998, "Name": "B"}
    assert compare([a, b], [b, a])["exact_match"]
    projected = compare([{**a, "color": "red", "password": "SECRET-A"}], [{**a, "color": "blue", "password": "SECRET-B"}])
    assert projected["exact_match"]
    assert "только ID модели" in projected["warning"] and "не проверка игрового аккаунта" in projected["warning"]
    assert "SECRET" not in json.dumps(projected)
    assert compare([], [])["exact_match"]


def test_execution_rejects_non_normalized_or_corrupted_stored_parameters():
    for parameters in ({"garage_json": "[]"}, {"garage": [], "token": "SECRET"},
                       {"garage": [{"car_id": "1", "name": "A", "has_vinyl": False, "password": "SECRET"}]},
                       {"garage": [{"car_id": "1", "name": "A", "has_vinyl": "false"}]},
                       {"garage": [{"car_id": "01", "name": "A", "has_vinyl": False}]},
                       {"garage": [{"car_id": "1", "name": "bad\x00name", "has_vinyl": False}]},
                       {"garage": [{"car_id": "1", "name": "bad\ud800name", "has_vinyl": False}]}):
        with pytest.raises(ValueError):
            adapter.execute_local("garage_inspect", parameters)
