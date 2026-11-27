from dataclasses import replace
from datetime import datetime, timedelta, timezone
from threading import Event
from unittest.mock import Mock

import pytest

from app.config import Settings


def test_background_jobs_are_bounded_and_do_not_block_requests():
    from app.background import BackgroundServices
    began, release, done = Event(), Event(), Event()
    service = BackgroundServices(Mock(), capacity=1)
    def job():
        began.set()
        release.wait(5)
        done.set()
    try:
        assert service.submit(job)
        assert began.wait(2)
        assert not service.submit(lambda: None)
        release.set()
        assert done.wait(2)
    finally:
        release.set()
        service.stop()


def test_cleanup_timer_runs_immediately_repeats_and_stops():
    from app.background import BackgroundServices
    repeated = Event()
    calls = []
    def cleanup():
        calls.append(1)
        if len(calls) >= 2:
            repeated.set()
    service = BackgroundServices(Mock(), cleanup=cleanup, interval=0.01)
    service.start_cleanup()
    try:
        assert repeated.wait(2)
    finally:
        service.stop()
    assert not service.timer.is_alive()


def test_cleanup_deletes_only_expired_files(app):
    from app.maintenance import cleanup_expired
    from app.models import StoredFile
    from app.storage import Storage
    settings, sessions = app.extensions['settings'], app.extensions['db_sessions']
    storage = Storage(settings)
    with sessions() as db:
        for key, hours in [('expired', -1), ('retained', 1)]:
            storage.put(key, b'test', 'text/plain')
            db.add(StoredFile(id=key, storage_key=key, name=key, kind='text/plain', size=4,
                             expires_at=datetime.now(timezone.utc) + timedelta(hours=hours)))
        db.commit()
    assert cleanup_expired(sessions, settings) == 1
    assert storage.get('retained') == b'test'
    assert not (settings.storage_dir / 'expired').exists()


def test_inprocess_and_redis_cannot_both_be_enabled():
    with pytest.raises(ValueError, match='IN_PROCESS_JOBS'):
        replace(Settings(), in_process_jobs=True, queue_enabled=True).validate()


def test_cleanup_trigger_requires_its_own_token(app):
    from app import create_app
    settings = replace(app.extensions['settings'], cleanup_trigger_token='t' * 40)
    isolated = create_app(settings, start_background=False)
    client = isolated.test_client()
    try:
        assert client.post('/internal/cleanup').status_code == 401
        assert client.post('/internal/cleanup', headers={'X-Toolkit-Cleanup-Token': 'wrong'}).status_code == 401
        response = client.post('/internal/cleanup', headers={'X-Toolkit-Cleanup-Token': settings.cleanup_trigger_token})
        assert response.status_code == 200
        assert response.json == {'deleted': 0}
    finally:
        isolated.extensions['db_engine'].dispose()


def test_run_endpoint_returns_queued_then_downloadable_pdf(client, monkeypatch):
    from app import routes
    from app.background import BackgroundServices
    from test_api import upload
    app = client.application
    app.extensions['settings'] = replace(app.extensions['settings'], in_process_jobs=True)
    background = BackgroundServices(app.logger)
    app.extensions['background_services'] = background
    done = Event()
    original = routes.execute_run
    def execute(*args):
        try:
            original(*args)
        finally:
            done.set()
    monkeypatch.setattr(routes, 'execute_run', execute)
    try:
        ids = [upload(client), upload(client, 'two.pdf')]
        response = client.post('/api/tools/merge-pdf/run', json={'inputs': {'files': ids}})
        assert response.status_code == 202
        assert response.json['status'] == 'queued'
        assert done.wait(5)
        result = client.get('/api/runs/' + response.json['id'])
        assert result.json['status'] == 'done'
        assert client.get('/api/files/' + result.json['result']['file_id'] + '/download').status_code == 200
        monkeypatch.setattr(background, 'submit', lambda *args: False)
        busy = client.post('/api/tools/merge-pdf/run', json={'inputs': {'files': ids}})
        assert busy.status_code == 503
        assert busy.json['error'] == 'Server is busy. Try again shortly.'
    finally:
        background.stop()
