from dataclasses import replace
from app import create_app


def test_api_requires_proxy_secret_except_health(app):
    settings = replace(app.extensions['settings'], proxy_secret='s' * 40, cleanup_trigger_token='c' * 40)
    isolated = create_app(settings, start_background=False)
    client = isolated.test_client()
    try:
        for method, path in [('GET', '/api/tools'), ('POST', '/api/files'), ('GET', '/unknown'), ('POST', '/internal/cleanup')]:
            assert client.open(path, method=method).status_code == 401
            assert client.open(path, method=method, headers={'X-Toolkit-Proxy-Secret': 'wrong'}).status_code == 401
        assert client.get('/health').status_code == 200
        headers = {'X-Toolkit-Proxy-Secret': settings.proxy_secret}
        assert client.get('/api/tools', headers=headers).status_code == 200
        assert client.post('/internal/cleanup', headers=headers).status_code == 401
        headers['X-Toolkit-Cleanup-Token'] = settings.cleanup_trigger_token
        assert client.post('/internal/cleanup', headers=headers).json == {'deleted': 0}
    finally:
        isolated.extensions['db_engine'].dispose()


def test_hosted_startup_requires_proxy_secret():
    import pytest
    from test_staging import hosted
    with pytest.raises(ValueError, match='TOOLKIT_PROXY_SECRET'):
        replace(hosted(), proxy_secret='').validate()
