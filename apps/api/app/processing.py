from __future__ import annotations

import io
import json
import re
import shutil
import subprocess
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path
from threading import Lock

from docx import Document
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, NameObject

from .ai_gateway import AiGateway
from .registry import Manifest

_WORD_CONVERSION_LOCK = Lock()
_IMAGE_COMPRESSION = {"Balanced": (1800, 82), "Smallest file": (1000, 58)}


@dataclass
class Output:
    name: str
    kind: str
    data: bytes


@dataclass
class Processed:
    result: dict
    output: Output | None = None
    ai_usage: dict | None = None


def _pdf(data: bytes) -> PdfReader:
    if not data.startswith(b"%PDF-"):
        raise ValueError("This file is not a valid PDF")
    reader = PdfReader(io.BytesIO(data), strict=False)
    if reader.is_encrypted:
        raise ValueError("Password-protected PDFs are not supported")
    if not reader.pages:
        raise ValueError("The PDF has no pages")
    return reader


def _write_pdf(pages) -> bytes:
    writer = PdfWriter()
    for page in pages:
        writer.add_page(page)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def _page_order(value: object, count: int) -> list[int]:
    if value is None:
        return list(range(count))
    if not isinstance(value, list) or len(value) != count or sorted(value) != list(range(1, count + 1)):
        raise ValueError("Page order must contain every page number once")
    return [number - 1 for number in value]


def _compress_pdf(reader: PdfReader, source: bytes, level: str) -> bytes:
    writer = PdfWriter(clone_from=reader)
    preset = _IMAGE_COMPRESSION.get(level)
    seen_images = set()
    for page in writer.pages:
        page.compress_content_streams()
        if not preset:
            continue
        max_edge, quality = preset
        for key in page.images.keys():
            try:
                image = page.images[key]
                ref = image.indirect_reference
                if ref is None or ref.idnum in seen_images or image.image is None:
                    continue
                seen_images.add(ref.idnum)
                original = ref.get_object()
                pixels = image.image
                if (pixels.mode not in {"RGB", "L"} or any(
                        key in original for key in ("/SMask", "/Mask", "/ImageMask", "/Decode", "/Alternates"))):
                    continue
                color_space = original["/ColorSpace"] if "/ColorSpace" in original else None
                components = len(pixels.getbands())
                if isinstance(color_space, ArrayObject) and len(color_space) == 2 and color_space[0] == "/ICCBased":
                    compatible_color = color_space[1].get_object().get("/N") == components
                else:
                    compatible_color = color_space == ("/DeviceRGB" if components == 3 else "/DeviceGray")
                if not compatible_color:
                    continue
                resized = pixels.copy()
                resized.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
                encoded = io.BytesIO()
                resized.save(encoded, "JPEG", quality=quality)
                if encoded.tell() < len(original._data):
                    image.replace(resized, quality=quality)
                    replacement = ref.get_object()
                    for attribute in ("/ColorSpace", "/Interpolate", "/Intent"):
                        if attribute in original:
                            replacement[NameObject(attribute)] = original.raw_get(attribute)
            except (OSError, ValueError, NotImplementedError, Image.DecompressionBombError):
                # Leave images using unsupported encodings intact.
                continue
    writer.compress_identical_objects()
    output = io.BytesIO()
    writer.write(output)
    return min((source, output.getvalue()), key=len)


def _convert_pdf_to_word(reader: PdfReader, source: bytes) -> bytes:
    from pdf2docx import Converter

    if not any((page.extract_text() or "").strip() for page in reader.pages):
        raise ValueError("This PDF has no selectable text. Use a PDF with a text layer to create an editable Word file.")
    output = io.BytesIO()
    # The converter uses PyMuPDF, which requires serial access within a process.
    with _WORD_CONVERSION_LOCK:
        converter = Converter(stream=source)
        try:
            converter.convert(output, ignore_page_error=False)
        finally:
            converter.close()
    return output.getvalue()


def process_pdf(slug: str, files: list[tuple[str, bytes]], options: dict) -> Processed:
    if not files:
        raise ValueError("Choose a file")
    if slug == "word-to-pdf":
        if not files[0][0].lower().endswith((".doc", ".docx")):
            raise ValueError("Choose a Word document")
        from .readiness import word_converter_executable
        executable = word_converter_executable()
        if not executable:
            raise RuntimeError("Word conversion service is unavailable")
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / ("source.docx" if files[0][0].lower().endswith(".docx") else "source.doc")
            source.write_bytes(files[0][1])
            subprocess.run([executable, "-env:UserInstallation=file:///tmp/lo-toolkit", "--headless", "--convert-to", "pdf", "--outdir", folder, str(source)],
                           check=True, timeout=90, capture_output=True)
            data = (Path(folder) / "source.pdf").read_bytes()
        return Processed({"message": "Word document converted"}, Output("converted.pdf", "application/pdf", data))

    if slug == "merge-pdf":
        if len(files) < 2:
            raise ValueError("Choose at least two PDFs")
        writer = PdfWriter()
        for _, data in files:
            for page in _pdf(data).pages:
                writer.add_page(page)
        output = io.BytesIO()
        writer.write(output)
        return Processed({"source_count": len(files), "page_count": len(writer.pages)}, Output("merged.pdf", "application/pdf", output.getvalue()))

    reader = _pdf(files[0][1])
    if slug == "split-pdf":
        ranges = options.get("ranges")
        if ranges:
            if not isinstance(ranges, list) or not all(isinstance(n, int) and 1 <= n <= len(reader.pages) for n in ranges):
                raise ValueError("Choose valid page numbers")
            pages = sorted(set(ranges))
        else:
            pages = list(range(1, len(reader.pages) + 1))
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
            for number in pages:
                archive.writestr(f"page-{number}.pdf", _write_pdf([reader.pages[number - 1]]))
        return Processed({"page_count": len(pages)}, Output("split-pages.zip", "application/zip", output.getvalue()))
    if slug == "reorder-pdf":
        order = _page_order(options.get("order"), len(reader.pages))
        data = _write_pdf([reader.pages[index] for index in order])
        return Processed({"page_count": len(order)}, Output("reordered.pdf", "application/pdf", data))
    if slug == "compress-pdf":
        source = files[0][1]
        compressed = _compress_pdf(reader, source, options.get("level", "Balanced"))
        return Processed({"before_bytes": len(source), "after_bytes": len(compressed)},
                         Output("compressed.pdf", "application/pdf", compressed))
    if slug == "pdf-to-word":
        converted = _convert_pdf_to_word(reader, files[0][1])
        return Processed({"page_count": len(reader.pages)},
                         Output("converted.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", converted))
    if slug == "pdf-to-images":
        executable = shutil.which("pdftoppm")
        if not executable:
            raise RuntimeError("PDF image conversion service is unavailable")
        image_format = "jpeg" if options.get("format") == "JPG" else "png"
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "source.pdf"
            source.write_bytes(files[0][1])
            subprocess.run([executable, f"-{image_format}", str(source), str(Path(folder) / "page")],
                           check=True, timeout=90, capture_output=True)
            output = io.BytesIO()
            with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
                for image in sorted(Path(folder).glob(f"page-*.{'jpg' if image_format == 'jpeg' else 'png'}")):
                    archive.write(image, image.name)
        return Processed({"page_count": len(reader.pages)}, Output("pdf-images.zip", "application/zip", output.getvalue()))
    raise ValueError("Unsupported PDF job")


def _document_pages(name: str, data: bytes) -> list[str]:
    if name.lower().endswith(".pdf"):
        return [page.extract_text() or "" for page in _pdf(data).pages]
    if name.lower().endswith(".docx"):
        doc = Document(io.BytesIO(data))
        return ["\n".join(paragraph.text for paragraph in doc.paragraphs)]
    raise ValueError("Choose a PDF or DOCX document")


def process_ai(manifest: Manifest, inputs: dict, options: dict, files: dict[str, tuple[str, bytes]], gateway: AiGateway) -> Processed:
    if manifest.slug == "report-writer":
        from .report_writer import write_report

        result, usage = write_report(inputs, options, gateway)
        return Processed(result, ai_usage=usage)
    if manifest.slug == "website-audit":
        from .website_audit import audit_website

        result, usage = audit_website(inputs["url"], gateway)
        return Processed(result, ai_usage=usage)
    if manifest.slug == "meeting-notes":
        from .meeting_notes import summarize_meeting

        result, usage = summarize_meeting(inputs, gateway)
        return Processed(result, ai_usage=usage)
    if manifest.slug == "rewrite-proofread-translate":
        from .text_tools import transform_text

        result, usage = transform_text(inputs, options, gateway)
        return Processed(result, ai_usage=usage)
    if manifest.slug == "email-writer":
        if "mode" in options or "refinement" in options:
            from .email_writer import write_email

            draft, usage = write_email(inputs, options, gateway)
            return Processed({**draft, "text": draft["body"], "demo": not gateway.enabled}, ai_usage=usage)
        context = str(inputs.get("context", ""))[:8000]
        if not context.strip():
            raise ValueError("Enter an email request")
        tone = str(options.get("tone", "friendly"))
        length = str(options.get("length", "medium"))
        text, usage = gateway.complete("Write one business email. Return only the editable draft. Do not invent facts or commitments.",
                                       f"Context: {context}\nTone: {tone}\nLength: {length}")
        return Processed({"text": text}, ai_usage=usage)
    if manifest.slug == "chat-with-document":
        name, data = files["file"]
        pages = _document_pages(name, data)
        if not any(page.strip() for page in pages):
            raise ValueError("This document has no selectable text. OCR is not supported in version 1")
        excerpt = "\n".join(f"[Page {number}] {text[:4000]}" for number, text in enumerate(pages, 1))[:30000]
        question = str(inputs.get("question") or "Summarise the key points")[:2000]
        text, usage = gateway.complete("Answer only from the supplied document. Cite page numbers as [p. N]. Say when the answer is not in the document.",
                                       f"Document:\n{excerpt}\n\nQuestion: {question}")
        return Processed({"text": text, "page_count": len(pages)}, ai_usage=usage)
    if manifest.slug == "spreadsheet-analyst":
        if "analysis_mode" in options or "sheet" in inputs:
            from .spreadsheets import load_workbook, run_analysis

            outcome, usage = run_analysis(load_workbook(*files["file"]), inputs, options, gateway)
            return Processed(outcome, ai_usage=usage)
        import pandas as pd
        name, data = files["file"]
        table = pd.read_csv(io.BytesIO(data)) if name.lower().endswith(".csv") else pd.read_excel(io.BytesIO(data))
        if table.empty:
            raise ValueError("The spreadsheet is empty")
        if len(table) > 100_000 or len(table.columns) > 100:
            raise ValueError("This spreadsheet is too large for the current analysis limit")
        sample = table.head(8).fillna("").astype(str).to_dict(orient="records")
        schema = [{"name": str(column), "dtype": str(table[column].dtype)} for column in table.columns]
        question = str(inputs.get("question", ""))[:2000]
        text, usage = gateway.complete("Answer from the supplied spreadsheet schema and sample only. Never claim to have inspected rows not supplied. Do not write or execute code.",
                                       json.dumps({"columns": schema, "sample_rows": sample, "row_count": len(table), "question": question}))
        return Processed({"text": text, "columns": schema, "sample_rows": sample, "row_count": len(table)}, ai_usage=usage)
    raise ValueError("AI handler is not available for this tool")


def process(manifest: Manifest, inputs: dict, options: dict, files: dict[str, tuple[str, bytes]], gateway: AiGateway) -> Processed:
    if manifest.slug == "qr-and-short-link":
        from .qr_links import make_qr

        short_url = inputs["short_url"]
        return Processed({"short_url": short_url, "destination": inputs["url"]},
                         Output("toolkit-qr.png", "image/png", make_qr(short_url)))
    if manifest.slug == "image-toolkit":
        from .image_tools import process_image

        metadata, (name, mime, data) = process_image(*files["file"], options)
        return Processed(metadata, Output(name, mime, data))
    if manifest.slug == "data-extractor":
        from .invoice_extract import extract_invoice

        return Processed(extract_invoice(files["file"][1]))
    if manifest.slug == "invoice-maker":
        from .invoice import parse_invoice, render_invoice

        invoice = parse_invoice(inputs["details"])
        number = inputs["document_number"]
        filename, data = render_invoice(invoice, number)
        return Processed({"kind": invoice.kind, "number": number}, Output(filename, "application/pdf", data))
    if manifest.slug in {"merge-pdf", "split-pdf", "compress-pdf", "reorder-pdf", "pdf-to-word", "word-to-pdf", "pdf-to-images"}:
        group = files.get("files") or files.get("file")
        items = group if isinstance(group, list) else [group] if group else []
        return process_pdf(manifest.slug, items, options)
    if manifest.slug in {"email-writer", "chat-with-document", "spreadsheet-analyst", "rewrite-proofread-translate", "meeting-notes", "report-writer", "website-audit"}:
        return process_ai(manifest, inputs, options, files, gateway)
    raise ValueError("This tool's processing handler is not available yet")
