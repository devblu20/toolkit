from dataclasses import replace
from unittest.mock import Mock

from app.config import Settings
from app.storage import Storage


def test_r2_put_and_sign_omit_unsupported_aws_sse(monkeypatch):
    from app import storage as module
    client = Mock()
    factory = Mock(return_value=client)
    monkeypatch.setattr(module.boto3, 'client', factory)
    settings = replace(Settings(), storage_backend='s3', s3_endpoint='https://account.r2.cloudflarestorage.com', s3_region='auto')
    storage = Storage(settings)
    storage.put('id', b'pdf', 'application/pdf')
    assert 'ServerSideEncryption' not in client.put_object.call_args.kwargs
    storage.presigned_upload('id', 'application/pdf')
    assert 'ServerSideEncryption' not in client.generate_presigned_url.call_args.kwargs['Params']
    assert storage.upload_headers('application/pdf') == {'Content-Type': 'application/pdf'}
    assert factory.call_args.kwargs['region_name'] == 'auto'
    assert factory.call_args.kwargs['config'].signature_version == 's3v4'


def test_aws_s3_keeps_explicit_encryption(monkeypatch):
    from app import storage as module
    client = Mock()
    monkeypatch.setattr(module.boto3, 'client', Mock(return_value=client))
    storage = Storage(replace(Settings(), storage_backend='s3', s3_endpoint=None))
    storage.put('id', b'pdf', 'application/pdf')
    assert client.put_object.call_args.kwargs['ServerSideEncryption'] == 'AES256'
    assert storage.upload_headers('application/pdf')['x-amz-server-side-encryption'] == 'AES256'


def test_r2_signing_boundary_and_completion(client, monkeypatch):
    from app import storage as module
    mock = Mock()
    mock.generate_presigned_url.return_value = 'https://account.r2.cloudflarestorage.com/signed'
    mock.head_object.return_value = {'ContentLength': 10 * 1024 * 1024}
    monkeypatch.setattr(module.boto3, 'client', Mock(return_value=mock))
    ext = client.application.extensions
    ext['settings'] = replace(ext['settings'], storage_backend='s3', s3_endpoint='https://account.r2.cloudflarestorage.com', s3_region='auto')
    payload = {'name': 'boundary.pdf', 'size': 10 * 1024 * 1024, 'kind': 'application/pdf'}
    signed = client.post('/api/files/sign', json=payload)
    assert signed.status_code == 201
    assert signed.json['required_headers'] == {'Content-Type': 'application/pdf'}
    assert client.post('/api/files/' + signed.json['id'] + '/complete').json['ready'] is True
    oversized = client.post('/api/files/sign', json={**payload, 'size': payload['size'] + 1})
    assert oversized.status_code == 413
    assert oversized.json['error'] == 'File exceeds your plan limit'
