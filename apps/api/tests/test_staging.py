from dataclasses import replace
from unittest.mock import Mock
import json
import os
import subprocess
import sys

import pytest

from app.config import Settings
from app.ai_gateway import AiGateway


def hosted(**changes):
    return replace(Settings(), environment="staging", secret_key="x" * 40,
                   database_url="postgresql+psycopg://test.invalid/test", storage_backend="s3",
                   s3_bucket="test-bucket", public_web_url="https://staging.invalid",
                   smtp_host="smtp.invalid", smtp_from="test@example.invalid", ai_enabled=False, proxy_secret="s" * 40,
                   **changes)


def test_hosted_guest_requires_explicit_override_and_limits_stay_on():
    settings = hosted(guest_testing=True)
    with pytest.raises(ValueError, match="ALLOW_HOSTED_GUEST_TESTING"):
        settings.validate()
    settings = replace(settings, allow_hosted_guest_testing=True)
    settings.validate()
    assert settings.guest_testing_enabled
    assert settings.usage_limits_enabled


def test_explicit_hosted_guest_mode_does_not_require_smtp():
    settings = replace(hosted(guest_testing=True, allow_hosted_guest_testing=True), smtp_host='', smtp_from='')
    settings.validate()
    assert settings.usage_limits_enabled
    assert settings.guest_testing_enabled


@pytest.mark.parametrize("field,value,name", [
    ("secret_key", "", "SECRET_KEY"), ("database_url", "", "DATABASE_URL"),
    ("storage_backend", "local", "STORAGE_BACKEND"), ("s3_bucket", "", "S3_BUCKET"),
    ("smtp_host", "", "SMTP_HOST"), ("smtp_from", "", "SMTP_FROM"),
    ("public_web_url", "", "PUBLIC_WEB_URL"),
])
def test_hosted_errors_name_the_setting(field, value, name):
    with pytest.raises(ValueError, match=name):
        replace(hosted(), **{field: value}).validate()


def test_website_audit_defaults_off_hosted_and_blocks_run(client):
    assert not hosted(website_audit=None).website_audit_enabled
    ext = client.application.extensions
    ext["settings"] = replace(ext["settings"], website_audit=False)
    response = client.post("/api/tools/website-audit/run", json={"inputs": {"url": "https://example.com"}})
    assert response.status_code == 503
    assert response.json == {"error": "Website Audit is unavailable in this environment"}


def test_ai_kill_switch_and_required_cost_settings():
    assert not AiGateway(hosted()).enabled
    with pytest.raises(ValueError, match="AI_BASE_URL"):
        replace(hosted(), ai_enabled=True, ai_base_url="").validate()
    with pytest.raises(ValueError, match="AI_INPUT_USD_PER_MILLION"):
        replace(hosted(), ai_enabled=True, ai_base_url="https://example.invalid", ai_api_key="test", ai_model="test",
                ai_input_usd_per_million=0).validate()


def test_health_checks_database_and_storage_without_details(client, monkeypatch):
    assert client.get("/health").json == {"status": "ok"}
    from app import health
    monkeypatch.setattr(health.Storage, "get", Mock(side_effect=RuntimeError("do-not-expose")))
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json == {"status": "error"}
    assert b"do-not-expose" not in response.data


def test_health_database_failure(client):
    client.application.extensions["db_engine"] = Mock(connect=Mock(side_effect=RuntimeError("secret")))
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json == {"status": "error"}


def test_hosted_storage_and_queue_require_explicit_configuration():
    env = {key: value for key, value in os.environ.items() if key not in {"S3_BUCKET", "REDIS_URL"}}
    env.update(APP_ENV="staging", S3_ENDPOINT="")
    result = subprocess.run([sys.executable, "-c", "from app.config import Settings; import json; s=Settings(); print(json.dumps([s.s3_bucket, s.redis_url, s.s3_endpoint]))"],
                            env=env, capture_output=True, text=True, check=True)
    assert json.loads(result.stdout) == ["", "", None]
    with pytest.raises(ValueError, match="REDIS_URL"):
        hosted(queue_enabled=True, redis_url="").validate()
