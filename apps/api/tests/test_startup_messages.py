import os
import subprocess
import sys
from pathlib import Path

import pytest


def hosted_env():
    return {**os.environ, 'APP_ENV': 'staging', 'TOOLKIT_PROXY_SECRET': 'p' * 40,
            'SECRET_KEY': 's' * 40, 'DATABASE_URL': 'postgresql://user:pass@db.invalid/toolkit',
            'STORAGE_BACKEND': 'database', 'PUBLIC_WEB_URL': 'https://web.invalid',
            'TOOLKIT_GUEST_TESTING': '1', 'ALLOW_HOSTED_GUEST_TESTING': '1', 'AI_ENABLED': '0',
            'QUEUE_ENABLED': '0', 'IN_PROCESS_JOBS': '1', 'IN_PROCESS_CLEANUP': '1', 'SMTP_HOST': '', 'SMTP_FROM': ''}


@pytest.mark.parametrize('name', ['SECRET_KEY', 'TOOLKIT_PROXY_SECRET', 'DATABASE_URL', 'PUBLIC_WEB_URL'])
def test_missing_startup_value_is_one_safe_sentence(name):
    env = hosted_env()
    env[name] = ''
    result = subprocess.run([sys.executable, 'start_render.py', '--check'], env=env, capture_output=True, text=True)
    assert result.returncode == 1
    assert not result.stdout
    assert result.stderr.strip() == f'Set {name} correctly in Render > toolkit-api > Environment, then redeploy.'


def test_numeric_configuration_error_does_not_traceback():
    env = {**hosted_env(), 'DATABASE_STORAGE_MAX_MB': 'invalid'}
    result = subprocess.run([sys.executable, 'start_render.py', '--check'], env=env, capture_output=True, text=True)
    assert result.returncode == 1
    assert result.stderr.strip() == 'Set DATABASE_STORAGE_MAX_MB correctly in Render > toolkit-api > Environment, then redeploy.'


def test_hosted_database_configuration_check_without_s3():
    result = subprocess.run([sys.executable, 'start_render.py', '--check'], env=hosted_env(), capture_output=True, text=True)
    assert result.returncode == 0
    assert result.stdout.strip() == 'API startup configuration: OK'
    assert not result.stderr


def test_blob_migration_upgrade_and_downgrade(tmp_path):
    from sqlalchemy import create_engine, inspect
    url = 'sqlite:///' + (tmp_path / 'migration.sqlite3').as_posix()
    env = {**os.environ, 'DATABASE_URL': url, 'APP_ENV': 'test'}
    result = subprocess.run([sys.executable, '-m', 'alembic', 'upgrade', 'head'], env=env, capture_output=True, text=True)
    assert result.returncode == 0, 'Fresh SQLite migration failed'
    engine = create_engine(url)
    assert 'file_blobs' in inspect(engine).get_table_names()
    assert {col['name'] for col in inspect(engine).get_columns('file_blobs')} == {'storage_key', 'ciphertext', 'encrypted_size', 'expires_at'}
    engine.dispose()
    result = subprocess.run([sys.executable, '-m', 'alembic', 'downgrade', 'bc18cf8a6280'], env=env, capture_output=True, text=True)
    assert result.returncode == 0, 'Blob migration downgrade failed'
    engine = create_engine(url)
    assert 'file_blobs' not in inspect(engine).get_table_names()
    engine.dispose()
