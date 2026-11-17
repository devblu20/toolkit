import io

import pytest
from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas

from app.invoice import InvoiceDetails, render_invoice
from app.invoice_extract import extract_invoice


def borderless_invoice():
    output = io.BytesIO()
    pdf = canvas.Canvas(output)
    for page in (1, 2):
        if page == 1:
            for y, line in enumerate(("Vendor: North Shore Design", "Invoice #: NS-42", "Date: 24 June 2026",
                                      "Currency: EUR"), 1):
                pdf.drawString(45, 800 - y * 22, line)
        for y, cells in [(655, ("Description", "Qty", "Unit price", "Total")),
                         (630, (f"Design session {page}", "2", "75,50", "151,00"))]:
            pdf.drawString(45, y, cells[0])
            for x, cell in zip((325, 410, 490), cells[1:]):
                pdf.drawRightString(x, y, cell)
        if page == 2:
            pdf.drawString(340, 560, "Subtotal EUR 302,00")
            pdf.drawString(340, 535, "VAT 20% EUR 60,40")
            pdf.drawString(340, 510, "Invoice total EUR 362,40")
            pdf.drawString(340, 485, "Balance due EUR 12,00")
        pdf.showPage()
    pdf.save()
    return output.getvalue()


def test_extract_toolkit_invoice_through_upload_and_run(client):
    invoice = InvoiceDetails(
        kind="Invoice", sender="Cedar Lane Studio", customer="Harbor & Finch", customer_address="Seattle, WA",
        issued="2026-11-13", deadline="2026-12-13", currency="USD", tax_system="Sales Tax", tax=8,
        items=[{"description": "Identity design", "quantity": 2, "rate": 450},
               {"description": "Style guide", "quantity": 1, "rate": 300}],
    )
    _, pdf = render_invoice(invoice, "INV-00001")
    upload = client.post("/api/files", data={"file": (io.BytesIO(pdf), "invoice.pdf")})
    assert upload.status_code == 201
    payload = {"inputs": {"file": upload.json["id"]}}
    route = "/api/tools/data-extractor/run"
    other = client.application.test_client()
    assert other.post(route, json=payload).status_code == 404
    run = client.post(route, json=payload)
    assert run.status_code == 200, run.json
    result = run.json["result"]
    assert result["fields"]["supplier"]["value"] == "Cedar Lane Studio"
    assert result["fields"]["invoice_number"]["value"] == "INV-00001"
    assert result["fields"]["total"]["value"] == "USD 1,296.00"
    assert result["fields"]["tax"]["value"] == "USD 96.00"
    assert result["items"][0]["amount"] == "USD 972.00"
    assert len(result["items"]) == 2
    assert other.get(f"/api/runs/{run.json['id']}").status_code == 404


def test_extract_borderless_multiple_pages_with_decimal_commas():
    result = extract_invoice(borderless_invoice())
    fields = result["fields"]
    assert fields["supplier"]["value"] == "North Shore Design"
    assert fields["invoice_number"]["value"] == "NS-42"
    assert fields["issue_date"]["value"] == "24 June 2026"
    assert fields["due_date"]["status"] == "missing"
    assert fields["currency"]["value"] == "EUR"
    assert fields["tax"]["value"] == "EUR 60,40"
    assert fields["total"] == {"value": "EUR 362,40", "page": 2, "status": "found"}
    assert [(item["page"], item["description"], item["unit_price"]) for item in result["items"]] == [
        (1, "Design session 1", "75,50"), (2, "Design session 2", "75,50"),
    ]


def test_extract_flags_conflicting_totals_and_ambiguous_currency():
    output = io.BytesIO()
    pdf = canvas.Canvas(output)
    pdf.drawString(40, 720, "Grand total $10.00")
    pdf.drawString(40, 700, "Grand total $20.00")
    pdf.save()
    result = extract_invoice(output.getvalue())
    assert result["fields"]["total"]["status"] == "review"
    assert result["fields"]["currency"]["status"] == "missing"
    assert result["items"] == []
    assert result["warnings"]


def test_rejects_image_only_password_protected_and_corrupt_pdfs():
    blank = PdfWriter()
    blank.add_blank_page(width=200, height=200)
    output = io.BytesIO()
    blank.write(output)
    with pytest.raises(ValueError, match="no selectable text"):
        extract_invoice(output.getvalue())
    encrypted = PdfWriter(clone_from=PdfReader(io.BytesIO(borderless_invoice())))
    encrypted.encrypt("sample-password")
    output = io.BytesIO()
    encrypted.write(output)
    with pytest.raises(ValueError, match="unlocked copy"):
        extract_invoice(output.getvalue())
    with pytest.raises(ValueError, match="could not be read"):
        extract_invoice(b"%PDF-1.7\nnot a document")
    with pytest.raises(ValueError, match="valid PDF"):
        extract_invoice(b"plain text")
