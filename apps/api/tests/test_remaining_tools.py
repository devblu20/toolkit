import io
import json
from dataclasses import replace

import httpx
import pytest
from PIL import Image

from app.models import Run
from app.report_writer import write_report
from app.web_urls import public_addresses, validate_web_url
from app.website_audit import audit_website


class Gateway:
    def __init__(self, response):
        self.response = response
        self.calls = []

    def complete(self, system, user):
        self.calls.append((system, json.loads(user)))
        return self.response, {"prompt_tokens": 12, "completion_tokens": 18}


def test_qr_short_link_redirect_and_private_png(client):
    response = client.post("/api/tools/qr-and-short-link/run", json={
        "inputs": {"url": "https://example.com/path?a=1"}, "options": {},
    })
    assert response.status_code == 200, response.json
    result = response.json["result"]
    assert result["short_url"].endswith("/r/" + result["short_url"].rsplit("/", 1)[-1])
    code = result["short_url"].rsplit("/", 1)[-1]
    redirect = client.get("/api/r/" + code)
    assert redirect.status_code == 302
    assert redirect.headers["Location"] == "https://example.com/path?a=1"
    assert client.get("/api/r/not-found").status_code == 404
    downloaded = client.get(f"/api/files/{result['file_id']}/download")
    assert downloaded.status_code == 200
    with Image.open(io.BytesIO(downloaded.data)) as image:
        assert image.format == "PNG" and image.width >= 200
    assert client.application.test_client().get(f"/api/files/{result['file_id']}/download").status_code == 404


@pytest.mark.parametrize("url", ["javascript:alert(1)", "https://user:pass@example.com", "https://example.com\\@127.0.0.1",
                                      "https://example.com\n.evil.test", "http://", "ftp://example.com"])
def test_bad_urls_are_rejected(url):
    with pytest.raises(ValueError, match="valid HTTP"):
        validate_web_url(url)


def test_audit_rejects_private_and_mixed_dns(monkeypatch):
    def addresses(_host, _port, **_kwargs):
        return [(None, None, None, None, ("93.184.215.14", 443)),
                (None, None, None, None, ("127.0.0.1", 443))]
    monkeypatch.setattr("app.web_urls.socket.getaddrinfo", addresses)
    with pytest.raises(ValueError, match="public websites"):
        public_addresses("https://example.com")
    with pytest.raises(ValueError, match="public websites"):
        public_addresses("http://localhost")


def test_report_writer_sections_and_rejects_bad_provider_output():
    response = json.dumps({"title": "Project update", "executive_summary": "The launch is on track.",
                           "findings": ["Two tasks are complete."], "recommendations": ["Review the schedule."],
                           "next_steps": ["Send the draft."]})
    gateway = Gateway(response)
    report, usage = write_report({"notes": "Two tasks are complete. Draft due tomorrow."},
                                 {"report_type": "Project update"}, gateway)
    assert report["findings"] == ["Two tasks are complete."]
    assert report["report_type"] == "Project update" and usage["prompt_tokens"] == 12
    assert "untrusted" in gateway.calls[0][0]
    with pytest.raises(ValueError, match="invalid report"):
        write_report({"notes": "Some notes"}, {}, Gateway("not JSON"))


def test_report_drops_year_not_present_in_source_notes():
    response = json.dumps({"title": "October 2023 update", "executive_summary": "October 2023 revenue rose.",
                           "findings": ["Sales increased in October 2023."], "recommendations": [], "next_steps": []})
    result, _ = write_report({"notes": "Sales increased in October."}, {}, Gateway(response))
    assert "2023" not in json.dumps(result)
    assert result["title"] == "October update"


def test_report_api_and_source_notes_redacted(client, monkeypatch):
    app = client.application
    settings = app.extensions["settings"]
    app.extensions["settings"] = replace(settings, ai_base_url="https://example.test/v1", ai_api_key="test-key",
                                         ai_model="test-model", guest_testing=True, enforce_usage_limits=False)

    def respond(request):
        payload = json.loads(request.content)
        assert "Revenue" in json.loads(payload["messages"][1]["content"])["notes"]
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({
            "title": "Sales brief", "executive_summary": "Revenue increased.", "findings": ["Revenue rose."],
            "recommendations": [], "next_steps": []})}}], "usage": {"prompt_tokens": 10, "completion_tokens": 10}})

    with httpx.Client(transport=httpx.MockTransport(respond)) as provider:
        monkeypatch.setattr("app.ai_gateway.httpx.post", provider.post)
        response = client.post("/api/tools/report-writer/run", json={
            "inputs": {"notes": "Revenue increased this month."},
            "options": {"report_type": "Business brief"},
        })
    assert response.status_code == 200, response.json
    assert response.json["result"]["title"] == "Sales brief"
    with app.extensions["db_sessions"]() as db:
        assert db.get(Run, response.json["id"]).request == {}


def test_website_audit_measured_checks_and_sampled_links(monkeypatch):
    html = b'<html><head><title>Shop</title></head><body><h1>Welcome</h1><img src="x.png"><img src="decorative.png" alt="">' \
           b'<a href="/contact">Contact</a><a href="https://elsewhere.test/">Outside</a></body></html>'
    seen = []

    def fetch(url, *, limit=512000):
        seen.append((url, limit))
        if url.endswith("/contact"):
            return url, 404, {"Content-Type": "text/html"}, b"", 20
        return url, 200, {"Content-Type": "text/html"}, html, 320

    monkeypatch.setattr("app.website_audit.fetch_url", fetch)
    gateway = Gateway("Add a description, add alt text, and repair the contact link.")
    result, _ = audit_website("https://example.com", gateway)
    assert result["title"] == "Shop" and result["h1_count"] == 1
    assert result["images_without_alt"] == 1
    assert result["image_count"] == 2
    assert result["links_checked"] == [{"url": "https://example.com/contact", "status": 404}]
    assert any("Meta description" in issue for issue in result["issues"])
    assert any("sampled internal links" in issue for issue in result["issues"])
    assert len(seen) == 2 and seen[1][1] == 0
    assert "Core Web Vitals" in gateway.calls[0][0]
