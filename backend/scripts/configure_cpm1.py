"""Extract only CPM1 client configuration, NEVER import or run the supplied bot.

Writes a private environment-import file OUTSIDE the Git repository/Docker context.
Does not upload settings, deploy, contact providers or change an existing keyring.
"""

import argparse
import ast
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import secrets

EXPECTED_SHA256 = "8830c3f5e52051d5ecd5127253b7f58ac71a6d940a9be96d6ae9f16b012bdac1"


def extract(source):
    raw = Path(source).read_bytes()
    if hashlib.sha256(raw).hexdigest() != EXPECTED_SHA256:
        raise ValueError(
            "Source version differs from the reviewed cpm1_bot.py; review before importing configuration."
        )
    tree = ast.parse(raw.decode("utf-8-sig"))
    candidates = []
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == "FK"
            for target in node.targets
        ):
            candidates = [
                child.value
                for child in ast.walk(node.value)
                if isinstance(child, ast.Constant)
                and isinstance(child.value, str)
                and re.fullmatch(r"AIza[A-Za-z0-9_-]{20,100}", child.value)
            ]
    if len(candidates) != 1:
        raise ValueError(
            "A single reviewed Firebase client key was not found. No bot secrets were imported."
        )
    return {"CPM_FIREBASE_API_KEY": candidates[0]}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument(
        "--new-keyring",
        action="store_true",
        help="ONLY for a project with no existing ACCOUNT_SECRET_KEYS. Never rotate existing account keys with this flag.",
    )
    args = parser.parse_args(argv)
    values = extract(args.source)
    if args.new_keyring:
        if os.environ.get("ACCOUNT_SECRET_KEYS") or os.environ.get(
            "ACCOUNT_SECRET_ACTIVE_KEY"
        ):
            raise ValueError(
                "Existing account keyring detected. Omit --new-keyring; never overwrite active keys."
            )
        values.update(
            ACCOUNT_SECRET_KEYS=json.dumps(
                {"cpm1-v1": base64.b64encode(secrets.token_bytes(32)).decode()}
            ),
            ACCOUNT_SECRET_ACTIVE_KEY="cpm1-v1",
        )
    target = Path(args.output).resolve()
    repository = Path(__file__).resolve().parents[2]
    if target.is_relative_to(repository):
        raise ValueError(
            "Private configuration must be outside the Git repository and Docker context."
        )
    target.parent.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
        stream.write("".join(f"{key}={value}\n" for key, value in values.items()))
    print("Private configuration created; imported keys: " + ", ".join(values))
    print(
        "Keep this file private. Import into the APPLICATION service manually; do not replace an existing ACCOUNT_SECRET_KEYS keyring. No deploy performed."
    )


if __name__ == "__main__":
    try:
        main()
    except (ValueError, FileExistsError, OSError, SyntaxError) as error:
        # Errors contain only known messages/paths, never the source or key value.
        raise SystemExit(f"Configuration not imported: {error}") from None
