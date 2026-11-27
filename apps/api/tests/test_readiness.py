import io
import subprocess

import pytest
from docx import Document

from app import readiness
from app.processing import process_pdf


def test_word_converter_readiness_checks_executable_version(monkeypatch):
    monkeypatch.setattr(readiness.shutil, "which", lambda name: "/usr/bin/soffice" if name == "soffice" else None)
    monkeypatch.setattr(readiness.subprocess, "run", lambda *args, **kwargs: subprocess.CompletedProcess(args[0], 0))
    assert readiness.word_converter_executable() == "/usr/bin/soffice"


def test_word_converter_unavailable_state_and_clear_run_error(app, monkeypatch):
    monkeypatch.setattr(readiness.shutil, "which", lambda name: None)
    assert readiness.word_converter_executable() is None
    assert isinstance(app.extensions["word_to_pdf_available"], bool)
    document = Document()
    document.add_paragraph("Test document")
    buffer = io.BytesIO()
    document.save(buffer)
    with pytest.raises(RuntimeError, match="Word conversion service is unavailable"):
        process_pdf("word-to-pdf", [("test.docx", buffer.getvalue())], {})
