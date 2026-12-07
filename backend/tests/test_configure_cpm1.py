import hashlib
import importlib.util
from pathlib import Path

import pytest


def module():
    path = Path(__file__).resolve().parents[1] / 'scripts/configure_cpm1.py'
    spec = importlib.util.spec_from_file_location('configure_cpm1_fixture', path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


def test_importer_extracts_only_client_configuration_without_running_source(tmp_path, monkeypatch):
    importer = module()
    marker = tmp_path / 'MUST_NOT_EXIST'
    source = tmp_path / 'source.py'
    raw = f"import os\nopen({str(marker)!r},'w').write('SHOULD_NOT_RUN')\nBOT_TOKEN='DO_NOT_IMPORT_BOT'\nFK=os.getenv('CPM_FIREBASE_API_KEY','').strip() or 'AIza{'T'*35}'\nSOURCE_ACCOUNT=('DO_NOT_IMPORT_EMAIL','DO_NOT_IMPORT_PASSWORD')\n"
    source.write_text(raw, encoding='utf-8')
    monkeypatch.setattr(importer, 'EXPECTED_SHA256', hashlib.sha256(source.read_bytes()).hexdigest())
    assert importer.extract(source) == {'CPM_FIREBASE_API_KEY': 'AIza' + 'T'*35}
    assert not marker.exists()
    destination = tmp_path / 'private.env'
    importer.main(['--source', str(source), '--output', str(destination)])
    value = destination.read_text()
    assert value.startswith('CPM_FIREBASE_API_KEY=') and 'DO_NOT_IMPORT' not in value
    assert 'ACCOUNT_SECRET' not in value
    with pytest.raises(FileExistsError):
        importer.main(['--source', str(source), '--output', str(destination)])


def test_importer_refuses_unreviewed_source_and_existing_keyring_replacement(tmp_path, monkeypatch):
    importer = module()
    source = tmp_path / 'source.py'
    source.write_text("FK='AIza" + 'T'*35 + "'\n", encoding='utf-8')
    with pytest.raises(ValueError, match='version differs'):
        importer.extract(source)
    monkeypatch.setattr(importer, 'EXPECTED_SHA256', hashlib.sha256(source.read_bytes()).hexdigest())
    monkeypatch.setenv('ACCOUNT_SECRET_KEYS', 'EXISTING_DO_NOT_REPLACE')
    with pytest.raises(ValueError, match='Existing account keyring'):
        importer.main(['--source', str(source), '--output', str(tmp_path / 'private.env'), '--new-keyring'])
