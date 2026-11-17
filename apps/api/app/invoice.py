from __future__ import annotations

import base64
import binascii
import io
import os
import re
from datetime import date as Date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from threading import Lock
from typing import Annotated, Literal
from xml.sax.saxutils import escape

from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, field_validator, model_validator
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from .models import DocumentSequence, IssuedDocumentNumber


Name = Annotated[str, StringConstraints(min_length=1, max_length=120)]
CENT = Decimal("0.01")
ZERO_DECIMAL = set("BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF".split())
THREE_DECIMAL = set("BHD IQD JOD KWD LYD OMR TND".split())
CURRENCY_SYMBOLS = {"USD": "$", "EUR": "€", "GBP": "£", "CAD": "CA$", "AUD": "A$", "NZD": "NZ$",
                    "SGD": "S$", "JPY": "¥", "CNY": "CN¥", "INR": "₹", "HKD": "HK$", "KRW": "₩"}


def currency_digits(code: str) -> int:
    return 0 if code in ZERO_DECIMAL else 3 if code in THREE_DECIMAL else 4 if code in {"CLF", "UYW"} else 2
MAX_BRAND_BYTES = 512 * 1024
MAX_BRAND_PIXELS = 6_000_000
PDF_FONT_LOCK = Lock()


def brand_image(value: str) -> Image.Image:
    if len(value) > 4 * ((MAX_BRAND_BYTES + 2) // 3):
        raise ValueError("Image must be at most 512 KB")
    try:
        data = base64.b64decode(value, validate=True)
        if len(data) > MAX_BRAND_BYTES:
            raise ValueError("Image must be at most 512 KB")
        with Image.open(io.BytesIO(data), formats=["PNG", "JPEG"]) as source:
            if source.width * source.height > MAX_BRAND_PIXELS:
                raise ValueError("Image must be at most 6 megapixels")
            return ImageOps.exif_transpose(source).convert("RGBA")
    except (binascii.Error, OSError, UnidentifiedImageError, Image.DecompressionBombError):
        raise ValueError("Choose a readable PNG or JPEG image") from None


class LineItem(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    description: Annotated[str, StringConstraints(min_length=1, max_length=240)]
    quantity: Decimal = Field(gt=0, le=Decimal("999.99"), decimal_places=2)
    rate: Decimal = Field(ge=0, lt=100000, decimal_places=4)
    name: str = Field(default="", max_length=120)
    sku: str = Field(default="", max_length=60)
    code: str = Field(default="", max_length=60)
    category: str = Field(default="", max_length=80)
    unit: str = Field(default="", max_length=40)
    notes: str = Field(default="", max_length=300)
    discount_type: Literal["Percent", "Fixed"] = "Percent"
    discount: Decimal = Field(default=Decimal(0), ge=0, le=100000000, decimal_places=4)
    tax_rate: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=2)
    tax_name: str = Field(default="", max_length=40)

    @model_validator(mode="after")
    def validate_discount(self):
        if self.discount_type == "Percent" and self.discount > 100:
            raise ValueError("Item discount percentage cannot exceed 100")
        return self

    @property
    def amount(self) -> Decimal:
        return (self.quantity * self.rate).quantize(CENT, rounding=ROUND_HALF_UP)


class InvoiceDetails(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    kind: Literal["Invoice", "Tax Invoice", "Proforma Invoice", "Bill of Supply", "Credit Note", "Debit Note", "Quote"]
    numbering: Literal["Automatic", "Manual"] = "Automatic"
    prefix: str = Field(default="", max_length=16, pattern=r"^[A-Za-z0-9_-]*$")
    manual_number: str = Field(default="", max_length=40, pattern=r"^[A-Za-z0-9_-]*$")
    sender: Name
    customer: Name
    sender_address: str = Field(default="", max_length=400)
    customer_address: str = Field(default="", max_length=400)
    shipping_address: str = Field(default="", max_length=400)
    seller_tax_id: str = Field(default="", max_length=60)
    reference: str = Field(default="", max_length=60)
    logo: str = ""
    signature: str = ""
    stamp: str = ""
    approval_signature: str = ""
    payment_qr: str = ""
    attachments: list[dict[str, str]] = Field(default_factory=list, max_length=3)
    issued: Date
    deadline: Date | None = None
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    reporting_currency: str = Field(default="", pattern=r"^(?:[A-Z]{3})?$")
    exchange_rate: Decimal | None = Field(default=None, gt=0, le=1000000, decimal_places=6)
    language: Literal["en", "fr", "de", "es", "ar"] = "en"
    date_format: Literal["DMY", "MDY", "ISO"] = "DMY"
    number_format: Literal["en", "fr", "de", "es", "en-IN"] = "en"
    currency_display: Literal["Code", "Symbol"] = "Code"
    labels: dict[Literal["title", "description", "payment", "total"], Annotated[str, StringConstraints(max_length=60)]] = Field(default_factory=dict)
    tax: Decimal = Field(default=Decimal("0"), ge=0, le=100, decimal_places=2)
    tax_system: Literal["Legacy", "No Tax", "VAT", "GST", "Sales Tax", "Custom Tax"] = "Legacy"
    tax_name: str = Field(default="", max_length=50)
    gst_mode: Literal["IGST", "CGST + SGST", "CGST + UTGST", "GST"] = "GST"
    secondary_tax_name: str = Field(default="", max_length=50)
    secondary_tax_rate: Decimal = Field(default=Decimal(0), ge=0, le=100, decimal_places=2)
    inclusive: bool = False
    exempt: bool = False
    reverse_charge: bool = False
    reverse_charge_note: str = Field(default="", max_length=300)
    discount_type: Literal["Percent", "Fixed"] = "Percent"
    discount: Decimal = Field(default=Decimal(0), ge=0, le=100000000, decimal_places=4)
    shipping: Decimal = Field(default=Decimal(0), ge=0, le=100000000, decimal_places=4)
    handling: Decimal = Field(default=Decimal(0), ge=0, le=100000000, decimal_places=4)
    fees: Decimal = Field(default=Decimal(0), ge=0, le=100000000, decimal_places=4)
    adjustment: Decimal = Field(default=Decimal(0), ge=-100000000, le=100000000, decimal_places=4)
    round_off: Decimal = Field(default=Decimal(0), ge=-100000000, le=100000000, decimal_places=4)
    charges_taxable: bool = False
    paid: Decimal = Field(default=Decimal(0), ge=0, le=10000000000, decimal_places=4)
    payments: list["PaymentRecord"] = Field(default_factory=list, max_length=30)
    sections: dict[str, dict[str, str]] = Field(default_factory=dict, max_length=8)
    notes: str = Field(default="", max_length=800)
    items: list[LineItem] = Field(min_length=1, max_length=50)

    @field_validator("logo", "signature", "stamp", "approval_signature", "payment_qr")
    @classmethod
    def check_brand_image(cls, value: str) -> str:
        if value:
            brand_image(value).close()
        return value

    @model_validator(mode="after")
    def check_dates(self):
        if self.deadline and self.deadline < self.issued:
            raise ValueError("Due date or expiry must be on or after the issue date")
        if self.numbering == "Manual" and not self.manual_number:
            raise ValueError("Enter a document number for manual numbering")
        if self.discount_type == "Percent" and self.discount > 100:
            raise ValueError("Overall discount percentage cannot exceed 100")
        if self.reporting_currency and (self.reporting_currency == self.currency or self.exchange_rate is None):
            raise ValueError("Choose a different reporting currency and enter an exchange rate")
        if any(len(entries) > 45 or any(len(key) > 80 or len(value) > 1200 for key, value in entries.items())
               for entries in self.sections.values()):
            raise ValueError("Optional document details are too long")
        for attachment in self.attachments:
            name, data = attachment.get("name", ""), attachment.get("data", "")
            try:
                if (not name.lower().endswith(".pdf") or len(name) > 120 or "/" in name or "\\" in name
                        or len(data) > 350000 or not base64.b64decode(data, validate=True).startswith(b"%PDF-")):
                    raise ValueError
            except (ValueError, binascii.Error):
                raise ValueError("Attachments must be PDF files up to 256 KB each") from None
        if calculate(self)["total"] < 0:
            raise ValueError("Adjustments cannot make the total negative")
        return self


class PaymentRecord(BaseModel):
    amount: Decimal = Field(gt=0, le=10000000000, decimal_places=4)
    date: Date | None = None
    reference: str = Field(default="", max_length=100)
    method: str = Field(default="", max_length=60)


def rounded(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def calculate(invoice: InvoiceDetails):
    quantum = Decimal(1).scaleb(-currency_digits(invoice.currency))

    def money_round(amount):
        return amount.quantize(quantum, rounding=ROUND_HALF_UP)

    def discount_for(base, mode, value):
        return min(base, money_round(base * value / 100 if mode == "Percent" else value))

    gross = [money_round(item.quantity * money_round(item.rate)) for item in invoice.items]
    subtotal = sum(gross, Decimal(0))
    discounts = [discount_for(value, item.discount_type, item.discount) for item, value in zip(invoice.items, gross)]
    bases = [value - reduction for value, reduction in zip(gross, discounts)]
    base_total = sum(bases, Decimal(0))
    overall = discount_for(base_total, invoice.discount_type, invoice.discount)
    enabled = not invoice.exempt and invoice.tax_system != "No Tax" and invoice.kind != "Bill of Supply"
    reverse = enabled and invoice.reverse_charge and invoice.tax_system in {"VAT", "GST", "Custom Tax"}
    inclusive = invoice.inclusive and not reverse
    default_tax = invoice.tax_name or ("Tax" if invoice.tax_system in {"Legacy", "No Tax"} else invoice.tax_system)
    split_gst = invoice.tax_system == "GST" and " + " in invoice.gst_mode
    secondary_rate = invoice.secondary_tax_rate if invoice.tax_system in {"Sales Tax", "Custom Tax"} else Decimal(0)
    taxes: dict[str, Decimal] = {}

    def tax_for(base, rate, name):
        combined = rate + secondary_rate
        if not enabled or reverse or not combined:
            return Decimal(0)
        divisor = 100 + combined if inclusive else 100
        tax = money_round(base * combined / divisor)
        if split_gst:
            first, second = invoice.gst_mode.split(" + ")
            half = money_round(tax / 2)
            taxes[first] = taxes.get(first, Decimal(0)) + half
            taxes[second] = taxes.get(second, Decimal(0)) + tax - half
        else:
            key = invoice.gst_mode if invoice.tax_system == "GST" else name or default_tax
            first = money_round(base * rate / divisor)
            if rate:
                taxes[key] = taxes.get(key, Decimal(0)) + first
            if secondary_rate:
                secondary = invoice.secondary_tax_name or "Local tax"
                taxes[secondary] = taxes.get(secondary, Decimal(0)) + tax - first
        return tax

    running = allocated = Decimal(0)
    lines = []
    for item, base in zip(invoice.items, bases):
        running += base
        cumulative = money_round(overall * running / base_total) if base_total else Decimal(0)
        discounted = base - (cumulative - allocated)
        allocated = cumulative
        rate = (invoice.tax if item.tax_rate is None else item.tax_rate) if enabled else Decimal(0)
        tax = tax_for(discounted, rate, item.tax_name)
        net = discounted - tax if inclusive else discounted
        lines.append((net, rate + secondary_rate if enabled else Decimal(0), tax, net + tax))
    charges = sum(map(money_round, (invoice.shipping, invoice.handling, invoice.fees)))
    charge_tax = tax_for(charges, invoice.tax, default_tax) if invoice.charges_taxable else Decimal(0)
    charge_net = charges - charge_tax if inclusive else charges
    net = sum((line[0] for line in lines), charge_net)
    tax = sum(taxes.values(), Decimal(0))
    total = net + tax + money_round(invoice.adjustment) + money_round(invoice.round_off)
    paid = money_round(invoice.paid) + sum((money_round(entry.amount) for entry in invoice.payments), Decimal(0))
    charge_taxable = enabled and invoice.charges_taxable and (invoice.tax or secondary_rate)
    return dict(lines=lines, subtotal=subtotal, item_discount=sum(discounts), discount=overall,
                charges=charges, taxable=sum((line[0] for line in lines if line[1]), charge_net if charge_taxable else Decimal(0)),
                taxes=taxes, tax=tax, total=total, paid=paid, balance=max(Decimal(0), total-paid), reverse=reverse)


def parse_invoice(details: str) -> InvoiceDetails:
    try:
        return InvoiceDetails.model_validate_json(details)
    except ValidationError as exc:
        issue = exc.errors(include_input=False)[0]
        field = " ".join(str(part + 1 if isinstance(part, int) else part).replace("_", " ") for part in issue["loc"])
        message = issue["msg"].removeprefix("Value error, ")
        raise ValueError(f"{field.capitalize()}: {message}" if field else message) from None


def format_document_number(kind: str, number: int) -> str:
    prefix = {"Invoice": "INV", "Quote": "Q", "Tax Invoice": "TAX", "Proforma Invoice": "PRO",
              "Bill of Supply": "BOS", "Credit Note": "CN", "Debit Note": "DN"}[kind]
    return f"{prefix}-{number:05d}"


def next_document_numbers(db, prefix: str = "") -> dict[str, str]:
    if prefix and not re.fullmatch(r"[A-Za-z0-9_-]{1,16}", prefix):
        raise ValueError("Use up to 16 letters, digits, underscores or hyphens for the prefix")
    counters = {row.kind: row.last_number for row in db.query(DocumentSequence)}
    available = {}
    for kind in ("Invoice", "Quote", "Tax Invoice", "Proforma Invoice", "Bill of Supply", "Credit Note", "Debit Note"):
        sequence = counters.get(kind, 0) + 1
        while True:
            number = f"{prefix}-{sequence:05d}" if prefix else format_document_number(kind, sequence)
            if db.get(IssuedDocumentNumber, number) is None:
                available[kind] = number
                break
            sequence += 1
    return available


def claim_document_number(db, number: str) -> bool:
    insert = postgres_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    claim = insert(IssuedDocumentNumber).values(number=number).on_conflict_do_nothing()
    return db.execute(claim.returning(IssuedDocumentNumber.number)).scalar_one_or_none() is not None


def reserve_document_number(db, kind: str, prefix: str = "") -> str:
    insert = postgres_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    counter = insert(DocumentSequence).values(kind=kind, last_number=1)
    counter = counter.on_conflict_do_update(
        index_elements=[DocumentSequence.kind],
        set_={"last_number": DocumentSequence.last_number + 1},
    ).returning(DocumentSequence.last_number)
    while True:
        sequence = db.execute(counter).scalar_one()
        number = f"{prefix}-{sequence:05d}" if prefix else format_document_number(kind, sequence)
        if claim_document_number(db, number):
            return number


def amount_in_words(amount: Decimal, currency: str) -> str:
    small = ("zero one two three four five six seven eight nine ten eleven twelve "
             "thirteen fourteen fifteen sixteen seventeen eighteen nineteen").split()
    tens = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split()

    def spell(value: int) -> str:
        if value < 20:
            return small[value]
        if value < 100:
            high, low = divmod(value, 10)
            return tens[high] + (f"-{small[low]}" if low else "")
        scales = [(100, "hundred"), (1000, "thousand")]
        scales += [(100000, "lakh"), (10000000, "crore")] if currency == "INR" else [
            (1000000, "million"), (1000000000, "billion")]
        base, label = next((base, label) for base, label in reversed(scales) if value >= base)
        high, low = divmod(value, base)
        return f"{spell(high)} {label}" + (f" {spell(low)}" if low else "")

    units, cents = divmod(int(amount * 100), 100)
    fraction = f" and {cents:02d}/100" if cents else ""
    return f"{currency} {spell(units)}{fraction} only"


def render_invoice(invoice: InvoiceDetails, number: str) -> tuple[str, bytes]:
    with PDF_FONT_LOCK:
        return _render_invoice(invoice, number)


def _render_invoice(invoice: InvoiceDetails, number: str) -> tuple[str, bytes]:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_RIGHT
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import Image as PdfImage
    from reportlab.platypus import KeepTogether, LongTable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    ink, muted, line, light = map(colors.HexColor, ("#111111", "#666666", "#171717", "#CECECE"))
    body = ParagraphStyle("Body", fontSize=10.5, leading=12.5, textColor=ink)
    label = ParagraphStyle("Label", parent=body, fontName="Helvetica-Bold")
    right = ParagraphStyle("Right", parent=body, alignment=TA_RIGHT)
    title = ParagraphStyle("Title", parent=label, fontSize=15, leading=18)
    title_right = ParagraphStyle("Title right", parent=title, alignment=TA_RIGHT)
    bold_right = ParagraphStyle("Bold right", parent=label, alignment=TA_RIGHT)
    numeric = ParagraphStyle("Numeric", parent=right, fontSize=8.5, leading=10.5)
    numeric_label = ParagraphStyle("Numeric label", parent=numeric, fontName="Helvetica-Bold",
                                   fontSize=8 if invoice.language == "en" else 7.3)
    table_body = ParagraphStyle("Table body", parent=body, fontSize=9, leading=11)
    from .invoice_labels import labels_for
    translate = labels_for(invoice.language)
    rtl = invoice.language == "ar"
    pair = None
    if rtl or invoice.currency_display == "Symbol":
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont

        windows_fonts = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
        linux_fonts = Path("/usr/share/fonts/truetype/dejavu")
        fonts = [(windows_fonts / "arial.ttf", windows_fonts / "arialbd.ttf"),
                 (linux_fonts / "DejaVuSans.ttf", linux_fonts / "DejaVuSans-Bold.ttf")]
        pair = next(((regular, bold) for regular, bold in fonts if regular.is_file() and bold.is_file()), None)
        if pair is None and rtl:
            raise ValueError("Arabic PDFs require Arial or DejaVu Sans")
        if pair and "ToolkitRTL" not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont("ToolkitRTL", str(pair[0])))
            pdfmetrics.registerFont(TTFont("ToolkitRTL-Bold", str(pair[1])))
        if pair:
            for style in (body, label, right, title, title_right, bold_right, numeric, numeric_label, table_body):
                style.fontName = "ToolkitRTL-Bold" if style.fontName.endswith("Bold") else "ToolkitRTL"
    if rtl:
        import arabic_reshaper
        from bidi.algorithm import get_display

    def para(text, style=body):
        text = str(text)
        if rtl and re.search(r"[\u0600-\u08ff]", text):
            text = "\n".join(get_display(arabic_reshaper.reshape(part), base_dir="R") for part in text.split("\n"))
        return Paragraph(escape(text).replace("\n", "<br/>"), style)

    def money(amount, code=invoice.currency):
        digits = currency_digits(code)
        amount = amount.quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
        text = f"{amount:,.{digits}f}"
        if invoice.number_format in {"fr", "de", "es"}:
            separator = " " if invoice.number_format == "fr" else "."
            if invoice.number_format == "es" and abs(amount) < 10000:
                separator = ""
            text = text.translate(str.maketrans({",": separator, ".": ","}))
        elif invoice.number_format == "en-IN":
            whole, _, fraction = f"{amount:.{digits}f}".partition(".")
            sign = "-" if whole.startswith("-") else ""
            whole = whole.lstrip("-")
            tail, head = whole[-3:], whole[:-3]
            groups = [head[max(0, end - 2):end] for end in range(len(head), 0, -2)]
            text = sign + ",".join([*reversed(groups), tail]) + ("." + fraction if fraction else "")
        symbol = CURRENCY_SYMBOLS.get(code) if invoice.currency_display == "Symbol" else None
        if symbol in {"₹", "₩"} and (
            not pair or ord(symbol) not in pdfmetrics.getFont("ToolkitRTL").face.charToGlyph
        ):
            symbol = None
        if symbol:
            sign = "-" if text.startswith("-") else ""
            return f"{sign}{symbol}{text.lstrip('-')}"
        return f"{code} {text}"

    def pretty_date(value):
        return value.strftime({"DMY": "%d.%m.%Y", "MDY": "%m/%d/%Y", "ISO": "%Y-%m-%d"}[invoice.date_format])

    def picture(value, max_width, max_height, alignment):
        with brand_image(value) as pixels:
            pixels.thumbnail((int(max_width * 4), int(max_height * 4)), Image.Resampling.LANCZOS)
            scale = min(max_width / pixels.width, max_height / pixels.height)
            stream = io.BytesIO()
            pixels.save(stream, "PNG")
            stream.seek(0)
            result = PdfImage(stream, width=pixels.width * scale, height=pixels.height * scale)
        result.hAlign = alignment
        return result

    out = io.BytesIO()
    doc = SimpleDocTemplate(out, pagesize=A4, leftMargin=42, rightMargin=42, topMargin=45, bottomMargin=46,
                            title=f"{invoice.kind} {number}")
    width = doc.width - 12  # Default ReportLab frames reserve 6 pt on each side.
    is_invoice = invoice.kind != "Quote"
    title_name = invoice.labels.get("title") or translate("Quotation" if not is_invoice else invoice.kind)
    deadline_label = translate("Due date" if is_invoice else "Valid until")
    meta = [para(f"{title_name} · {number}", bold_right),
            para(f"{translate('Issue date')}: {pretty_date(invoice.issued)}", right)]
    if invoice.deadline:
        meta.append(para(f"{deadline_label}: {pretty_date(invoice.deadline)}", right))

    seller = [para(translate("Sold by" if is_invoice else "Prepared by"), label), para(invoice.sender)]
    if invoice.sender_address:
        seller.append(para(invoice.sender_address))
    if invoice.seller_tax_id:
        seller.extend([Spacer(1, 8), para(f"{translate('Tax registration')}: {invoice.seller_tax_id}")])
    for key, value in invoice.sections.get("Business", {}).items():
        seller.append(para(f"{translate(key)}: {value}"))
    customer = [para(translate("Billing address" if is_invoice else "Prepared for"), bold_right), para(invoice.customer, right)]
    if invoice.customer_address:
        customer.append(para(invoice.customer_address, right))
    if invoice.shipping_address:
        customer.extend([Spacer(1, 12), para(translate("Shipping address"), bold_right), para(invoice.shipping_address, right)])
    for key, value in invoice.sections.get("Customer", {}).items():
        customer.append(para(f"{translate(key)}: {value}", right))
    branding = [picture(invoice.logo, 170, 50, "LEFT")] if invoice.logo else [para(invoice.sender, title)]
    heading = [para(title_name, title_right)]
    if is_invoice:
        heading.append(para(translate("(Original for recipient)"), right))
    header = Table([[branding, heading]], colWidths=[width * .52, width * .48])
    parties = Table([[seller, customer]], colWidths=[width / 2] * 2, splitInRow=1)
    reference = [para(f"{translate('Reference')}: {invoice.reference}", label)] if invoice.reference else [para("")]
    identifiers = Table([[reference, meta]], colWidths=[width / 2] * 2)
    for block in (header, parties, identifiers):
        block.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (0, -1), 0), ("RIGHTPADDING", (-1, 0), (-1, -1), 0),
        ]))
    amounts = calculate(invoice)
    headings = ("No.", "Description", "Unit price", "Qty", "Net amount", "Tax rate", "Tax amount", "Total amount")
    rows = [[para((invoice.labels.get("description") or translate(text)) if index == 1 else translate(text),
                  label if index < 2 else numeric_label) for index, text in enumerate(headings)]]
    for index, (item, (net, rate, tax, total)) in enumerate(zip(invoice.items, amounts["lines"]), 1):
        description = "\n".join(dict.fromkeys(filter(None, [item.name, item.description, item.sku, item.code, item.category, item.notes])))
        quantity = f"{item.quantity.normalize():f} {item.unit}".strip()
        rows.append([para(index, table_body), para(description, table_body), para(money(item.rate), numeric),
                     para(quantity, numeric), para(money(net), numeric),
                     para(f"{rate.normalize():f}%", numeric), para(money(tax), numeric), para(money(total), numeric)])
    widths = [25, width - 354, 63, 37, 65, 39, 57, 68]
    if rtl:
        rows = [row[::-1] for row in rows]
        widths.reverse()
    items = LongTable(rows, colWidths=widths, repeatRows=1)
    items.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), light), ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), .5, line),
        ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    total = amounts["total"]
    summary = [("Subtotal", amounts["subtotal"])]
    summary.extend((name, value) for name, value in (
        ("Item discounts", -amounts["item_discount"]), ("Overall discount", -amounts["discount"]),
        ("Shipping", invoice.shipping), ("Handling", invoice.handling), ("Additional fees", invoice.fees),
        ("Other adjustments", invoice.adjustment), ("Round-off", invoice.round_off),
    ) if value)
    if amounts["taxes"] or amounts["reverse"]:
        summary.append(("Taxable amount", amounts["taxable"]))
        summary.extend(amounts["taxes"].items())
    summary.append(("Grand total", total))
    total_row = len(summary) - 1
    if is_invoice and (amounts["paid"] or invoice.sections.get("Payment")):
        summary.extend([("Amount paid", amounts["paid"]), ("Balance due", amounts["balance"])])
    total_rows = [[para((invoice.labels.get("total") or translate(name)) if name == "Grand total" else translate(name),
                        bold_right), para(money(value), right)] for name, value in summary]
    if invoice.reporting_currency:
        total_rows.append([para(translate("Reporting total"), bold_right),
                           para(money(total * invoice.exchange_rate, invoice.reporting_currency), right)])
    if invoice.language == "en" and currency_digits(invoice.currency) <= 2:
        total_rows.append([[para("Amount in words", label), para(amount_in_words(total, invoice.currency))], ""])
    totals = Table(total_rows, colWidths=[width - 112, 112])
    totals.setStyle(TableStyle([
        *([("SPAN", (0, -1), (-1, -1))] if invoice.language == "en" and currency_digits(invoice.currency) <= 2 else []),
        ("BACKGROUND", (0, total_row), (-1, total_row), light),
        ("GRID", (0, 0), (-1, -1), .5, line),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    signature = picture(invoice.signature, 132, 30, "RIGHT") if invoice.signature else Spacer(1, 16)
    stamp = picture(invoice.stamp, 65, 42, "LEFT") if invoice.stamp else ""
    signoff = Table([["", para(f"{translate('For')} {invoice.sender}:", bold_right)], [stamp, signature],
                     ["", para(translate("Authorized signatory"), bold_right)]], colWidths=[width / 2] * 2)
    signoff.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), .5, line),
                                 ("ALIGN", (1, 1), (1, 1), "RIGHT"),
                                 ("TOPPADDING", (0, 0), (-1, -1), 3),
                                 ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    story = [header, Spacer(1, 24), parties, Spacer(1, 12), identifiers, Spacer(1, 10),
             items, KeepTogether([totals, signoff])]
    if invoice.notes:
        story.extend([Spacer(1, 12), para(translate("Notes"), label), para(invoice.notes)])
    if amounts["reverse"]:
        story.extend([Spacer(1, 12), para(translate("Reverse charge"), label),
                      para(invoice.reverse_charge_note or translate("Customer accounts for the tax."))])
    for section, entries in invoice.sections.items():
        if section in {"Business", "Customer"} or not entries:
            continue
        heading = invoice.labels.get("payment") if section == "Payment" else None
        story.extend([Spacer(1, 8), para(heading or translate(section), label)])
        story.extend(para(f"{translate(key)}: {value}") for key, value in entries.items())
    if is_invoice:
        for entry in invoice.payments:
            description = " · ".join(filter(None, [
                money(entry.amount), pretty_date(entry.date) if entry.date else "", entry.method, entry.reference,
            ]))
            story.append(para(description))
    if invoice.payment_qr:
        story.extend([Spacer(1, 8), para(translate("Payment QR"), label), picture(invoice.payment_qr, 75, 75, "LEFT")])
    if invoice.approval_signature and not is_invoice:
        story.extend([Spacer(1, 8), para(translate("Customer approval"), label),
                      picture(invoice.approval_signature, 132, 30, "LEFT")])

    def footer(canvas, page):
        canvas.setStrokeColor(line)
        canvas.line(48, 40, A4[0] - 48, 40)
        canvas.setFillColor(muted)
        canvas.setFont("Helvetica", 8)
        canvas.drawString(48, 27, number)
        page_label = f"{translate('Page')} {page.page}"
        if rtl:
            canvas.setFont("ToolkitRTL", 8)
            page_label = get_display(arabic_reshaper.reshape(page_label), base_dir="R")
        canvas.drawRightString(A4[0] - 48, 27, page_label)

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    if invoice.attachments:
        from pypdf import PdfWriter
        writer = PdfWriter(clone_from=io.BytesIO(out.getvalue()))
        for attachment in invoice.attachments:
            writer.add_attachment(attachment["name"], base64.b64decode(attachment["data"], validate=True))
        out = io.BytesIO()
        writer.write(out)
    return f"{invoice.kind.lower().replace(' ', '-')}-{number}.pdf", out.getvalue()
