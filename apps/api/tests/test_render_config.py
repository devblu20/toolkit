from dataclasses import replace
import pytest
from app.config import Settings


@pytest.mark.parametrize('prefix', ['postgres://', 'postgresql://', 'postgresql+psycopg://'])
def test_render_postgres_url_uses_installed_driver(prefix):
    settings = replace(Settings(), database_url=prefix + 'user:pass@db.internal/toolkit?sslmode=require')
    assert settings.database_url == 'postgresql+psycopg://user:pass@db.internal/toolkit?sslmode=require'
