import io
import json

import pandas as pd

from app.ai_gateway import AiGateway
from app.spreadsheet_analysis import ai_plan
from app.processing import process_ai
from app.registry import get_manifest


def test_spreadsheet_preview_and_comparison_use_complete_worksheets(client):
    workbook = io.BytesIO()
    with pd.ExcelWriter(workbook, engine="openpyxl") as writer:
        pd.DataFrame({"Revenue": [10] * 8 + [200], "Cost": [5] * 9}).to_excel(
            writer, sheet_name="First", index=False)
        pd.DataFrame({"Revenue": [100, 200], "Cost": [80, 120]}).to_excel(
            writer, sheet_name="Second", index=False)
    workbook.seek(0)
    upload = client.post("/api/files", data={"file": (workbook, "workbook.xlsx")})
    assert upload.status_code == 201
    file_id = upload.json["id"]
    url = f"/api/tools/spreadsheet-analyst/preview/{file_id}?sheet=First&comparison_sheet=Second"
    preview = client.get(url)
    assert preview.status_code == 200
    assert preview.json["sheets"] == ["First", "Second"]
    assert preview.json["row_count"] == 9 and len(preview.json["sample_rows"]) == 8
    assert client.application.test_client().get(url).status_code == 404
    response = client.post("/api/tools/spreadsheet-analyst/run", json={
        "inputs": {"file": file_id, "sheet": "First", "comparison_sheet": "Second", "question": "Compare totals for “Revenue”"},
        "options": {"analysis_mode": "Suggested"},
    })
    assert response.status_code == 200, response.json
    assert response.json["result"]["rows"] == [{"label": "First", "value": 280}, {"label": "Second", "value": 300}]


def test_spreadsheet_custom_question_sends_schema_and_executes_filtered_plan():
    class Planner:
        def complete(self, _system, user):
            request = json.loads(user)
            assert set(request) == {"question", "columns"}
            assert "private-row" not in user
            return json.dumps({"operation": "sum", "metric": "Revenue",
                               "filters": [{"column": "Region", "operator": "equals", "value": "West"}]}), {"prompt_tokens": 10}

    outcome = process_ai(
        get_manifest("spreadsheet-analyst"), {"question": "Total revenue in the West", "sheet": "CSV"},
        {"analysis_mode": "Custom"}, {"file": ("sales.csv", b"Region,Revenue,Note\nWest,20,private-row\nEast,90,other\n")}, Planner())
    assert outcome.result["rows"][0]["value"] == 20
    assert outcome.result["filterSummary"]["matchedRows"] == 1
    assert outcome.ai_usage == {"prompt_tokens": 10}


def test_spreadsheet_custom_group_and_forecast_plans_keep_question_intent():
    class Planner:
        def __init__(self, plan):
            self.plan = plan

        def complete(self, _system, _user):
            return json.dumps(self.plan), {}

    schema = [{"name": "Date", "type": "date"}, {"name": "Revenue", "type": "number"},
              {"name": "Product", "type": "category"}]
    group, _ = ai_plan(Planner({"operation": "summary", "metric": "Revenue", "group": "Product",
                                "aggregation": "sum", "limit": 1}),
                       "Show total Revenue by Product, highest first.", schema)
    assert group["operation"] == "group" and group["limit"] is None

    forecast, _ = ai_plan(Planner({"operation": "forecast", "metric": "Revenue", "group": "Date",
                                   "months": 2, "filters": [{"column": "Date", "operator": "after",
                                                            "value": "2026-04-30"}]}),
                          "Forecast Revenue for the next two months after April 2026 using Date.", schema)
    assert forecast["filters"] == []


def test_email_reply_template_and_refinement(client):
    route = "/api/tools/email-writer/run"
    response = client.post(route, json={"inputs": {
        "context": "Thank them for the update.", "original_email": "Subject: Project update\nWe sent the mockups.",
    }, "options": {"mode": "Reply", "tone": "Friendly"}})
    assert response.status_code == 200, response.json
    reply = response.json["result"]
    assert reply["subject"] == "Re: Project update"
    assert reply["demo"] is True and "Thank you for the update." in reply["body"]
    response = client.post(route, json={"inputs": {
        "context": "Refine draft", "subject": "Edited subject", "body": "Hi Sam,\n\nI reviewed the mockups.\n\nThanks,\nAlex",
    }, "options": {"refinement": "professional"}})
    assert response.status_code == 200, response.json
    assert response.json["result"]["body"].startswith("Hello Sam,")
    assert response.json["result"]["subject"] == "Edited subject"


def test_email_meeting_template_writes_a_complete_message(client):
    response = client.post("/api/tools/email-writer/run", json={"inputs": {
        "context": "Request a meeting to discuss and ask for a convenient time.", "purpose": "Meeting Request",
    }, "options": {"mode": "New", "tone": "Direct"}})
    assert response.status_code == 200, response.json
    assert response.json["result"]["body"] == (
        "Hello,\n\nI'd like to schedule a meeting.\n\nCould you let me know what time works for you?\n\nRegards,"
    )


def test_email_live_writer_reads_structured_draft(monkeypatch, app):
    gateway = AiGateway(app.extensions["settings"])
    monkeypatch.setattr(AiGateway, "enabled", property(lambda _: True))

    def complete(_system, user):
        request = json.loads(user)
        assert request["mode"] == "reply" and request["original_email"] == "Subject: Files\nFiles are ready."
        return '{"subject":"Re: Files","body":"Thanks for sending the files."}', {"completion_tokens": 8}

    monkeypatch.setattr(gateway, "complete", complete)
    result = process_ai(get_manifest("email-writer"), {
        "context": "Thank them.", "original_email": "Subject: Files\nFiles are ready.",
    }, {"mode": "Reply"}, {}, gateway)
    assert result.result["demo"] is False
    assert result.result["subject"] == "Re: Files" and result.ai_usage == {"completion_tokens": 8}


def test_project_update_preserves_facts_and_requests_missing_progress(client):
    route = "/api/tools/email-writer/run"
    options = {"mode": "New", "tone": "Professional", "length": "Long"}
    inputs = {"purpose": "Project Update", "project_name": "Toolkit"}
    missing = client.post(route, json={"inputs": inputs, "options": options})
    assert missing.status_code == 422
    assert missing.json["error"] == "Enter progress."
    inputs.update(progress="Invoice export passed QA.\nSpreadsheet preview is ready.",
                  open_items="The email writer needs a final review.",
                  next_steps="Priya will share feedback by Friday.", sender_name="Alex")
    response = client.post(route, json={"inputs": inputs, "options": options})
    assert response.status_code == 200, response.json
    draft = response.json["result"]
    assert draft["subject"] == "Toolkit | Project update"
    assert "Progress\n• Invoice export passed QA.\n• Spreadsheet preview is ready." in draft["body"]
    assert "Open items\n• The email writer needs a final review." in draft["body"]
    assert "Next steps\n• Priya will share feedback by Friday." in draft["body"]
    assert draft["body"].endswith("Best regards,\nAlex")
