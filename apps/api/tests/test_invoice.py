import base64
import io
from decimal import Decimal
import json

from PIL import Image
from app.invoice import InvoiceDetails, calculate, render_invoice
from pypdf import PdfReader


def test_quote_pdf_totals_pagination_and_download_ownership(client):
    details = {
        "kind": "Quote", "sender": "North Studio",
        "customer": "Acme & Co.", "issued": "2026-11-13", "deadline": "2026-11-30",
        "currency": "INR", "tax": "18", "notes": "Thank you for considering this quote.",
        "items": [{"description": f"Design service {i}", "quantity": "1.50", "rate": "19.99"}
                  for i in range(1, 43)],
    }
    path = "/api/tools/invoice-maker/run"
    next_numbers = "/api/tools/invoice-maker/next-numbers"
    for _ in range(2):
        numbers = client.get(next_numbers).json
        assert numbers["Invoice"] == "INV-00001" and numbers["Quote"] == "Q-00001"
    response = client.post(path, json={"inputs": {"details": json.dumps(details)}})
    assert response.status_code == 200, response.json
    result = response.json["result"]
    assert result["file_name"] == "quote-Q-00001.pdf"
    url = f"/api/files/{result['file_id']}/download"
    download = client.get(url)
    assert download.status_code == 200
    pages = PdfReader(io.BytesIO(download.data)).pages
    assert len(pages) > 1
    page_text = [page.extract_text() for page in pages]
    assert "Acme & Co." in page_text[0]
    assert all("Description" in text for text in page_text)
    assert "Design service 42" in page_text[-1]
    assert "INR 1,486.38" in page_text[-1]
    assert "INR one thousand four hundred eighty-six and 38/100 only" in page_text[-1]
    assert client.application.test_client().get(url).status_code == 404

    details["items"][0]["rate"] = "-1"
    invalid = client.post(path, json={"inputs": {"details": json.dumps(details)}})
    assert invalid.status_code == 400
    assert "rate" in invalid.json["error"].lower()

    details["items"] = [{"description": "Design", "quantity": "1", "rate": "19.99"}]
    assert client.post(path, json={"inputs": {"details": json.dumps(details)}}).json["result"]["number"] == "Q-00002"
    details["kind"] = "Invoice"
    another_guest = client.application.test_client()
    invoice = another_guest.post(path, json={"inputs": {"details": json.dumps(details)}},
                                 environ_overrides={"REMOTE_ADDR": "192.0.2.10"})
    assert invoice.status_code == 200, invoice.json
    assert invoice.json["result"]["number"] == "INV-00001"
    numbers = client.get(next_numbers).json
    assert numbers["Invoice"] == "INV-00002" and numbers["Quote"] == "Q-00003"


def test_brand_images_are_validated_and_embedded_in_both_documents(client):
    def artwork(size, color):
        stream = io.BytesIO()
        Image.new("RGBA", size, color).save(stream, "PNG")
        return base64.b64encode(stream.getvalue()).decode()

    details = {
        "sender": "Studio", "customer": "Customer", "issued": "2026-11-13",
        "currency": "INR", "items": [{"description": "Design", "quantity": 1, "rate": 50}],
        "logo": artwork((200, 60), (10, 20, 30, 255)),
        "signature": artwork((160, 45), (20, 30, 40, 128)),
    }
    path = "/api/tools/invoice-maker/run"
    invalid = client.post(path, json={"inputs": {"details": json.dumps({
        **details, "kind": "Invoice", "logo": base64.b64encode(b"not an image").decode(),
    })}})
    assert invalid.status_code == 400
    for kind, number in [("Invoice", "INV-00001"), ("Quote", "Q-00001")]:
        response = client.post(path, json={"inputs": {"details": json.dumps({**details, "kind": kind})}})
        assert response.status_code == 200, response.json
        result = response.json["result"]
        assert result["number"] == number
        download = client.get(f"/api/files/{result['file_id']}/download")
        page = PdfReader(io.BytesIO(download.data)).pages[0]
        assert len(page.images) == 2
        assert "Authorized signatory" in page.extract_text()


def test_advanced_preview_discounts_split_gst_payments_and_manual_number(client):
    details = {
        "kind": "Tax Invoice", "sender": "Studio", "customer": "Customer",
        "issued": "2026-11-13", "currency": "INR", "tax_system": "GST", "gst_mode": "CGST + SGST",
        "tax": "18", "inclusive": True, "discount_type": "Fixed", "discount": "11.80",
        "shipping": "11.80", "charges_taxable": True,
        "items": [{"description": "Design", "quantity": 1, "rate": 118}],
        "payments": [{"amount": 18, "date": "2026-11-13", "reference": "PAY-1"}],
        "numbering": "Manual", "manual_number": "TEST-2026",
    }
    payload = json.dumps(details)
    preview = client.post("/api/tools/invoice-maker/preview", json={"details": payload})
    assert preview.status_code == 200
    assert preview.headers["Cache-Control"] == "no-store"
    text = PdfReader(io.BytesIO(preview.data)).pages[0].extract_text()
    assert all(value in text for value in ("CGST", "SGST", "INR 9.00", "INR 100.00", "PAY-1"))
    path = "/api/tools/invoice-maker/run"
    run = client.post(path, json={"inputs": {"details": payload}})
    assert run.status_code == 200, run.json
    assert run.json["result"]["number"] == "TEST-2026"
    assert client.post(path, json={"inputs": {"details": payload}}).status_code == 409
def test_international_reverse_charge_jpy_and_reporting_currency():
    invoice = InvoiceDetails(
        kind="Invoice", sender="Example Studio", customer="International Client",
        issued="2026-11-13", currency="JPY", currency_display="Symbol",
        reporting_currency="EUR", exchange_rate="0.0061", date_format="ISO",
        number_format="de", labels={"title": "Consulting Invoice"},
        tax_system="VAT", tax=20, inclusive=True, reverse_charge=True,
        items=[{"description": "Consulting", "quantity": "1.50", "rate": 1235}],
    )
    amounts = calculate(invoice)
    assert amounts["tax"] == 0
    assert amounts["total"] == Decimal("1853")
    assert amounts["taxable"] == Decimal("1853")
    _, output = render_invoice(invoice, "INV-00001")
    text = PdfReader(io.BytesIO(output)).pages[0].extract_text()
    assert all(value in text for value in ("Consulting Invoice", "¥1.853", "€11,30", "Reverse charge", "2026-11-13"))

