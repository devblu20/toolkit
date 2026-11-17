from __future__ import annotations

from dataclasses import replace

import pytest

from app import create_app
from app.config import Settings
from app.models import Base


@pytest.fixture
def app(tmp_path):
    settings = replace(Settings(), database_url=f"sqlite:///{(tmp_path / 'test.sqlite3').as_posix()}",
                       storage_dir=tmp_path / "storage", secret_key="test-secret-key-for-backend-tests-123", environment="test",
                       enforce_usage_limits=True, queue_enabled=False, ai_api_key="", ai_base_url="", ai_model="")
    app = create_app(settings)
    app.config["TESTING"] = True
    Base.metadata.create_all(app.extensions["db_engine"])
    yield app
    app.extensions["db_engine"].dispose()


@pytest.fixture
def client(app):
    return app.test_client()
