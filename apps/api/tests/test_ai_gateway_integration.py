import io
import json
from dataclasses import replace

import httpx
from docx import Document


def test_ai_tools_use_gateway_and_enforce_credits(client, monkeypatch):
    extensions = client.application.extensions
    settings = replace(extensions["settings"], ai_base_url="https://model.example.test/v1",
                       ai_api_key="test-key", ai_model="test-model")
    extensions["settings"] = settings
    prompts = []

    def respond(request):
        assert request.url.path == "/v1/chat/completions"
        assert request.headers["Authorization"] == "Bearer test-key"
        payload = json.loads(request.content)
        assert payload["model"] == "test-model"
        prompts.append(payload["messages"][1]["content"])
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "Response from the test provider"}}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 4},
        })

    with httpx.Client(transport=httpx.MockTransport(respond)) as provider:
        monkeypatch.setattr("app.ai_gateway.httpx.post", provider.post)
        token = client.post("/api/auth/request-link", json={"email": "ai-review@example.test"}).json["development_token"]
        assert client.post("/api/auth/verify", json={"token": token}).status_code == 200

        doc = Document()
        doc.add_paragraph("Payment is due Friday.")
        document = io.BytesIO()
        doc.save(document)
        file_ids = {}
        for name, content in [("terms.docx", document.getvalue()), ("sales.csv", b"month,total\nJan,10\nFeb,15\n")]:
            upload = client.post("/api/files", data={"file": (io.BytesIO(content), name)})
            assert upload.status_code == 201
            file_ids[name] = upload.json["id"]

        cases = [
            ("email-writer", {"context": "Follow up on a proposal"}, "Follow up on a proposal", 1),
            ("chat-with-document", {"file": file_ids["terms.docx"]}, "Payment is due Friday.", 5),
            ("spreadsheet-analyst", {"file": file_ids["sales.csv"], "question": "What changed?"}, "sample_rows", 4),
        ]
        for slug, inputs, expected_prompt, credits in cases:
            response = client.post(f"/api/tools/{slug}/run", json={"inputs": inputs})
            assert response.status_code == 200, response.json
            assert response.json["result"]["text"] == "Response from the test provider"
            assert expected_prompt in prompts[-1]
            run = client.get(f"/api/runs/{response.json['id']}").json
            assert run["credits_charged"] == credits

        assert client.get("/api/me").json["credits_left"] == 0
        email = {"inputs": cases[0][1]}
        assert client.post("/api/tools/email-writer/run", json=email).status_code == 429
        assert len(prompts) == 3
        extensions["settings"] = replace(settings, enforce_usage_limits=False)
        response = client.post("/api/tools/email-writer/run", json=email)
        assert response.status_code == 200
        assert client.get(f"/api/runs/{response.json['id']}").json["credits_charged"] == 0
