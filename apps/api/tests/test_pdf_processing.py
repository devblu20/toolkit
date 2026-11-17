import io

from docx import Document
from PIL import Image
from pypdf import PdfReader
import pymupdf

from app.processing import process_pdf


def test_pdf_compression_preserves_text_and_applies_image_presets():
    source_image = io.BytesIO()
    Image.effect_noise((2400, 1600), 42).convert("RGB").save(source_image, "JPEG", quality=96)
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=600, height=500)
        page.insert_image(pymupdf.Rect(20, 20, 580, 395), stream=source_image.getvalue())
        page.insert_text((30, 440), "Selectable caption")
        source = pdf.tobytes()

    outputs = [
        process_pdf("compress-pdf", [("photo.pdf", source)], {"level": level}).output.data
        for level in ("Best quality", "Balanced", "Smallest file")
    ]
    assert len(outputs[2]) < len(outputs[1]) < len(outputs[0]) <= len(source)
    for data, expected_width in zip(outputs, (2400, 1800, 1000), strict=True):
        page = PdfReader(io.BytesIO(data)).pages[0]
        assert "Selectable caption" in page.extract_text()
        assert page.images[0].image.width == expected_width


def test_pdf_to_word_retains_editable_table_and_heading_format():
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((60, 95), "Project report", fontsize=26, fontname="hebo")
        page.draw_rect(pymupdf.Rect(60, 125, 380, 205))
        page.draw_line((220, 125), (220, 205))
        page.draw_line((60, 165), (380, 165))
        for x, y, text in [(72, 149, "Tool"), (232, 149, "Status"), (72, 189, "Toolkit"), (232, 189, "Ready")]:
            page.insert_text((x, y), text)
        source = pdf.tobytes()

    result = process_pdf("pdf-to-word", [("report.pdf", source)], {})
    word = Document(io.BytesIO(result.output.data))
    title = next(p for p in word.paragraphs if p.text == "Project report")
    assert any(run.bold and run.font.size.pt >= 24 for run in title.runs)
    assert [[cell.text for cell in row.cells] for row in word.tables[0].rows] == [
        ["Tool", "Status"], ["Toolkit", "Ready"],
    ]
