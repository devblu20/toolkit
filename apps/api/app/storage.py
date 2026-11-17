from __future__ import annotations

import base64
import hashlib
import io
from pathlib import Path

import boto3
from cryptography.fernet import Fernet

from .config import Settings


class Storage:
    def __init__(self, settings: Settings):
        self.settings = settings
        if settings.storage_backend == "local":
            # Development files are encrypted too; production uses S3 SSE.
            key = settings.storage_key or base64.urlsafe_b64encode(hashlib.sha256(settings.secret_key.encode()).digest()).decode()
            self.cipher = Fernet(key)
            settings.storage_dir.mkdir(parents=True, exist_ok=True)
            self.client = None
        elif settings.storage_backend == "s3":
            self.client = boto3.client("s3", endpoint_url=settings.s3_endpoint, region_name=settings.s3_region)
            self.cipher = None
        else:
            raise ValueError("Unsupported storage backend")

    def put(self, key: str, data: bytes, kind: str) -> None:
        if self.client:
            self.client.put_object(Bucket=self.settings.s3_bucket, Key=key, Body=data,
                                   ContentType=kind, ServerSideEncryption="AES256")
        else:
            path = self._path(key)
            path.write_bytes(self.cipher.encrypt(data))

    def get(self, key: str) -> bytes:
        if self.client:
            return self.client.get_object(Bucket=self.settings.s3_bucket, Key=key)["Body"].read()
        return self.cipher.decrypt(self._path(key).read_bytes())

    def delete(self, key: str) -> None:
        if self.client:
            self.client.delete_object(Bucket=self.settings.s3_bucket, Key=key)
        else:
            self._path(key).unlink(missing_ok=True)

    def presigned_download(self, key: str, name: str) -> str | None:
        if not self.client:
            return None
        return self.client.generate_presigned_url("get_object", Params={"Bucket": self.settings.s3_bucket,
            "Key": key, "ResponseContentDisposition": f'attachment; filename="{name}"'}, ExpiresIn=300)

    def presigned_upload(self, key: str, kind: str) -> str | None:
        if not self.client:
            return None
        return self.client.generate_presigned_url("put_object", Params={"Bucket": self.settings.s3_bucket,
            "Key": key, "ContentType": kind, "ServerSideEncryption": "AES256"}, ExpiresIn=300)

    def _path(self, key: str) -> Path:
        if "/" in key or "\\" in key or key.startswith("."):
            raise ValueError("Invalid storage key")
        return self.settings.storage_dir / key
