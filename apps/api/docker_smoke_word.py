"""Fail the API image build if LibreOffice cannot convert a real DOCX."""

from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from docx import Document
from pypdf import PdfReader

from app.readiness import word_converter_executable


with TemporaryDirectory() as folder:
    source = Path(folder) / "smoke.docx"
    document = Document()
    document.add_paragraph("Toolkit LibreOffice smoke test")
    document.save(source)
    executable = word_converter_executable()
    if executable is None:
        raise RuntimeError("LibreOffice is missing from the API image")
    run([executable, "-env:UserInstallation=file:///tmp/lo-toolkit-smoke",
         "--headless", "--convert-to", "pdf", "--outdir", folder, str(source)],
        check=True, timeout=90, capture_output=True)
    output = Path(folder) / "smoke.pdf"
    if not output.exists() or "Toolkit LibreOffice smoke test" not in PdfReader(output).pages[0].extract_text():
        raise RuntimeError("LibreOffice produced an invalid Word-to-PDF result")
    print("LibreOffice DOCX-to-PDF smoke passed")
