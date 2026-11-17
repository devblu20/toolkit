import json
from dataclasses import replace

import httpx
import pytest

from app.meeting_notes import summarize_meeting
from app.models import Run


class Gateway:
    def __init__(self, response):
        self.response = response
        self.calls = []

    def complete(self, system, user):
        self.calls.append((system, json.loads(user)))
        return self.response, {"prompt_tokens": 20, "completion_tokens": 30}


def test_meeting_notes_structured_result_and_unknown_owner():
    gateway = Gateway(json.dumps({
        "summary": "The team approved the launch plan.",
        "decisions": ["Launch on Friday."],
        "action_items": [{"task": "Send the draft", "owner": "Asha", "due_date": "Thursday"},
                         {"task": "Review pricing", "owner": None, "due_date": None}],
        "open_questions": ["Who will handle support?"],
    }))
    result, usage = summarize_meeting({"transcript": "Asha: I will send the draft on Thursday. We launch Friday."}, gateway)
    assert result["action_items"][1] == {"task": "Review pricing", "owner": None, "due_date": None}
    assert result["decisions"] == ["Launch on Friday."]
    assert usage["completion_tokens"] == 30
    assert gateway.calls[0][1]["transcript"].startswith("Asha:")
    assert "untrusted" in gateway.calls[0][0]


def test_unstated_owner_and_invented_date_are_removed():
    gateway = Gateway(json.dumps({"summary": "A proposal is due.", "decisions": [], "open_questions": [],
                          "action_items": [{"task": "Send proposal", "owner": "Ben", "due_date": "2023-11-20"}]}))
    result, _ = summarize_meeting({"transcript": "Asha: Send the proposal on Friday, 20 November."}, gateway)
    assert result["action_items"][0] == {"task": "Send proposal", "owner": None, "due_date": None}


@pytest.mark.parametrize("response", ["not JSON", "{}", '{"summary":"x","decisions":[],"action_items":[]}',
                                       '{"summary":"x","decisions":[],"action_items":[{"task":5}],"open_questions":[]}'])
def test_incomplete_provider_response_fails_clearly(response):
    with pytest.raises(ValueError, match="invalid meeting notes|incomplete meeting notes"):
        summarize_meeting({"transcript": "We agreed to meet tomorrow."}, Gateway(response))


def test_meeting_transcript_validation():
    for transcript in (" ", "x" * 20001):
        with pytest.raises(ValueError, match="transcript"):
            summarize_meeting({"transcript": transcript}, Gateway("{}"))


def test_meeting_notes_api_and_transcript_removed_from_run(client, monkeypatch):
    app = client.application
    settings = app.extensions["settings"]
    app.extensions["settings"] = replace(settings, ai_base_url="https://example.test/v1",
                                         ai_api_key="test-key", ai_model="test-model",
                                         guest_testing=True, enforce_usage_limits=False)

    def respond(request):
        payload = json.loads(request.content)
        transcript = json.loads(payload["messages"][1]["content"])["transcript"]
        assert "Friday" in transcript
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({
            "summary": "The team chose Friday for launch.", "decisions": ["Launch Friday."],
            "action_items": [{"task": "Send draft", "owner": "Asha", "due_date": None}],
            "open_questions": [],
        })}}], "usage": {"prompt_tokens": 20, "completion_tokens": 30}})

    with httpx.Client(transport=httpx.MockTransport(respond)) as provider:
        monkeypatch.setattr("app.ai_gateway.httpx.post", provider.post)
        response = client.post("/api/tools/meeting-notes/run", json={
            "inputs": {"transcript": "Asha: I will send the draft. We agreed to launch Friday."},
            "options": {},
        }, headers={"Origin": "http://127.0.0.1:3000"})
    assert response.status_code == 200, response.json
    assert response.json["result"]["action_items"][0]["owner"] == "Asha"
    with app.extensions["db_sessions"]() as db:
        run = db.get(Run, response.json["id"])
        assert run.request == {}
        assert run.ai_tokens == 50


def test_blank_transcript_is_rejected_before_creating_run(client):
    response = client.post("/api/tools/meeting-notes/run", json={
        "inputs": {"transcript": "  \n  "}, "options": {},
    })
    assert response.status_code == 400
    assert response.json["error"] == "Paste a transcript is required"
    with client.application.extensions["db_sessions"]() as db:
        assert db.query(Run).count() == 0
