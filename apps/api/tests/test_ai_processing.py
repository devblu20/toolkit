from __future__ import annotations

import io

from docx import Document

from app.processing import process_ai
from app.registry import get_manifest


class StubGateway:
    def __init__(self):
        self.prompts = []

    def complete(self, system: str, prompt: str):
        self.prompts.append((system, prompt))
        return "Result from model", {"prompt_tokens": 12, "completion_tokens": 4}


def test_document_and_spreadsheet_send_bounded_content():
    gateway = StubGateway()
    document = Document()
    document.add_paragraph("Payment is due Friday.")
    output = io.BytesIO()
    document.save(output)
    answered = process_ai(get_manifest("chat-with-document"), {"question": "When is payment due?"}, {},
                          {"file": ("agreement.docx", output.getvalue())}, gateway)
    assert answered.result["text"] == "Result from model"
    assert "[Page 1] Payment is due Friday." in gateway.prompts[-1][1]
    analysed = process_ai(get_manifest("spreadsheet-analyst"), {"question": "What changed?"}, {},
                          {"file": ("sales.csv", b"month,total\nJan,10\nFeb,15\n")}, gateway)
    assert analysed.result["row_count"] == 2
    assert "sample_rows" in gateway.prompts[-1][1]
    assert analysed.ai_usage["completion_tokens"] == 4
