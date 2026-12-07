import json

from scripts import build_webapp


def test_build_script_stamps_all_assets_with_one_content_hash(tmp_path, monkeypatch):
    webapp = tmp_path / "webapp"
    (webapp / "css").mkdir(parents=True)
    (webapp / "js").mkdir()
    (webapp / "css" / "style.css").write_text("body{}", encoding="utf-8")
    (webapp / "css" / "account-sales.css").write_text("account{}", encoding="utf-8")
    (webapp / "css" / "listing-detail.css").write_text("listing{}", encoding="utf-8")
    (webapp / "js" / "listing-detail.js").write_text("listing-detail", encoding="utf-8")
    (webapp / "js" / "account-sales.js").write_text("account-sales", encoding="utf-8")
    (webapp / "js" / "api.js").write_text("api", encoding="utf-8")
    (webapp / "js" / "chat-media.js").write_text("chat-media", encoding="utf-8")
    (webapp / "js" / "app.js").write_text("app", encoding="utf-8")
    (webapp / "js" / "referrals.js").write_text("referrals", encoding="utf-8")
    (webapp / "js" / "deal-confirmation.js").write_text("confirmation", encoding="utf-8")
    (webapp / "js" / "seller-deal.js").write_text("seller", encoding="utf-8")
    (webapp / "js" / "owner-finance.js").write_text("finance", encoding="utf-8")
    (webapp / "js" / "admin-operations.js").write_text("admin", encoding="utf-8")
    (webapp / "js" / "analytics.js").write_text("analytics", encoding="utf-8")
    (webapp / "js" / "training-sales.js").write_text("training-sales", encoding="utf-8")
    (webapp / "js" / "help.js").write_text("help", encoding="utf-8")
    (webapp / "css" / "more.css").write_text("more{}", encoding="utf-8")
    (webapp / "js" / "more.js").write_text("more", encoding="utf-8")
    (webapp / "js" / "seller-vip-pinning.js").write_text("vip-pinning", encoding="utf-8")
    (webapp / "css" / "game-services.css").write_text("game-services{}", encoding="utf-8")
    (webapp / "js" / "game-services.js").write_text("game-services", encoding="utf-8")
    index = webapp / "index.html"
    index.write_text(
        '<meta name="autoflow-build" content="source">'
        '<link href="css/style.css?v=old">'
        '<link href="css/account-sales.css?v=old">'
        '<link href="css/listing-detail.css?v=old">'
        '<link href="css/more.css?v=old">'
        '<script src="js/more.js?v=old"></script>'
        '<script src="js/seller-vip-pinning.js?v=old"></script>'
        '<link href="css/game-services.css?v=old">'
        '<script src="js/game-services.js?v=old"></script>'
        '<script src="js/listing-detail.js?v=old"></script>'
        '<script src="js/account-sales.js?v=old"></script>'
        '<script src="js/api.js?v=old"></script>'
        '<script src="js/chat-media.js?v=old"></script>'
        '<script src="js/referrals.js?v=old"></script>'
        '<script src="js/deal-confirmation.js?v=old"></script>'
        '<script src="js/seller-deal.js?v=old"></script>'
        '<script src="js/owner-finance.js?v=old"></script>'
        '<script src="js/admin-operations.js?v=old"></script>'
        '<script src="js/analytics.js?v=old"></script>'
        '<script src="js/training-sales.js?v=old"></script>'
        '<script src="js/help.js?v=old"></script>'
        '<script src="js/app.js?v=old"></script>',
        encoding="utf-8",
    )
    assets = tuple(webapp / url for url in build_webapp.ASSET_URLS)
    monkeypatch.setattr(build_webapp, "WEBAPP", webapp)
    monkeypatch.setattr(build_webapp, "INDEX", index)
    monkeypatch.setattr(build_webapp, "ASSETS", assets)

    build_id = build_webapp.calculate_build_id()
    build_webapp.stamp_index(build_id)

    stamped = index.read_text(encoding="utf-8")
    assert stamped.count(f"v={build_id}") == len(build_webapp.ASSET_URLS)
    assert f'content="{build_id}"' in stamped
    assert json.loads((webapp / "build-info.json").read_text(encoding="utf-8")) == {"build": build_id}

    # Stamped values are normalized before hashing, so a second build of the
    # same sources keeps exactly the same identifier.
    assert build_webapp.calculate_build_id() == build_id
    confirmation = webapp / "js" / "deal-confirmation.js"
    confirmation.write_text("confirmation changed", encoding="utf-8")
    assert build_webapp.calculate_build_id() != build_id
    confirmation.write_text("confirmation", encoding="utf-8")
    (webapp / "js" / "referrals.js").write_text("referrals changed", encoding="utf-8")
    assert build_webapp.calculate_build_id() != build_id


def test_html_only_change_creates_a_new_build_id(tmp_path, monkeypatch):
    webapp = tmp_path / "webapp"
    (webapp / "css").mkdir(parents=True)
    (webapp / "js").mkdir()
    assets = (webapp / "css" / "style.css", webapp / "js" / "api.js", webapp / "js" / "app.js")
    for asset in assets:
        asset.write_text(asset.name, encoding="utf-8")
    index = webapp / "index.html"
    index.write_text(
        '<meta name="autoflow-build" content="old"><main>Первая версия</main>'
        '<link href="css/style.css?v=old"><script src="js/api.js?v=old"></script>'
        '<script src="js/app.js?v=old"></script>',
        encoding="utf-8",
    )
    monkeypatch.setattr(build_webapp, "WEBAPP", webapp)
    monkeypatch.setattr(build_webapp, "INDEX", index)
    monkeypatch.setattr(build_webapp, "ASSETS", assets)

    first = build_webapp.calculate_build_id()
    index.write_text(index.read_text(encoding="utf-8").replace("Первая версия", "Новая версия"), encoding="utf-8")
    assert build_webapp.calculate_build_id() != first
