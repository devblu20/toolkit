from __future__ import annotations

import io
import re

import pdfplumber
from pdfplumber.utils.exceptions import PdfminerException
from pdfminer.pdfdocument import PDFEncryptionError
from pdfminer.pdfexceptions import PDFException
from pdfminer.psparser import PSException


FIELD_LABELS = {
    "supplier": r"supplier(?: name)?|vendor(?: name)?|sold by|seller(?: name)?|issued by|from",
    "invoice_number": r"invoice\s*(?:number|no\.?|#|id|n[°º])|factura\s*(?:n[uú]mero|n[°º])",
    "issue_date": r"invoice date|date issued|issue date|fecha de emisi[oó]n|date",
    "due_date": r"payment due date|due date|date due|fecha de vencimiento",
    "currency": r"invoice currency|currency|moneda",
    "subtotal": r"sub\s*-?\s*total|net total",
    "tax": r"total tax|tax total|tax amount|sales tax|vat amount|vat total|vat|gst|tax|iva",
    "total": r"invoice total|grand total|total payable|total amount(?: due)?|total factura|total",
}
AMOUNT = re.compile(r"(?:\b[A-Z]{3}\s*|[$€£¥₹]\s*)?[-−]?(?:\d{1,3}(?:[., '\u00a0\u202f]\d{3})+|\d+)(?:[.,]\d+)?(?:\s*(?:[A-Z]{3}|[$€£¥₹]))?")
DATE = re.compile(r"(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})")
INVOICE_ID = re.compile(r"[\w][\w./-]{0,79}")
CODES = "USD EUR GBP INR CAD AUD NZD JPY CNY CHF AED SGD HKD KRW SEK NOK DKK PLN BRL MXN ZAR SAR KWD BHD OMR QAR ILS TRY TWD THB MYR IDR PHP VND PKR BDT NGN KES EGP CLP COP PEN ARS UAH RON CZK HUF ISK MAD LKR RUB"
CODE = re.compile(r"\b(?:" + CODES.replace(" ", "|") + r")\b")
SYMBOLS = {"€": "EUR", "£": "GBP", "₹": "INR", "US$": "USD", "CA$": "CAD", "A$": "AUD", "CN¥": "CNY"}
TABLE_LABELS = {
    "description": r"description|item(?: description| name)?|product(?: / service)?|service|details|concepto",
    "quantity": r"qty\.?|quantity|units|cantidad",
    "unit_price": r"unit price|unit cost|unit rate|price|rate|precio unitario",
    "tax": r"tax amount|vat amount|gst amount|tax|vat|gst",
    "amount": r"total amount|line total|amount|total|importe",
}
SUMMARY = re.compile(r"^(?:sub\s*-?\s*total|net total|total\b|grand total|invoice total|tax\b|vat\b|gst\b|discount|shipping|balance due|amount due|amount paid|payment terms|notes\b)", re.I)
MAX_PAGES = 30
MAX_ITEMS = 200


def _compact(text):
    return " ".join((text or "").split())


def _column_key(value):
    return next((key for key, pattern in TABLE_LABELS.items() if re.fullmatch(pattern, value, re.I)), None)


def _item(cells, page):
    description = cells.get("description", "")
    values = {key: value for key, value in cells.items() if key != "description" and AMOUNT.fullmatch(value)}
    if description and not SUMMARY.match(description) and "amount" in values:
        return {**dict.fromkeys(TABLE_LABELS, ""), **values, "description": description[:500], "page": page}
    return None


def _ruled_items(page):
    result = []
    for table in page.extract_tables():
        columns = None
        for row in table:
            cells = [_compact(cell) for cell in row]
            labels = [_column_key(cell) for cell in cells]
            if "description" in labels and "amount" in labels:
                columns = labels
                continue
            if columns:
                item = _item({key: cell for key, cell in zip(columns, cells) if key and cell}, page.page_number)
                if item:
                    result.append(item)
    return result


def _borderless_items(lines, page_number):
    result = []
    columns = []
    for line in lines:
        words = line["words"]
        # Match the longest header first so "Unit price" is a single column.
        labels = []
        index = 0
        while index < len(words):
            for width in range(min(3, len(words) - index), 0, -1):
                key = _column_key(" ".join(word["text"] for word in words[index:index + width]))
                if key:
                    labels.append((key, words[index]["x0"], words[index + width - 1]["x1"]))
                    index += width
                    break
            else:
                index += 1
        keys = {key for key, _, _ in labels}
        if {"description", "amount"} <= keys and len(keys) >= 3:
            columns = [(key, (labels[position - 1][2] + left) / 2 if position else left - 9)
                       for position, (key, left, _) in enumerate(labels)]
            continue
        if not columns:
            continue
        if SUMMARY.match(line["text"]):
            columns = []
            continue
        cells = {}
        for word in words:
            center = (word["x0"] + word["x1"]) / 2
            key = next((key for key, start in reversed(columns) if center >= start), None)
            if key:
                cells.setdefault(key, []).append(word["text"])
        item = _item({key: " ".join(parts) for key, parts in cells.items()}, page_number)
        if item:
            result.append(item)
    return result


def _field_candidates(pages):
    candidates = {key: [] for key in FIELD_LABELS}
    money_text = []
    for page, lines, page_width in pages:
        for index, line in enumerate(lines):
            text = _compact(line["text"])
            for key, pattern in FIELD_LABELS.items():
                match = re.match(rf"^(?P<label>{pattern})(?=\s|[:：#�]|$)\s*[:：#�]?\s*(?P<value>.*)$", text, re.I)
                if not match:
                    continue
                value = match["value"]
                rank = 2 if match["label"].lower() in {"date", "total", "tax", "vat", "gst"} else 3
                if key == "supplier":
                    if not value or re.match(r"(?:bill(?:ing)?|ship(?:ping)?|customer|to)\b", value, re.I):
                        if index + 1 == len(lines):
                            continue
                        words = lines[index + 1]["words"]
                        cutoff = page_width / 2 if value else page_width
                        value = " ".join(word["text"] for word in words if word["x0"] < cutoff)
                        rank = 1
                    value = re.split(r"\s+(?:bill(?:ed|ing)? (?:to|address)|ship(?:ping)? (?:to|address))\b", value, maxsplit=1, flags=re.I)[0]
                elif key == "invoice_number":
                    value = re.split(r"\s+", value, maxsplit=1)[0]
                    if not INVOICE_ID.fullmatch(value):
                        continue
                elif key in {"issue_date", "due_date"}:
                    date = DATE.match(value)
                    value = date.group() if date else ""
                elif key == "currency":
                    code = re.match(r"[A-Z]{3}\b", value.upper())
                    value = code.group() if code else ""
                else:
                    # A tax rate can precede its amount. Keep the printed amount.
                    amounts = [amount.group().strip() for amount in AMOUNT.finditer(value)
                               if not value[amount.end():].lstrip().startswith("%")]
                    value = amounts[-1] if amounts else ""
                    if value:
                        money_text.append((value, page))
                if value:
                    candidates[key].append((rank, value[:240], page))
            shorthand = re.match(r"^invoice\s*[·•�]\s*([\w./-]+)", text, re.I)
            if shorthand:
                candidates["invoice_number"].append((3, shorthand[1], page))
    for value, page in money_text:
        for code in CODE.findall(value):
            candidates["currency"].append((2, code, page))
        for symbol, code in SYMBOLS.items():
            if symbol in value:
                candidates["currency"].append((1, code, page))
    return candidates


def extract_invoice(data: bytes) -> dict:
    if not data.startswith(b"%PDF-"):
        raise ValueError("Choose a valid PDF invoice.")
    pages = []
    rows = []
    warnings = []
    textless = []
    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            if not pdf.pages or len(pdf.pages) > MAX_PAGES:
                raise ValueError(f"Choose a PDF with 1 to {MAX_PAGES} pages.")
            for page in pdf.pages:
                lines = page.extract_text_lines(x_tolerance=1.5)
                if not lines:
                    textless.append(page.page_number)
                    continue
                # The text-line API returns characters. Reuse the page's word positions for columns.
                for line in lines:
                    line["words"] = pdfplumber.utils.extract_words(line["chars"], x_tolerance=1.5)
                pages.append((page.page_number, lines, page.width))
                rows.extend(_ruled_items(page) or _borderless_items(lines, page.page_number))
    except PDFEncryptionError as exc:
        raise ValueError("Choose an unlocked copy of the PDF.") from exc
    except PdfminerException as exc:
        if isinstance(exc.__context__, PDFEncryptionError) or (
            exc.args and isinstance(exc.args[0], PDFEncryptionError)
        ):
            raise ValueError("Choose an unlocked copy of the PDF.") from exc
        raise ValueError("This PDF could not be read. Try a new copy of the invoice.") from exc
    except (PDFException, PSException, TypeError, KeyError, IndexError) as exc:
        raise ValueError("This PDF could not be read. Try a new copy of the invoice.") from exc
    if not pages:
        raise ValueError("This PDF has no selectable text. Upload a text-based invoice or a copy with OCR applied.")
    if textless:
        warnings.append("Pages without selectable text were skipped: " + ", ".join(map(str, textless)) + ".")
    fields = {}
    for key, choices in _field_candidates(pages).items():
        if not choices:
            fields[key] = {"value": "", "page": None, "status": "missing"}
            continue
        rank, value, page = max(choices, key=lambda candidate: candidate[0])
        conflicting = any(other != value and other_rank == rank for other_rank, other, _ in choices)
        fields[key] = {"value": value, "page": page, "status": "review" if rank < 3 or conflicting else "found"}
    if not rows:
        warnings.append("No line items could be matched. Add rows from the PDF if needed.")
    elif len(rows) > MAX_ITEMS:
        warnings.append(f"Only the first {MAX_ITEMS} matched line items are shown.")
    if not any(field["value"] for field in fields.values()) and not rows:
        warnings.append("No invoice fields could be matched. Check the file or enter the details from the PDF.")
    return {"fields": fields, "items": rows[:MAX_ITEMS], "warnings": warnings}
