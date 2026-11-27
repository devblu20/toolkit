from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime, timedelta, timezone
import io

import pytest
from sqlalchemy import func, select
from app import create_app
from app.models import FileBlob, StoredFile
from app.storage import Storage, StorageFullError
from app.maintenance import cleanup_expired


def database_storage(app, cap=200):
    settings = replace(app.extensions['settings'], storage_backend='database', database_storage_max_mb=cap)
    sessions = app.extensions['db_sessions']
    return settings, sessions, Storage(settings, sessions)


def test_encrypted_roundtrip_overwrite_delete_and_expiry(app):
    settings, sessions, storage = database_storage(app)
    payload = b'private original PDF bytes'
    storage.put('one', payload, 'application/pdf')
    with sessions() as db:
        record = db.get(FileBlob, 'one')
        assert payload not in record.ciphertext
        assert record.encrypted_size == len(record.ciphertext)
    assert storage.get('one') == payload
    storage.put('one', b'replaced', 'application/pdf')
    assert storage.get('one') == b'replaced'
    with sessions() as db:
        db.get(FileBlob, 'one').expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    with pytest.raises(ValueError, match='expired'):
        storage.get('one')
    storage.delete('one')
    storage.delete('one')


def test_capacity_is_atomic_and_freed_by_delete(app):
    _, sessions, storage = database_storage(app, cap=1)
    def put(key):
        try:
            storage.put(key, b'a' * 600000, 'application/octet-stream')
            return key
        except StorageFullError:
            return None
    with ThreadPoolExecutor(max_workers=2) as workers:
        results = list(workers.map(put, ['one', 'two']))
    assert sum(result is not None for result in results) == 1
    with sessions() as db:
        assert db.scalar(select(func.sum(FileBlob.encrypted_size))) <= 1024 * 1024
    storage.delete(next(result for result in results if result))
    storage.put('new', b'a' * 600000, 'application/octet-stream')


def test_cleanup_removes_expired_blobs_and_orphans_but_keeps_live(app):
    settings, sessions, storage = database_storage(app)
    for key in ['expired', 'orphan', 'live']:
        storage.put(key, b'data', 'text/plain')
    with sessions() as db:
        old = datetime.now(timezone.utc) - timedelta(hours=25)
        db.add(StoredFile(id='expired', storage_key='expired', name='x', size=4, kind='text/plain', expires_at=old))
        db.get(FileBlob, 'orphan').expires_at = old
        db.commit()
    assert cleanup_expired(sessions, settings) == 1
    with sessions() as db:
        assert list(db.scalars(select(FileBlob.storage_key))) == ['live']
        assert db.get(StoredFile, 'expired') is None


def test_database_upload_boundary_download_and_full_error(app):
    settings, sessions, storage = database_storage(app, cap=15)
    isolated = create_app(settings, start_background=False)
    client = isolated.test_client()
    try:
        limit = 10 * 1024 * 1024
        response = client.post('/api/files', data={'file': (io.BytesIO(b'A' * limit), 'boundary.pdf')})
        assert response.status_code == 201
        assert response.json['size'] == limit
        download = client.get('/api/files/' + response.json['id'] + '/download')
        assert download.status_code == 200
        assert download.data == b'A' * limit
        stranger = isolated.test_client()
        assert stranger.get('/api/files/' + response.json['id'] + '/download').status_code == 404
        oversized = client.post('/api/files', data={'file': (io.BytesIO(b'A' * (limit + 1)), 'large.pdf')})
        assert oversized.status_code == 413
        assert oversized.json['error'] == 'File exceeds your plan limit'
        full = client.post('/api/files', data={'file': (io.BytesIO(b'A' * 2000000), 'full.pdf')})
        assert full.status_code == 413
        assert 'storage is full' in full.json['error']
        assert client.get('/health').json == {'status': 'ok'}
    finally:
        isolated.extensions['db_engine'].dispose()


def test_hosted_database_storage_needs_no_s3_or_smtp():
    from test_staging import hosted
    settings = replace(hosted(guest_testing=True, allow_hosted_guest_testing=True),
                       storage_backend='database', s3_bucket='', smtp_host='', smtp_from='')
    settings.validate()


def test_database_merge_reads_inputs_and_persists_result(app):
    from test_api import test_manifest_and_pdf_merge_with_private_download
    settings, sessions, _ = database_storage(app)
    isolated = create_app(settings, start_background=False)
    try:
        test_manifest_and_pdf_merge_with_private_download(isolated.test_client())
        with sessions() as db:
            assert db.scalar(select(func.count()).select_from(FileBlob)) == 3
    finally:
        isolated.extensions['db_engine'].dispose()
