"""CPM1 MemoryPack wire format extracted from the owner-provided source.

Only data codecs: no bot, HTTP, SQLite, credentials, or module side effects.
Network input is bounded and strictly validated before decoding or serialization.
"""

import base64
import json
import math
import struct
import zlib
from typing import Any, Dict, List, Optional

import brotli
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
import hashlib

HAS_BROTLI = True
MAX_BYTES = 4 * 1024 * 1024


def make_xor_key(uid: str) -> bytes:
    chars = list(str(uid or ""))
    if len(chars) >= 9:
        chars[1], chars[8] = chars[8], chars[1]
    if len(chars) >= 3:
        chars.pop(2)
    if len(chars) >= 5:
        chars.append(chars[4])
    key = "".join(chars).encode("utf-8")
    return key or b"0"


def xor_bytes(data: bytes, key: bytes) -> bytes:
    return bytes(data[i] ^ key[i % len(key)] for i in range(len(data)))


class Reader:
    def __init__(self, data: bytes):
        if len(data) > MAX_BYTES:
            raise ValueError("Record too large")
        self.buf = data
        self.pos = 0

    def has_bytes(self, n: int) -> bool:
        return 0 <= n and self.pos + n <= len(self.buf)

    def read_byte(self) -> int:
        if not self.has_bytes(1):
            raise ValueError("Truncated byte")
        value = self.buf[self.pos]
        self.pos += 1
        return value

    def read_int(self) -> int:
        if not self.has_bytes(4):
            raise ValueError("Truncated integer")
        value = struct.unpack_from("<i", self.buf, self.pos)[0]
        self.pos += 4
        return value

    def read_float(self) -> float:
        if not self.has_bytes(4):
            raise ValueError("Truncated float")
        value = struct.unpack_from("<f", self.buf, self.pos)[0]
        self.pos += 4
        if not math.isfinite(value):
            raise ValueError("Invalid float")
        return value

    def read_string(self) -> str:
        marker = self.read_int()
        if marker in (0, -1):
            return ""
        length = (-marker) - 1 if marker < -1 else marker
        if marker < -1:
            self.read_int()
        if length < 0 or length > 32768:
            raise ValueError("Invalid string size")
        if not self.has_bytes(length):
            raise ValueError("Truncated string")
        text = self.buf[self.pos : self.pos + length].decode("utf-8", errors="replace")
        self.pos += length
        return text.replace("\x00", "").strip()

    def read_list(self, item_fn):
        count = self.read_int()
        if count < -1 or count > 10000:
            raise ValueError("Invalid list size")
        if count <= 0:
            return []
        result = []
        for _ in range(count):
            if self.pos >= len(self.buf):
                raise ValueError("Truncated list")
            value = item_fn()
            if value is not None:
                result.append(value)
        return result

    def read_dict(self) -> dict:
        count = self.read_int()
        if count < -1 or count > 10000:
            raise ValueError("Invalid dictionary size")
        if count <= 0:
            return {}
        result = {}
        for _ in range(count):
            if self.pos >= len(self.buf):
                raise ValueError("Truncated dictionary")
            key = self.read_int()
            result[key] = self.read_int()
        return result

    def read_equipment(self):
        if self.read_byte() in (0, 255):
            return None
        return {
            "hair": self.read_list(self.read_int),
            "face": self.read_list(self.read_int),
            "beard": self.read_list(self.read_int),
            "cap": self.read_list(self.read_int),
            "mask": self.read_list(self.read_int),
            "top": self.read_list(self.read_int),
            "gloves": self.read_list(self.read_int),
            "bag": self.read_list(self.read_int),
            "pants": self.read_list(self.read_int),
            "shoes": self.read_list(self.read_int),
            "glasses": self.read_list(self.read_int),
            "SelectedEquipments": self.read_list(self.read_int),
            "Gender": self.read_int(),
        }


def parse_player(buf: bytes) -> dict:
    r = Reader(buf)
    if r.read_byte() in (0, 255):
        return None
    player = {}
    player["Name"] = r.read_string()
    player["money"] = r.read_int()
    player["coin"] = r.read_int()
    player["localID"] = r.read_string()
    player["boughtFsos"] = r.read_list(r.read_int)

    def read_friend():
        r.read_byte()
        return {
            "id": r.read_string(),
            "Name": r.read_string(),
            "accountID": r.read_string(),
        }

    player["FriendsID"] = r.read_list(read_friend)
    player["LevelsDoneTime"] = r.read_list(r.read_float)
    player["floats"] = r.read_list(r.read_float)
    player["integers"] = r.read_list(r.read_int)
    player["fcar"] = r.read_list(r.read_int)
    player["favouriteWheels"] = r.read_list(r.read_int)
    player["favouriteVinyls"] = r.read_list(r.read_int)
    player["favouriteEmojis"] = r.read_list(r.read_int)
    player["personEquipmentsMale"] = r.read_equipment()
    player["personEquipmentsFemale"] = r.read_equipment()
    if r.read_byte() in (0, 255):
        player["platesData"] = None
    else:

        def read_vinyl():
            r.read_byte()

            def rv():
                return {"x": r.read_float(), "y": r.read_float(), "z": r.read_float()}

            return {
                "vectors": r.read_list(rv),
                "v": r.read_list(r.read_string),
                "floats": r.read_list(r.read_float),
                "text": r.read_string(),
            }

        def read_plate():
            r.read_byte()
            return {
                "plateId": r.read_int(),
                "frontCarId": r.read_int(),
                "rearCarId": r.read_int(),
                "vinyls": r.read_list(read_vinyl),
            }

        player["platesData"] = {"allPlates": r.read_list(read_plate)}
    if r.read_byte() in (0, 255):
        player["carIDnStatus"] = None
    else:
        player["carIDnStatus"] = {
            "carGeneratedIDs": r.read_list(r.read_string),
            "carStatus": r.read_list(r.read_int),
        }
    player["allData"] = r.read_string()
    player["flags"] = r.read_dict()
    player["animations"] = r.read_list(r.read_int)
    player["emojiPacks"] = r.read_list(r.read_int)
    player["wheels"] = r.read_list(r.read_int)
    player["boughtPoliceLights"] = r.read_list(r.read_int)
    player["boughtPoliceSirens"] = r.read_list(r.read_int)
    return player


class Writer:
    def __init__(self):
        self._p: List[bytes] = []

    def write_byte(self, v):
        self._p.append(bytes([int(v or 0) & 0xFF]))

    def write_int(self, v):
        self._p.append(struct.pack("<i", int(v or 0)))

    def write_float(self, v):
        self._p.append(struct.pack("<f", float(v or 0.0)))

    def write_string(self, s):
        if s is None:
            self._p.append(struct.pack("<i", -1))
            return
        s = str(s)
        if s == "":
            self._p.append(struct.pack("<i", 0))
            return
        enc = s.encode("utf-8")
        self._p.append(struct.pack("<ii", -(len(enc)) - 1, len(s)) + enc)

    def write_list(self, lst, fn):
        if lst is None:
            self._p.append(struct.pack("<i", -1))
            return
        self._p.append(struct.pack("<i", len(lst)))
        for item in lst:
            fn(item)

    def write_equipment(self, data):
        if not data:
            self.write_byte(0)
            return
        self.write_byte(13)
        for key in [
            "hair",
            "face",
            "beard",
            "cap",
            "mask",
            "top",
            "gloves",
            "bag",
            "pants",
            "shoes",
            "glasses",
            "SelectedEquipments",
        ]:
            self.write_list(data.get(key, []), self.write_int)
        self.write_int(data.get("Gender", 0))

    def write_plates(self, data):
        if not data:
            self.write_byte(0)
            return
        self.write_byte(1)
        plates = data.get("allPlates", [])
        self._p.append(struct.pack("<i", len(plates)))
        for plate in plates:
            self.write_byte(4)
            self.write_int(plate.get("plateId", 0))
            self.write_int(plate.get("frontCarId", 0))
            self.write_int(plate.get("rearCarId", 0))
            vinyls = plate.get("vinyls", [])
            self._p.append(struct.pack("<i", len(vinyls)))
            for vinyl in vinyls:
                self.write_byte(4)
                vecs = vinyl.get("vectors", [])
                self._p.append(struct.pack("<i", len(vecs)))
                for vec in vecs:
                    self._p.append(
                        struct.pack(
                            "<fff", vec.get("x", 0), vec.get("y", 0), vec.get("z", 0)
                        )
                    )
                self.write_list(vinyl.get("v", []), self.write_string)
                self.write_list(vinyl.get("floats", []), self.write_float)
                self.write_string(vinyl.get("text", ""))

    def write_car_id_status(self, data):
        if not data:
            self.write_byte(0)
            return
        self.write_byte(2)
        self.write_list(data.get("carGeneratedIDs", []), self.write_string)
        self.write_list(data.get("carStatus", []), self.write_int)

    def to_bytes(self):
        return b"".join(self._p)


FIELD_MAPPING = [
    (1, "localID"),
    (2, "money"),
    (3, "Name"),
    (4, "coin"),
    (5, "allData"),
    (6, "boughtFsos"),
    (7, "boughtPoliceLights"),
    (8, "boughtPoliceSirens"),
    (9, "FriendsID"),
    (10, "LevelsDoneTime"),
    (11, "floats"),
    (12, "integers"),
    (13, "fcar"),
    (14, "favouriteWheels"),
    (15, "favouriteVinyls"),
    (16, "favouriteEmojis"),
    (43, "platesData"),
    (44, "carIDnStatus"),
    (45, "flags"),
    (46, "animations"),
    (47, "emojiPacks"),
    (48, "wheels"),
]

MALE_EQUIP_FIELD_MAPPING = [
    (17, "Gender", "int"),
    (18, "bag", "list"),
    (19, "beard", "list"),
    (20, "cap", "list"),
    (21, "face", "list"),
    (22, "glasses", "list"),
    (23, "gloves", "list"),
    (24, "hair", "list"),
    (25, "mask", "list"),
    (26, "top", "list"),
    (27, "pants", "list"),
    (28, "shoes", "list"),
    (29, "SelectedEquipments", "list"),
]

FEMALE_EQUIP_FIELD_MAPPING = [
    (30, "Gender", "int"),
    (31, "bag", "list"),
    (32, "beard", "list"),
    (33, "cap", "list"),
    (34, "face", "list"),
    (35, "glasses", "list"),
    (36, "gloves", "list"),
    (37, "hair", "list"),
    (38, "mask", "list"),
    (39, "pants", "list"),
    (40, "shoes", "list"),
    (41, "top", "list"),
    (42, "SelectedEquipments", "list"),
]

INT_LIST_FIELDS = {6, 7, 8, 12, 13, 14, 15, 16, 46, 47, 48}

FLOAT_LIST_FIELDS = {10, 11}

ALWAYS_SEND = {"allData"}


def _field_modified(new_value, old_value) -> bool:
    if new_value is None and old_value is None:
        return False
    if new_value is None or old_value is None:
        return True
    if type(new_value) is not type(old_value):
        return True
    if isinstance(new_value, (dict, list)):
        return json.dumps(new_value, sort_keys=True) != json.dumps(
            old_value, sort_keys=True
        )
    return new_value != old_value


def serialize_field(fid: int, value: Any) -> Optional[bytes]:
    w = Writer()
    if fid in (1, 3, 5):
        w.write_string(value)
        return w.to_bytes()
    if fid in (2, 4):
        w.write_int(value or 0)
        return w.to_bytes()
    if fid == 9:
        friends = value or []
        w._p.append(struct.pack("<i", len(friends)))
        for friend in friends:
            friend = friend or {}
            w.write_byte(3)
            w.write_string(friend.get("id", ""))
            w.write_string(friend.get("Name", ""))
            w.write_string(friend.get("accountID", ""))
        return w.to_bytes()
    if fid in INT_LIST_FIELDS:
        w.write_list(value or [], w.write_int)
        return w.to_bytes()
    if fid in FLOAT_LIST_FIELDS:
        w.write_list(value or [], w.write_float)
        return w.to_bytes()
    if fid == 43:
        w.write_plates(value)
        return w.to_bytes()
    if fid == 44:
        w.write_car_id_status(value)
        return w.to_bytes()
    if fid == 45:
        flags = value or {}
        w._p.append(struct.pack("<i", len(flags)))
        for key, val in flags.items():
            w.write_int(int(key))
            w.write_int(int(val))
        return w.to_bytes()
    return None


def build_payload(
    record: Dict[str, Any],
    uid: str,
    original: Optional[Dict[str, Any]] = None,
    force_fields: Optional[set] = None,
) -> str:
    force_fields = set(force_fields or [])
    fields = []
    for fid, key in FIELD_MAPPING:
        value = record.get(key)
        if key == "allData" and not value:
            value = "4E289F895764C93D5330D01F214BC138F86BF8CB"
        if value is None:
            continue
        if key in ALWAYS_SEND:
            should_send = isinstance(value, str) and len(value) > 0
        elif key in force_fields:
            should_send = True
        elif original is not None:
            should_send = _field_modified(value, original.get(key))
        else:
            should_send = not force_fields
        if not should_send:
            continue
        raw = serialize_field(fid, value)
        if raw is not None:
            fields.append((fid, raw))

    for eq_key, eq_map in (
        ("personEquipmentsMale", MALE_EQUIP_FIELD_MAPPING),
        ("personEquipmentsFemale", FEMALE_EQUIP_FIELD_MAPPING),
    ):
        eq_val = record.get(eq_key)
        if not isinstance(eq_val, dict):
            continue
        if (
            eq_key in force_fields
            or (original is None and not force_fields)
            or (original is not None and _field_modified(eq_val, original.get(eq_key)))
        ):
            for fid, subkey, kind in eq_map:
                w = Writer()
                if kind == "int":
                    w.write_int(eq_val.get(subkey, 1))
                else:
                    w.write_list(eq_val.get(subkey, []), w.write_int)
                fields.append((fid, w.to_bytes()))

    fields.sort(key=lambda item: item[0])
    parts = [struct.pack("<i", len(fields))]
    for fid, raw in fields:
        parts.append(struct.pack("<hi", fid, len(raw)))
        parts.append(raw)
    combined = b"".join(parts)
    compressed = brotli.compress(combined, quality=4) if HAS_BROTLI else zlib.compress(combined)
    encrypted = xor_bytes(compressed, make_xor_key(uid))
    return base64.b64encode(encrypted).decode("ascii")


def bounded_decompress(raw):
    """Bound output during decompression, including Brotli streams."""
    for window in (zlib.MAX_WBITS | 16, zlib.MAX_WBITS):
        try:
            decoder = zlib.decompressobj(window)
            value = decoder.decompress(raw, MAX_BYTES + 1)
            if len(value) > MAX_BYTES or decoder.unconsumed_tail:
                raise ValueError("Oversized compressed record")
            if decoder.eof and decoder.unused_data:
                raise ValueError("Trailing compressed data")
            if decoder.eof:
                return value
        except zlib.error:
            pass
    try:
        decoder = brotli.Decompressor()
        value = decoder.process(raw, output_buffer_limit=MAX_BYTES + 1)
        if len(value) > MAX_BYTES or not decoder.is_finished():
            raise ValueError("Oversized or incomplete Brotli record")
        return value
    except brotli.error:
        return None


def strict_json(value):
    if len(value) > MAX_BYTES:
        raise ValueError("Record too large")

    def invalid(_value):
        raise ValueError("Invalid JSON number")

    def pairs(items):
        result = {}
        for key, item in items:
            if key in result:
                raise ValueError("Duplicate JSON key")
            result[key] = item
        return result

    result = json.loads(value, parse_constant=invalid, object_pairs_hook=pairs)
    pending = [(result, 0)]
    while pending:
        item, depth = pending.pop()
        if depth > 16:
            raise ValueError("Record too deeply nested")
        if isinstance(item, dict):
            if len(item) > 10000:
                raise ValueError("Too many fields")
            pending.extend((v, depth + 1) for v in item.values())
        elif isinstance(item, list):
            if len(item) > 10000:
                raise ValueError("Too many items")
            pending.extend((v, depth + 1) for v in item)
        elif isinstance(item, float) and not math.isfinite(item):
            raise ValueError("Invalid number")
    return result


def decode_player_record(encoded, uid, email=""):
    """Match the source formats; never guess passwords or use another session."""
    if not isinstance(encoded, str) or len(encoded) > MAX_BYTES:
        raise ValueError("Invalid record")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except ValueError:
        raise ValueError("Invalid record encoding") from None
    candidates = [raw, xor_bytes(raw, make_xor_key(uid))]
    # Wire-compatibility keys from the supplied source, NOT session encryption.
    for seed, algorithm in (
        ("olzhas_carparking", "md5"),
        (uid, "md5"),
        (uid, "sha1"),
        (email, "md5"),
    ):
        if not seed or len(raw) % 16:
            continue
        key = hashlib.new(algorithm, str(seed).encode()).digest()[:16]
        try:
            decryptor = Cipher(algorithms.AES(key), modes.CBC(bytes(16))).decryptor()
            padded = decryptor.update(raw) + decryptor.finalize()
            unpadder = padding.PKCS7(128).unpadder()
            candidates.append(unpadder.update(padded) + unpadder.finalize())
        except ValueError:
            pass
    for candidate in candidates:
        for _ in range(3):
            try:
                if candidate[:1] == b"{" or candidate.startswith(b"\xef\xbb\xbf"):
                    value = strict_json(candidate.decode("utf-8-sig"))
                    if isinstance(value, dict) and isinstance(value.get("Name"), str):
                        return value
                if candidate[:1] in (bytes([17]), bytes([23]), bytes([24])):
                    value = parse_player(candidate)
                    if value and isinstance(value.get("Name"), str):
                        return value
                expanded = bounded_decompress(candidate)
                if expanded is None or expanded == candidate:
                    break
                candidate = expanded
            except (ValueError, UnicodeError, RecursionError, struct.error):
                break
    raise ValueError("Unsupported or damaged player record")


def checked_payload(record, uid, original, fields):
    strict_json(json.dumps(record, ensure_ascii=True, allow_nan=False))
    payload = build_payload(record, uid, original, force_fields=fields)
    if len(payload) > MAX_BYTES:
        raise ValueError("Encoded record too large")
    return payload
