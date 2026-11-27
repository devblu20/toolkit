from __future__ import annotations

import io
from dataclasses import replace
from uuid import uuid4

from pypdf import PdfReader, PdfWriter


def sample_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def upload(client, name: str = "one.pdf") -> str:
    response = client.post("/api/files", data={"file": (io.BytesIO(sample_pdf()), name)},
                           content_type="multipart/form-data")
    assert response.status_code == 201, response.json
    return response.json["id"]


def test_signed_s3_upload_enforces_declared_and_actual_file_size(client, monkeypatch):
    from app import routes

    limit = 10 * 1024 * 1024
    client.application.extensions["settings"] = replace(
        client.application.extensions["settings"], storage_backend="s3", enforce_usage_limits=False,
    )
    deleted = []
    uploaded_size = limit

    class FakeStorage:
        def __init__(self, settings, sessions=None):
            self.client = self

        def presigned_upload(self, key, kind):
            return "https://private.example.test/signed-upload"

        def upload_headers(self, kind):
            return {"Content-Type": kind, "x-amz-server-side-encryption": "AES256"}

        def head_object(self, **kwargs):
            return {"ContentLength": uploaded_size}

        def delete(self, key):
            deleted.append(key)

    monkeypatch.setattr(routes, "Storage", FakeStorage)
    allowed = client.post("/api/files/sign", json={"name": "boundary.pdf", "size": limit, "kind": "application/pdf"})
    assert allowed.status_code == 201, allowed.json
    too_large = client.post("/api/files/sign", json={"name": "boundary.pdf", "size": limit + 1, "kind": "application/pdf"})
    assert too_large.status_code == 413
    assert too_large.json == {"error": "File exceeds your plan limit"}

    uploaded_size = limit + 1
    mismatch = client.post(f"/api/files/{allowed.json['id']}/complete")
    assert mismatch.status_code == 400
    assert mismatch.json == {"error": "Uploaded file size does not match"}
    assert deleted == [allowed.json["id"]]


def test_manifest_and_pdf_merge_with_private_download(client):
    assert client.get("/api/tools/merge-pdf").status_code == 200
    first, second = upload(client), upload(client, "two.pdf")
    preview = client.get(f"/api/files/{first}/pages")
    assert preview.status_code == 200
    assert preview.json["page_count"] == 1
    assert preview.json["thumbnails"][0]["image"].startswith("data:image/png;base64,")
    response = client.post("/api/tools/merge-pdf/run", json={"inputs": {"files": [first, second]}, "options": {}})
    assert response.status_code == 200, response.json
    assert response.json["status"] == "done"
    file_id = response.json["result"]["file_id"]
    downloaded = client.get(f"/api/files/{file_id}/download")
    assert downloaded.status_code == 200
    assert len(PdfReader(io.BytesIO(downloaded.data)).pages) == 2
    stranger = client.application.test_client()
    assert stranger.get(f"/api/files/{file_id}/download").status_code == 404


def test_anonymous_limit_and_failed_run_logged(client):
    for index in range(2):
        first, second = upload(client, f"{index}a.pdf"), upload(client, f"{index}b.pdf")
        assert client.post("/api/tools/merge-pdf/run", json={"inputs": {"files": [first, second]}}).status_code == 200
    first, second = upload(client, "last-a.pdf"), upload(client, "last-b.pdf")
    limited = client.post("/api/tools/merge-pdf/run", json={"inputs": {"files": [first, second]}})
    assert limited.status_code == 429


def test_review_mode_bypasses_upload_run_and_credit_quotas(client, monkeypatch):
    from app.ai_gateway import AiGateway
    from app.models import CreditLedger
    from sqlalchemy import select

    extensions = client.application.extensions
    extensions["settings"] = replace(extensions["settings"], enforce_usage_limits=False)
    assert client.get("/api/me").json["usage_limits_enabled"] is False
    for index in range(6):
        first, second = upload(client, f"{index}a.pdf"), upload(client, f"{index}b.pdf")
        assert client.post("/api/tools/merge-pdf/run", json={"inputs": {"files": [first, second]}}).status_code == 200

    token = client.post("/api/auth/request-link", json={"email": "review@example.com"}).json["development_token"]
    user_id = client.post("/api/auth/verify", json={"token": token}).json["id"]
    with extensions["db_sessions"]() as db:
        db.add(CreditLedger(id=str(uuid4()), user_id=user_id, delta=-10, reason="test"))
        db.commit()
    assert client.get("/api/me").json["credits_left"] == 0
    monkeypatch.setattr(AiGateway, "complete", lambda *_: ("Sample draft", {}))
    response = client.post("/api/tools/email-writer/run", json={"inputs": {"context": "Follow up on a proposal"}})
    assert response.status_code == 200, response.json
    assert client.get(f"/api/runs/{response.json['id']}").json["credits_charged"] == 0
    with extensions["db_sessions"]() as db:
        assert len(list(db.scalars(select(CreditLedger).where(CreditLedger.user_id == user_id)))) == 1


def test_email_link_is_one_time_and_ai_failure_refunds_credits(client):
    token = client.post("/api/auth/request-link", json={"email": "alex@example.com"}).json["development_token"]
    assert client.post("/api/auth/verify", json={"token": token}).status_code == 200
    assert client.post("/api/auth/verify", json={"token": token}).status_code == 400
    assert client.post("/api/me/favourites", json={"tool": "merge-pdf"}).status_code == 201
    assert client.get("/api/me/favourites").json == ["merge-pdf"]
    assert client.delete("/api/me/favourites", json={"tool": "merge-pdf"}).status_code == 200
    assert client.get("/api/me/favourites").json == []
    before = client.get("/api/me").json["credits_left"]
    failed = client.post("/api/tools/email-writer/run", json={"inputs": {"context": "Follow up on a proposal"}, "options": {"tone": "Friendly", "length": "Short"}})
    assert failed.status_code == 422
    assert failed.json["status"] == "failed"
    assert client.get("/api/me").json["credits_left"] == before
    history = client.get("/api/me/history").json
    assert history[0]["status"] == "failed"
