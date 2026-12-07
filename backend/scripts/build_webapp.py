"""Stamp static frontend assets with a content-derived build identifier."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[2]
WEBAPP = ROOT / "webapp"
INDEX = WEBAPP / "index.html"
ASSET_URLS = ("css/style.css", "css/account-sales.css", "js/api.js", "js/chat-media.js", "js/referrals.js", "js/deal-confirmation.js", "js/seller-deal.js", "js/admin-operations.js", "js/owner-finance.js", "js/analytics.js", "js/training-sales.js", "js/help.js", "js/account-sales.js", "js/app.js")
ASSET_URLS += ("css/listing-detail.css", "js/listing-detail.js")
ASSET_URLS += ("css/more.css", "js/more.js", "js/seller-vip-pinning.js")
ASSET_URLS += ("css/game-services.css", "js/game-services.js")
ASSETS = tuple(WEBAPP / url for url in ASSET_URLS)


def normalized_index_bytes() -> bytes:
    """Hash HTML changes without feeding the previously stamped build back into the digest."""
    html = INDEX.read_text(encoding="utf-8")
    html = re.sub(r'(<meta name="autoflow-build" content=")[^"]+(" */?>)', r'\g<1>BUILD\2', html)
    for asset_url in ASSET_URLS:
        html = re.sub(rf'({re.escape(asset_url)}\?v=)[^"&]+', r'\g<1>BUILD', html)
    return html.encode("utf-8")


def calculate_build_id() -> str:
    digest = hashlib.sha256()
    digest.update(b"index.html")
    digest.update(normalized_index_bytes())
    for asset in ASSETS:
        digest.update(asset.relative_to(WEBAPP).as_posix().encode("utf-8"))
        digest.update(asset.read_bytes())
    return f"af-{digest.hexdigest()[:12]}"


def stamp_index(build_id: str) -> None:
    html = INDEX.read_text(encoding="utf-8")
    html = re.sub(r'(<meta name="autoflow-build" content=")[^"]+(" */?>)', rf"\g<1>{build_id}\2", html)
    for asset_url in ASSET_URLS:
        html = re.sub(rf'({re.escape(asset_url)}\?v=)[^"&]+', rf"\g<1>{build_id}", html)
    INDEX.write_text(html, encoding="utf-8")
    (WEBAPP / "build-info.json").write_text(json.dumps({"build": build_id}), encoding="utf-8")


if __name__ == "__main__":
    stamp_index(calculate_build_id())
