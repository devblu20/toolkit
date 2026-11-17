export type Fields = Record<string, string>;
export const kinds = ["Invoice", "Tax Invoice", "Proforma Invoice", "Bill of Supply", "Credit Note", "Debit Note", "Quote"] as const;
export type Kind = typeof kinds[number];
export const countries = ["United States", "United Kingdom", "United Arab Emirates", "Canada", "Australia", "India", "Austria", "Belgium", "Bulgaria", "China", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece", "Hungary", "Ireland", "Italy", "Japan", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "New Zealand", "Poland", "Portugal", "Romania", "Singapore", "Slovakia", "Slovenia", "Spain", "Sweden", "Switzerland", "Other"];
export const methods = ["Bank Transfer", "Credit Card", "Debit Card", "Cash", "PayPal", "Stripe", "UPI", "Other / Custom"];
const euroCountries = ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden"];
export const units = ["Pieces", "Units", "Hours", "Days", "Kg", "Litres", "Metres", "Services", "Shipments", "Months", "Years", "Other"];
export const dialingCodes = ["+1", "+7", "+20", "+27", "+30", "+31", "+32", "+33", "+34", "+36", "+39", "+40", "+41", "+43", "+44", "+45", "+46", "+47", "+48", "+49", "+52", "+55", "+60", "+61", "+62", "+63", "+64", "+65", "+66", "+81", "+82", "+84", "+86", "+90", "+91", "+92", "+94", "+351", "+353", "+358", "+420", "+852", "+966", "+971", "Other"];

export function taxIds(country: string) {
  if (country === "India") return ["GSTIN", "PAN", "TIN"];
  if (country === "United States") return ["EIN", "TIN"];
  if (country === "United Kingdom") return ["VAT", "UTR", "TIN"];
  if (country === "Australia") return ["ABN", "GST", "TIN"];
  if (country === "United Arab Emirates") return ["TRN", "VAT", "TIN"];
  if (country === "Canada" || country === "New Zealand" || country === "Singapore") return ["GST", "TIN"];
  return ["VAT", "TIN"];
}

export function addressLabel(country: string, label: string) {
  if (label === "Postal / ZIP code") return country === "United States" ? "ZIP code" :
    country === "United Kingdom" || country === "Australia" ? "Postcode" : country === "India" ? "PIN code" : "Postal code";
  if (label === "State / Province / Region") {
    if (["United States", "Australia", "India"].includes(country)) return "State / Territory";
    if (country === "Canada") return "Province / Territory";
    if (country === "United Arab Emirates") return "Emirate";
  }
  return label;
}

export function bankFields(fields: Fields) {
  const country = fields["seller.Country"], method = fields["payment.Payment method"];
  const legacy = fields["bank.Account number / IBAN"];
  if (method === "UPI") return country === "India" ? ["UPI ID"] : [];
  if (method && method !== "Bank Transfer") return [];
  const iban = euroCountries.includes(country) || ["United Kingdom", "United Arab Emirates", "Switzerland"].includes(country);
  return [
    "Bank name", "Account holder name", "Account number", ...(iban || !country || country === "Other" ? ["IBAN"] : []),
    ...(legacy && !fields["bank.Account number"] && !fields["bank.IBAN"] ? ["Account number / IBAN"] : []),
    "SWIFT / BIC", ...(["United States", "Canada", "Australia"].includes(country) ? ["Routing number"] : []),
    ...(country === "United Kingdom" ? ["Sort code"] : []), "Bank branch", "Bank address",
    ...(country === "India" && !method ? ["UPI ID"] : []),
  ];
}

export function taxIdLabel(type: string) {
  return type === "VAT" ? "VAT registration number" : type === "TIN" ? "Tax identification number (TIN)" : type || "Tax identification number";
}

export function currencyDigits(code: string) {
  return " BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF ".includes(` ${code} `) ? 0 :
    " BHD IQD JOD KWD LYD OMR TND ".includes(` ${code} `) ? 3 : ["CLF", "UYW"].includes(code) ? 4 : 2;
}

export function localeFormats(fields: Fields) {
  const country = fields["seller.Country"];
  const language = fields.language;
  const localNumberFormat = country === "India" ? "en-IN" :
    country === "Germany" || language === "de" ? "de" :
    country === "France" || language === "fr" ? "fr" :
    country === "Spain" || language === "es" ? "es" : "en";
  return {
    date_format: !fields.date_format || fields.date_format === "Auto"
      ? country === "United States" || (!country && language === "en") ? "MDY" :
        country === "Japan" || country === "China" ? "ISO" : "DMY"
      : fields.date_format,
    number_format: !fields.number_format || fields.number_format === "Auto" ? localNumberFormat : fields.number_format,
  };
}
export const identity = {
  business: ["Trading name", "Business email", "Business phone", "Website", "Business type", "Business registration number", "Tax registration type", "Tax identification number", "PAN"],
  customer: ["Customer type", "Company name", "Contact person", "Customer email", "Customer phone", "Website", "Tax identification type", "Tax identification number", "Customer ID", "Customer reference number", "Place of supply"],
};
export const delivery = ["Shipping method", "Delivery date", "Dispatch date", "Delivery terms", "Incoterms", "Tracking number", "Transporter details", "Vehicle number", "E-way bill number", "Customer purchase order reference", "Project name", "Contract reference"];
export const quoteFields = ["Estimated delivery date", "Project / job title", "Scope of work", "Deliverables", "Payment schedule", "Advance payment requirement", "Acceptance instructions", "Authorized customer name"];
export const payments = ["Payment status", "Payment method", "Payment date", "Payment reference", "Payment terms", "Payment instructions", "Payment link", "Late payment terms"];
export function paymentStatus(fields: Fields, totals: { total: number; paid: number; balance: number }) {
  if (fields["payment.Payment status"] && fields["payment.Payment status"] !== "Auto") return fields["payment.Payment status"];
  if (totals.balance === 0 && (totals.total > 0 || totals.paid > 0)) return "Paid";
  return totals.paid > 0 ? "Partially Paid" : "Unpaid";
}
export const addressFields = ["Address line 1", "Address line 2", "City", "State / Province / Region", "Postal / ZIP code", "Country"];
export const cents = (text: string | undefined) => Math.round((Number(text) || 0) * 100);
export type Item = Fields & { id: string; description: string; quantity: string; rate: string };
export type Payment = { id: string; amount: string; date: string; method: string; reference: string };
export type Pair = { id: string; label: string; value: string };
export type Draft = { fields: Fields; items: Item[]; records: Payment[]; custom: Pair[]; artwork: Fields; attachments: {name: string; data: string}[] };
export type Saved = { id: string; label: string; draft: Draft };

export function calculate(fields: Fields, items: Item[], records: Payment[]) {
  const scale = 10 ** currencyDigits(fields.currency || "USD");
  const minor = (value?: string) => {
    const number = Number(value) || 0;
    return Math.sign(number) * Math.round(Math.abs(number) * scale);
  };
  const gross = items.map((item) => Math.round(cents(item.quantity) * minor(item.rate) / 100));
  const discount = (base: number, mode: string, value: string) => Math.min(base, mode === "Fixed" ? minor(value) : Math.round(base * cents(value) / 10000));
  const itemDiscount = items.map((item, index) => discount(gross[index], item.discount_type, item.discount));
  const bases = gross.map((value, index) => value - itemDiscount[index]);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const baseTotal = sum(bases);
  const overall = discount(baseTotal, fields.discount_type, fields.discount);
  const enabled = fields.tax_system !== "No Tax" && fields.exempt !== "yes" && fields.kind !== "Bill of Supply";
  const reverse = enabled && fields.reverse_charge === "yes" && ["VAT", "GST", "Custom Tax"].includes(fields.tax_system);
  const inclusive = fields.inclusive === "yes" && !reverse;
  const secondaryRate = ["Sales Tax", "Custom Tax"].includes(fields.tax_system) ? cents(fields.secondary_tax_rate) : 0;
  const taxes: Record<string, number> = Object.create(null);
  const taxFor = (base: number, rate: number, name: string) => {
    const combined = rate + secondaryRate;
    if (!enabled || reverse || !combined) return 0;
    const divisor = 10000 + (inclusive ? combined : 0);
    const tax = Math.round(base * combined / divisor);
    const gst = fields["seller.Country"] === "India" ? fields.gst_mode : "GST";
    const components = fields.tax_system === "GST" ? (gst || "GST").split(" + ") : [name || fields.tax_name || fields.tax_system];
    components.forEach((component, index) => {
      const half = Math.round(tax / 2);
      const share = secondaryRate ? Math.round(base * rate / divisor) : components.length === 1 ? tax : index === 0 ? half : tax - half;
      if (!secondaryRate || rate) taxes[component] = (taxes[component] || 0) + share;
    });
    if (secondaryRate) {
      const name = fields.secondary_tax_name || "Local tax";
      taxes[name] = (taxes[name] || 0) + tax - Math.round(base * rate / divisor);
    }
    return tax;
  };
  let running = 0;
  let allocated = 0;
  let taxable = 0;
  const lines = bases.map((base, index) => {
    running += base;
    const cumulative = baseTotal > 0 && Number.isSafeInteger(overall) && Number.isSafeInteger(running) && Number.isSafeInteger(baseTotal)
      ? Number((BigInt(2) * BigInt(overall) * BigInt(running) + BigInt(baseTotal)) / (BigInt(2) * BigInt(baseTotal)))
      : 0;
    const discounted = base - (cumulative - allocated);
    allocated = cumulative;
    const rate = cents(items[index].tax_rate || fields.tax);
    const tax = taxFor(discounted, rate, items[index].tax_name);
    const net = discounted - (inclusive ? tax : 0);
    if (enabled && (rate || secondaryRate)) taxable += net;
    return { tax, net, total: net + tax };
  });
  const charges = sum([minor(fields.shipping), minor(fields.handling), minor(fields.fees)]);
  const chargeTax = fields.charges_taxable === "yes" ? taxFor(charges, cents(fields.tax), "") : 0;
  const chargeNet = charges - (inclusive ? chargeTax : 0);
  const total = sum(lines.map((line) => line.total)) + chargeNet + chargeTax + minor(fields.adjustment) + minor(fields.round_off);
  const paid = minor(fields.paid) + sum(records.map((record) => minor(record.amount)));
  return { lines, subtotal: sum(gross), itemDiscount: sum(itemDiscount), overall, charges, taxes, tax: sum(Object.values(taxes)),
    taxable: taxable + (enabled && fields.charges_taxable === "yes" && (cents(fields.tax) || secondaryRate) ? chargeNet : 0),
    total, paid, balance: Math.max(0, total - paid), minor, scale };
}

export function documentPayload(draft: Draft, issuing = false) {
  const { fields: f, items, records, custom, artwork, attachments } = draft;
  const quote = f.kind === "Quote";
  const india = f["seller.Country"] === "India";
  const savedStatus = f["document.Document status"];
  const status = quote ? (savedStatus && savedStatus !== "Draft" ? savedStatus : "Created") : "Issued";
  const address = (key: string) => {
    const get = (field: string) => f[`${key}.${field}`];
    const country = get("Country") === "Other" ? get("Other country") : get("Country");
    const city = get("City"), region = get("State / Province / Region"), postal = get("Postal / ZIP code");
    const location = euroCountries.includes(country) || country === "Switzerland"
      ? [[postal, city].filter(Boolean).join(" "), region]
      : country === "United Kingdom" ? [city, region, postal]
      : country === "Japan" ? [postal, [region, city].filter(Boolean).join(" ")]
      : [[city, region].filter(Boolean).join(", ") + (postal ? ` ${postal}` : "")];
    return [get("Address line 1"), get("Address line 2"), ...location, country].map((value) => value?.trim()).filter(Boolean).join("\n");
  };
  const visible = (prefix: string, labels: string[]) => Object.fromEntries(labels
    .filter((label) => f[`${prefix}.${label}`]?.trim() && f[`hide.${prefix}.${label}`] !== "yes")
    .map((label) => [label, f[`${prefix}.${label}`].trim()]));
  const party = (key: "business" | "customer", country: string) => {
    const typeKey = key === "business" ? "Tax registration type" : "Tax identification type";
    const phone = key === "business" ? "Business phone" : "Customer phone";
    const result = visible(key, identity[key].filter((label) => ![typeKey, "Tax identification number", "PAN"].includes(label)));
    const type = f[`${key}.${typeKey}`];
    const ids = taxIds(country);
    for (const entry of ids) {
      const label = taxIdLabel(entry);
      const stored = f[`${key}.id.${entry}`];
      const legacy = type === entry || (type === "GST" && entry === "GSTIN") ? f[`${key}.Tax identification number`] : "";
      const value = stored ?? (entry === "PAN" ? f[`${key}.PAN`] ?? legacy : legacy);
      const hidden = f[`hide.${key}.id.${entry}`] ?? (stored === undefined
        ? f[`hide.${key}.${entry === "PAN" ? "PAN" : "Tax identification number"}`] : "");
      if (value?.trim() && hidden !== "yes") {
        result[label] = value.trim();
      }
    }
    if (type && !ids.includes(type) && !(type === "GST" && ids.includes("GSTIN")) &&
        f[`${key}.Tax identification number`] && f[`hide.${key}.Tax identification number`] !== "yes") {
      result[taxIdLabel(type)] = f[`${key}.Tax identification number`].trim();
    }
    if (!type && f[`${key}.Tax identification number`]?.trim() && f[`hide.${key}.Tax identification number`] !== "yes") {
      result["Tax identification number"] = f[`${key}.Tax identification number`].trim();
    }
    const dial = f[`${key}.dial`] === "Other" ? f[`${key}.dial_custom`] : f[`${key}.dial`];
    if (result[phone] && !result[phone].startsWith("+") && dial) result[phone] = `${dial} ${result[phone]}`;
    return result;
  };
  const sections: Record<string, Fields> = {
    Business: party("business", f["seller.Country"]),
    Customer: party("customer", f["billing.Country"]),
    Payment: {
      ...visible("payment", [
        ...(quote ? ["Payment terms", "Payment instructions", "Payment method", "Payment link"] : payments.filter((label) => label !== "Payment status")),
        ...(f["payment.Payment method"] === "Other / Custom" ? ["Custom payment method"] : []),
      ]),
      ...(!quote && issuing && f["hide.payment.Payment status"] !== "yes"
        ? { "Payment status": paymentStatus(f, calculate(f, items, records)) } : {}),
      ...visible("bank", bankFields(f)),
    },
    Delivery: visible("delivery", delivery.filter((key) => india || !["Vehicle number", "E-way bill number"].includes(key))),
    "Custom fields": f.hide_custom === "yes" ? {} : Object.fromEntries(custom.filter((row) => row.label.trim() && row.value.trim()).map((row) => [row.label, row.value])),
    "Document details": {
      ...visible("document", ["Purchase order number", ...(f.exempt === "yes" ? ["Tax exemption reason"] : []), "Terms and conditions"]),
      ...(issuing && f["hide.document.Document status"] !== "yes" ? { "Document status": status } : {}),
    },
  };
  if (quote) sections["Quotation details"] = visible("quote", quoteFields);
  return {
    kind: f.kind, numbering: f.numbering, prefix: f.prefix || "", manual_number: f.manual_number || "",
    issued: f.issued, deadline: quote || ["Invoice", "Tax Invoice"].includes(f.kind) ? f.deadline || null : null,
    sender: f.sender, customer: f.customer, sender_address: address("seller"), customer_address: address("billing"),
    shipping_address: f.same_shipping === "yes" ? address("billing") : address("shipping"),
    reference: f.reference || "", currency: f.currency, reporting_currency: f.reporting_currency || "",
    exchange_rate: f.reporting_currency ? f.exchange_rate || null : null,
    language: f.language, ...localeFormats(f), notes: f.notes || "",
    labels: Object.fromEntries(["title", "description", "payment", "total"].filter((key) => f[`label.${key}`]?.trim()).map((key) => [key, f[`label.${key}`].trim()])),
    currency_display: f.currency_display || "Code",
    tax_system: f.tax_system, tax_name: f.tax_name || "", gst_mode: india ? f.gst_mode || "GST" : "GST", tax: f.tax || "0",
    secondary_tax_name: f.secondary_tax_name || "", secondary_tax_rate: f.secondary_tax_rate || "0",
    inclusive: f.inclusive === "yes", exempt: f.exempt === "yes", charges_taxable: f.charges_taxable === "yes",
    reverse_charge: f.reverse_charge === "yes", reverse_charge_note: f.reverse_charge_note || "",
    discount_type: f.discount_type, discount: f.discount || "0", shipping: f.shipping || "0", handling: f.handling || "0",
    fees: f.fees || "0", adjustment: f.adjustment || "0", round_off: f.round_off || "0", paid: quote ? "0" : f.paid || "0",
    payments: quote ? [] : records.filter((record) => Number(record.amount) > 0).map(({ amount, date, method, reference }) => ({ amount, date: date || null, method, reference })),
    sections, items: items.map(({ id: _id, ...item }) => ({
      ...item, description: item.description.trim() || item.name?.trim(), code: india ? item.code : "",
      unit: item.unit === "Other" ? item.custom_unit || "" : item.unit,
      discount_type: item.discount_type || "Percent", discount: item.discount || "0", tax_rate: item.tax_rate || null,
    })), attachments: f.hide_attachments === "yes" ? [] : attachments,
    logo: artwork.logo || "", signature: artwork.signature || "", stamp: artwork.stamp || "",
    payment_qr: artwork.payment_qr || "", approval_signature: quote ? artwork.approval_signature || "" : "",
  };
}
