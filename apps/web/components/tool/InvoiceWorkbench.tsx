"use client";

import { Children, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { apiEnabled, apiJson } from "@/lib/api";
import {
  addressFields, addressLabel, bankFields, calculate, countries, currencyDigits, delivery, dialingCodes,
  documentPayload, identity, kinds, localeFormats, methods, payments, paymentStatus, quoteFields, taxIdLabel, taxIds, units,
  type Draft, type Fields, type Item, type Kind, type Saved,
} from "./invoiceFields";

const storageKey = "toolkit.invoice.draft.v2";
const customerKey = "toolkit.invoice.customers.v2";
const quoteKey = "toolkit.invoice.quotes.v2";
const defaults: Fields = {
  kind: "Invoice", numbering: "Automatic", currency: "USD", language: "en", date_format: "Auto", currency_display: "Symbol",
  number_format: "Auto", tax_system: "No Tax", gst_mode: "GST", discount_type: "Percent",
};
const emptyItem = (id: string): Item => ({ id, description: "", quantity: "1", rate: "", discount_type: "Percent" });
const initial: Draft = { fields: defaults, items: [emptyItem("initial")], records: [], custom: [], artwork: {}, attachments: [] };
const currencies = Intl.supportedValuesOf("currency");
const id = () => crypto.randomUUID();
type Run = { id: string; status: string; error?: string; result?: { file_id: string; number: string } };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <details className="rounded-xl border border-border p-4">
    <summary className="cursor-pointer font-semibold">{title}</summary>
    <div className="mt-4 space-y-4">{children}</div>
  </details>;
}

function Field({ label, value, set, type = "text", choices, required, maxLength = 1200, min = "0", max, step = "0.01", multiline, labels }: {
  label: string; value?: string; set: (value: string) => void; type?: string; choices?: readonly string[];
  required?: boolean; maxLength?: number; min?: string; max?: string; step?: string; multiline?: boolean;
  labels?: Record<string, string>;
}) {
  const props = { className: "field", value: value ?? "", required };
  return <label className="block min-w-0">
    <span className="field-label">{label}</span>
    {choices ? <select {...props} onChange={(event) => set(event.target.value)}>
      <option value="">Select…</option>
      {choices.map((option) => <option key={option} value={option}>{labels?.[option] ?? (option === "Quote" ? "Quotation" : option)}</option>)}
    </select> : multiline ? <textarea {...props} rows={2} maxLength={maxLength} onChange={(event) => set(event.target.value)} />
      : <input {...props} type={type} min={min} max={max} step={step} maxLength={maxLength} onChange={(event) => set(event.target.value)} />}
  </label>;
}

function CurrencyPicker({ label, value, set, optional = false }: {
  label: string; value: string; set: (value: string) => void; optional?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const pickerId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const names = new Intl.DisplayNames("en", { type: "currency" });
  const matches = open ? currencies.filter((code) =>
    `${code} ${names.of(code)}`.toLowerCase().includes(query.trim().toLowerCase())) : [];
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function select(code: string) {
    set(code);
    close();
  }

  return <div className="min-w-0">
    <span id={`${pickerId}-label`} className="field-label">{label}</span>
    <button ref={trigger} type="button" className="field text-left" aria-labelledby={`${pickerId}-label ${pickerId}-value`}
      aria-expanded={open} aria-controls={`${pickerId}-options`} onClick={() => { setOpen(!open); setQuery(""); }}>
      <span id={`${pickerId}-value`}>{value || "Select currency"}</span><span className="float-right" aria-hidden="true">▾</span>
    </button>
    {open && <div id={`${pickerId}-options`} className="mt-2 space-y-2 rounded-xl border border-border p-2"
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); close(); } }}>
      <input type="search" autoFocus className="field" aria-label={`Search ${label.toLowerCase()}`}
        placeholder="Search by code or name" value={query} onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          const exact = matches.find((code) => code.toLowerCase() === query.trim().toLowerCase());
          if (exact) select(exact);
          else if (matches.length === 1) select(matches[0]);
        }} />
      <div className="max-h-44 overflow-auto">
        {optional && <button type="button" className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-canvas" onClick={() => select("")}>None</button>}
        {matches.map((code) => <button key={code} type="button"
          className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-canvas" aria-pressed={code === value}
          onClick={() => select(code)}>
          {code} · {names.of(code)}
        </button>)}
        {!matches.length && <p className="muted px-2 text-sm" role="status">No matching currencies.</p>}
      </div>
    </div>}
  </div>;
}

function Check({ label, checked, set }: { label: string; checked: boolean; set: (value: boolean) => void }) {
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checked} onChange={(event) => set(event.target.checked)} />{label}</label>;
}

async function encode(file: File, max: number, accepted: string[]) {
  if (!accepted.includes(file.type) || file.size > max * 1024) {
    throw new Error(`Choose ${accepted.includes("application/pdf") ? "a PDF" : "a PNG or JPEG image"} up to ${max} KB.`);
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

export function InvoiceWorkbench() {
  const [draft, setDraft] = useState<Draft>(initial);
  const [customers, setCustomers] = useState<Saved[]>([]);
  const [quotes, setQuotes] = useState<Saved[]>([]);
  const [numbers, setNumbers] = useState<Partial<Record<Kind, string>>>({});
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<Run["result"]>();
  const [preview, setPreview] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [selectedQuote, setSelectedQuote] = useState("");
  const { fields, items, records, artwork, attachments, custom } = draft;
  const kind = (fields.kind || "Invoice") as Kind;
  const prefix = fields.prefix?.trim() || "";
  const quote = kind === "Quote";
  const india = fields["seller.Country"] === "India";
  const taxesEnabled = fields.tax_system !== "No Tax" && fields.exempt !== "yes" && kind !== "Bill of Supply";
  const totals = calculate(fields, items, records);
  const currencyFormatter = new Intl.NumberFormat(localeFormats(fields).number_format, {
    style: "currency", currency: /^[A-Z]{3}$/.test(fields.currency) ? fields.currency : "USD",
    currencyDisplay: fields.currency_display === "Symbol" ? "symbol" : "code",
    minimumFractionDigits: currencyDigits(fields.currency), maximumFractionDigits: currencyDigits(fields.currency),
  });
  const money = (amount: number) => currencyFormatter.format(amount / totals.scale);
  const packed = JSON.stringify(documentPayload(draft));
  const canPreview = Boolean(fields.sender?.trim() && fields.customer?.trim() && fields.issued && items.every(
    (item) => (item.name?.trim() || item.description.trim()) && Number(item.quantity) > 0 && item.rate !== "",
  ) && (fields.numbering !== "Manual" || fields.manual_number));

  useEffect(() => {
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
    setDraft((current) => current === initial ? { ...current, fields: { ...current.fields, issued: today } } : current);
    try {
      setCustomers(JSON.parse(localStorage.getItem(customerKey) || "[]"));
      setQuotes(JSON.parse(localStorage.getItem(quoteKey) || "[]"));
    } catch { /* Existing browser data may be unavailable. */ }
  }, []);

  useEffect(() => {
    if (!apiEnabled || busy) return;
    const controller = new AbortController();
    const query = prefix ? `?prefix=${encodeURIComponent(prefix)}` : "";
    setNumbers({});
    apiJson<Partial<Record<Kind, string>>>(`/tools/invoice-maker/next-numbers${query}`, { cache: "no-store", signal: controller.signal })
      .then(setNumbers).catch(() => {});
    return () => controller.abort();
  }, [kind, busy, prefix]);

  useEffect(() => {
    if (!apiEnabled || !canPreview || busy || reading) {
      setPreview("");
      setPreviewError("");
      return;
    }
    const controller = new AbortController();
    setPreview("");
    setPreviewError("");
    let url = "";
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/tools/invoice-maker/preview", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ details: packed }),
        });
        if (!response.ok) throw new Error((await response.json()).error || "Preview is unavailable.");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview(url);
        setPreviewError("");
      } catch (cause) {
        if (!controller.signal.aborted) {
          setPreview("");
          setPreviewError(cause instanceof Error ? cause.message : "Preview is unavailable.");
        }
      }
    }, 700);
    return () => { window.clearTimeout(timer); controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [packed, canPreview, busy, reading]);

  function update(change: (current: Draft) => Draft) {
    setDraft(change);
    setResult(undefined);
  }
  const put = (key: string, value: string) => update((current) => ({ ...current, fields: { ...current.fields, [key]: value } }));
  const field = (key: string, label = key, props: Partial<Parameters<typeof Field>[0]> = {}) =>
    <Field key={key} label={label} value={fields[key]} set={(value) => put(key, value)} {...props} />;
  const flag = (key: string, label: string) => <Check label={label} checked={fields[key] === "yes"} set={(value) => put(key, value ? "yes" : "")} />;
  const grid = (children: ReactNode) => <div className="grid gap-4 sm:grid-cols-2">{Children.toArray(children)}</div>;
  const moneyStep = String(1 / totals.scale);
  const numeric = (key: string, label: string, min = "0", max = "100000000", step = moneyStep) =>
    field(key, label, { type: "number", min, max, step });
  const optional = (prefix: string, labels: string[]) => grid(labels.map((label) => {
    const key = `${prefix}.${label}`;
    const choices = label === "Customer type" ? ["Individual", "Business"] : label.includes("identification type") || label === "Tax registration type"
      ? ["VAT", "GST", "GSTIN", "TIN", "EIN", "Other"] : label === "Payment method" ? methods.filter((method) => india || method !== "UPI")
      : undefined;
    return <div key={key} className="space-y-1">{field(key, label, {
      choices, type: label.endsWith("date") ? "date" : label.endsWith("email") ? "email" : label.endsWith("phone") ? "tel" : "text",
      multiline: /terms|instructions|work|deliverables|schedule/i.test(label),
    })}{fields[key] && flag(`hide.${key}`, "Hide on PDF")}</div>;
  }));
  const address = (prefix: string, hasCountry = false) => grid([
    ...addressFields.filter((label) => !hasCountry || label !== "Country").map((label) => field(`${prefix}.${label}`,
      addressLabel(fields[`${prefix}.Country`], label), { choices: label === "Country" ? countries : undefined, maxLength: 100 })),
    fields[`${prefix}.Country`] === "Other" && field(`${prefix}.Other country`, "Country name", { maxLength: 60 }),
  ]);
  const partyIds = (key: "business" | "customer", country: string) => {
    const typeKey = key === "business" ? "Tax registration type" : "Tax identification type";
    const ids = taxIds(country);
    return grid(ids.map((type) => {
      const name = `${key}.id.${type}`;
      const legacyType = fields[`${key}.${typeKey}`];
      const legacy = legacyType === type || (legacyType === "GST" && type === "GSTIN")
        ? fields[`${key}.Tax identification number`] : type === "PAN" ? fields[`${key}.PAN`] : "";
      const value = fields[name] ?? legacy;
      const hidden = fields[`hide.${name}`] ?? (fields[name] === undefined
        ? fields[`hide.${key}.${type === "PAN" ? "PAN" : "Tax identification number"}`] : "");
      return <div key={name} className="space-y-1">
        {field(name, taxIdLabel(type), { value, maxLength: 80, set: (next) => update((current) => ({
          ...current, fields: { ...current.fields, [name]: next, [`hide.${name}`]: hidden || "" },
        })) })}
        {value && <Check label="Hide on PDF" checked={hidden === "yes"} set={(next) => put(`hide.${name}`, next ? "yes" : "")} />}
      </div>;
    }));
  };
  const phone = (key: string, label: string) => {
    const name = `${key}.${label}`;
    return <fieldset className="min-w-0 space-y-2">
      <legend className="font-semibold text-sm">{label}</legend>
      <div className="grid grid-cols-[minmax(5rem,auto)_minmax(0,1fr)] items-end gap-2">
        {field(`${key}.dial`, "Calling code", { choices: dialingCodes })}
        {field(name, "Phone number", { type: "tel", maxLength: 80 })}
      </div>
      {fields[`${key}.dial`] === "Other" && field(`${key}.dial_custom`, "Custom calling code", { type: "tel", maxLength: 6 })}
      {fields[name] && flag(`hide.${name}`, "Hide on PDF")}
    </fieldset>;
  };

  const fileField = (key: string, label: string) => (
    <div className="space-y-2" key={key}>
      <label><span className="field-label">{label}</span>
        <input className="field" type="file" accept="image/png,image/jpeg" onChange={async (event) => {
          const input = event.currentTarget, file = input.files?.[0];
          input.value = "";
          if (!file) return;
          setReading((value) => value + 1);
          try {
            const data = await encode(file, 512, ["image/png", "image/jpeg"]);
            update((current) => ({ ...current, artwork: { ...current.artwork, [key]: data, [key + "Name"]: file.name } }));
            setError("");
          } catch (cause) { setError((cause as Error).message); }
          finally { setReading((value) => value - 1); }
        }} />
      </label>
      {artwork[key] && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>{artwork[key + "Name"] || "Image attached"}</span>
        <button className="text-link" type="button" onClick={() => update((current) => ({ ...current, artwork: { ...current.artwork, [key]: "" } }))}>Remove</button>
      </div>}
    </div>
  );
  function save(key: string, data: unknown, message: string) {
    try { localStorage.setItem(key, JSON.stringify(data)); setNotice(message); setError(""); return true; }
    catch { setError("Browser storage is full or unavailable. Try removing large attachments."); return false; }
  }
  function loadDraft() {
    try {
      const data = localStorage.getItem(storageKey);
      if (data) { update(() => JSON.parse(data)); setNotice("Draft restored."); }
      else setNotice("No draft saved in this browser yet.");
    } catch { setError("Could not restore the saved draft."); }
  }
  function saveCustomer() {
    if (!fields.customer?.trim()) { setError("Enter a customer name first."); return; }
    const customerFields = Object.fromEntries(Object.entries(fields).filter(([key]) =>
      /^(customer($|\.)|billing\.|shipping\.|same_shipping$|hide\.customer\.)/.test(key)));
    const customer = { id: id(), label: fields.customer, draft: { ...initial, fields: customerFields } };
    const list = [...customers.filter((entry) => entry.label !== customer.label), customer];
    if (save(customerKey, list, "Customer saved in this browser.")) setCustomers(list);
  }
  function loadCustomer(value: string) {
    const customer = customers.find((entry) => entry.id === value);
    if (!customer) return;
    update((current) => ({ ...current, fields: {
      ...Object.fromEntries(Object.entries(current.fields).filter(([key]) => !/^(customer($|\.)|billing\.|shipping\.|same_shipping$|hide\.customer\.)/.test(key))),
      ...customer.draft.fields,
    } }));
  }
  function saveQuote(next = draft) {
    const quoteId = selectedQuote || id();
    const entry = { id: quoteId, label: next.fields.customer || "Untitled quotation", draft: next };
    const list = [...quotes.filter((saved) => saved.id !== quoteId), entry];
    if (!save(quoteKey, list, "Quotation saved in this browser.")) return false;
    setQuotes(list);
    setSelectedQuote(quoteId);
    return true;
  }
  function convertQuote() {
    if (fields["document.Document status"] !== "Accepted") return;
    if (!saveQuote()) return;
    update((current) => ({
      ...current, records: [], artwork: { ...current.artwork, approval_signature: "", approval_signatureName: "" },
      fields: { ...current.fields, kind: "Invoice", numbering: "Automatic", prefix: "", manual_number: "",
        deadline: "", invoice_deadline: "", quote_deadline: "", paid: "", "document.Document status": "Draft" },
    }));
    setSelectedQuote("");
    setNotice("Quotation copied into a new invoice.");
  }
  async function share() {
    if (!result) return;
    try {
      const response = await fetch(`/api/files/${result.file_id}/download`);
      if (!response.ok) throw new Error("Create a fresh quotation PDF to share it.");
      const file = new File([await response.blob()], `quote-${result.number}.pdf`, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url; link.download = file.name; link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setNotice("The PDF was downloaded and is ready to attach to a message.");
      }
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setError((cause as Error).message);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiEnabled || busy || reading) return;
    setBusy(true); setError(""); setResult(undefined);
    try {
      let run = await apiJson<Run>("/tools/invoice-maker/run", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputs: { details: JSON.stringify(documentPayload(draft, true)) } }),
      });
      for (let attempt = 0; run.status === "queued" || run.status === "running"; attempt++) {
        if (attempt >= 300) throw new Error("The export is still processing. Check Recent results.");
        await new Promise((resolve) => setTimeout(resolve, 1000));
        run = await apiJson<Run>(`/runs/${run.id}`);
      }
      if (run.status !== "done" || !run.result) throw new Error(run.error || "Could not create the PDF.");
      if (quote && (!fields["document.Document status"] || fields["document.Document status"] === "Draft")) {
        setDraft((current) => ({ ...current, fields: { ...current.fields, "document.Document status": "Created" } }));
      }
      setResult(run.result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create the PDF."); }
    finally { setBusy(false); }
  }

  const number = numbers[kind];
  const totalsRows: [string, number][] = [
    ["Subtotal", totals.subtotal], ["Item discounts", -totals.itemDiscount], ["Overall discount", -totals.overall],
    ["Shipping charges", totals.minor(fields.shipping)],
    ["Additional charges", totals.charges - totals.minor(fields.shipping)],
    ["Taxable amount", totals.taxable], ...Object.entries(totals.taxes),
    ["Other adjustments", totals.minor(fields.adjustment)],
    ["Round-off adjustment", totals.minor(fields.round_off)],
  ];
  return <form className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]" onSubmit={submit}
    onInvalidCapture={(event) => {
      if (!(event.target instanceof HTMLElement)) return;
      for (let section = event.target.closest("details"); section; section = section.parentElement?.closest("details") ?? null) {
        section.open = true;
      }
    }}>
    <fieldset className="card work-card min-w-0 space-y-6" disabled={busy}>
      <section className="space-y-4">
        <h2>Document Settings</h2>
        {grid([
          field("kind", "Document type", { choices: kinds, required: true, set: (value) => update((current) => {
            const fields = current.fields;
            if ((fields.kind === "Quote") === (value === "Quote")) return { ...current, fields: { ...fields, kind: value } };
            const previous = fields.kind === "Quote" ? "quote_deadline" : "invoice_deadline";
            const next = value === "Quote" ? "quote_deadline" : "invoice_deadline";
            return { ...current, fields: { ...fields, kind: value, [previous]: fields.deadline || "", deadline: fields[next] || "" } };
          }) }),
          fields.numbering === "Manual" ? field("manual_number", "Document number", { maxLength: 40, required: true }) :
            <div key="next"><span className="field-label">Next {quote ? "quote" : kind.toLowerCase()} number</span>
              <p className="field flex items-center font-semibold tabular-nums" aria-live="polite">{number || "—"}</p>
              <p className="muted mt-1 text-xs">Assigned when you create the PDF.</p>
            </div>,
          field("issued", quote ? "Quote date" : "Issue date", { type: "date", required: true }),
          (quote || kind === "Invoice" || kind === "Tax Invoice") && field("deadline", quote ? "Valid until" : "Due date", { type: "date" }),
          <CurrencyPicker key="currency" label="Currency" value={fields.currency} set={(value) => put("currency", value)} />,
          field("language", "PDF language", { choices: ["en", "fr", "de", "es", "ar"], required: true,
            labels: { en: "English", fr: "French", de: "German", es: "Spanish", ar: "Arabic" } }),
        ])}
        <Section title="Order references">
          {grid([
            field("document.Purchase order number", "Purchase order number", { maxLength: 100 }),
            field("reference", "Order / reference number", { maxLength: 60 }),
          ])}
        </Section>
      </section>
      <section className="space-y-4">
        <h2>Business Information</h2>
        {grid([field("sender", "Business / legal name", { required: true, maxLength: 120 }),
          field("seller.Country", "Business country", { choices: countries })])}
        <h3>Business address</h3>
        {address("seller", true)}
        <Section title="Business contact and registration">
          {optional("business", identity.business.filter((label) => !["Business phone", "Tax registration type", "Tax identification number", "PAN"].includes(label)))}
          {phone("business", "Business phone")}{partyIds("business", fields["seller.Country"])}
        </Section>
        <Section title="Business branding">{grid([fileField("logo", "Business logo"), fileField("signature", "Signature (optional)"), fileField("stamp", "Company stamp (optional)")])}
          <p className="muted text-xs">PNG or JPEG, up to 512 KB per image.</p>
        </Section>
      </section>
      <section className="space-y-4">
        <h2>Customer Information</h2>
        {grid([field("customer", "Customer name", { required: true, maxLength: 120 }),
          <label key="saved"><span className="field-label">Saved customer</span><select className="field" value="" onChange={(event) => loadCustomer(event.target.value)}>
            <option value="">New customer</option>{customers.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select></label>])}
        <h3>Billing address</h3>
        {address("billing")}
        <Section title="Customer contact and references">
          {optional("customer", identity.customer.filter((key) => !["Customer phone", "Tax identification type", "Tax identification number"].includes(key) &&
            (key !== "Place of supply" || india || fields.tax_system === "GST")))}
          {phone("customer", "Customer phone")}{partyIds("customer", fields["billing.Country"])}
        </Section>
        <Section title="Shipping address">
          {flag("same_shipping", "Same as billing address")}
          {fields.same_shipping !== "yes" && address("shipping")}
        </Section>
        <button className="btn btn-secondary" type="button" onClick={saveCustomer}>Save customer</button>
      </section>
      <section className="space-y-4">
        <h2>Products &amp; Services</h2>
        {items.map((item, index) => {
          const itemField = (key: string, label: string, props: Partial<Parameters<typeof Field>[0]> = {}) =>
            <Field key={key} label={label} value={item[key]} {...props} set={(value) => update((current) => ({
              ...current, items: current.items.map((entry) => entry.id === item.id ? { ...entry, [key]: value } : entry),
            }))} />;
          const move = (direction: number) => update((current) => {
            const list = [...current.items];
            [list[index], list[index + direction]] = [list[index + direction], list[index]];
            return { ...current, items: list };
          });
          return <div className="space-y-3 rounded-xl border border-border bg-canvas p-3" key={item.id}>
            {grid([itemField("name", `Product or service ${index + 1}`, { maxLength: 120, required: !item.description }),
              itemField("description", "Description", { maxLength: 240 }),
              itemField("quantity", "Quantity", { type: "number", min: "0.01", max: "999.99", required: true }),
              itemField("rate", "Unit price", { type: "number", step: moneyStep, max: totals.scale === 1 ? "99999" : undefined, required: true })])}
            <Section title="Item details, discount and tax">
              {grid([itemField("sku", "SKU / Product code", { maxLength: 60 }), india && itemField("code", "HSN / SAC code", { maxLength: 60 }),
                itemField("category", "Category", { maxLength: 80 }), itemField("unit", "Unit", { choices: units }),
                item.unit === "Other" && itemField("custom_unit", "Custom unit", { maxLength: 40 }),
                itemField("discount_type", "Discount type", { choices: ["Percent", "Fixed"] }),
                itemField("discount", "Discount value", { type: "number", step: item.discount_type === "Fixed" ? moneyStep : "0.01", max: item.discount_type === "Fixed" ? "100000000" : "100" }),
                taxesEnabled && itemField("tax_name", "Item tax name", { maxLength: 40 }),
                taxesEnabled && itemField("tax_rate", "Item tax rate (%)", { type: "number", max: "100" }),
                itemField("notes", "Item notes", { multiline: true, maxLength: 300 })])}
            </Section>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <strong>{money(totals.lines[index].total)}</strong>{taxesEnabled && <span className="muted">Tax {money(totals.lines[index].tax)}</span>}
              <button className="text-link" type="button" disabled={index === 0} onClick={() => move(-1)}>Move up</button>
              <button className="text-link" type="button" disabled={index === items.length - 1} onClick={() => move(1)}>Move down</button>
              <button className="text-link" type="button" disabled={items.length >= 50} onClick={() => update((current) => ({ ...current, items: [...current.items.slice(0, index + 1), { ...item, id: id() }, ...current.items.slice(index + 1)] }))}>Duplicate</button>
              <button className="text-link" type="button" disabled={items.length <= 1} onClick={() => update((current) => ({ ...current, items: current.items.filter((entry) => entry.id !== item.id) }))}>Remove</button>
            </div>
          </div>;
        })}
        <button className="btn btn-secondary" type="button" disabled={items.length >= 50} onClick={() => update((current) => ({ ...current, items: [...current.items, emptyItem(id())] }))}>+ Add line item</button>
      </section>
      <section className="space-y-4">
        <h2>Tax &amp; Pricing</h2>
        {grid([
          kind !== "Bill of Supply" && field("tax_system", "Applicable tax", { choices: ["No Tax", "VAT", "GST", "Sales Tax", "Custom Tax"], required: true }),
          taxesEnabled && numeric("tax", "Default tax rate (%)", "0", "100", "0.01"),
        ])}
        {kind !== "Bill of Supply" && fields.tax_system !== "No Tax" && <Section title={fields.exempt === "yes" ? "Tax options · Exempt" : "Tax options"}>
          {grid([
          taxesEnabled && field("tax_name", "Tax name", { maxLength: 50 }),
          taxesEnabled && fields.tax_system === "GST" && india && field("gst_mode", "GST components", { choices: ["GST", "IGST", "CGST + SGST", "CGST + UTGST"] }),
          taxesEnabled && ["Sales Tax", "Custom Tax"].includes(fields.tax_system) && field("secondary_tax_name", "Secondary tax name (optional)", { maxLength: 50 }),
          taxesEnabled && ["Sales Tax", "Custom Tax"].includes(fields.tax_system) && numeric("secondary_tax_rate", "Secondary tax rate (%)", "0", "100", "0.01"),
        ])}
        {flag("exempt", "Tax exempt")}
        {taxesEnabled && ["VAT", "GST", "Custom Tax"].includes(fields.tax_system) && flag("reverse_charge", "Reverse charge (customer accounts for tax)")}
        {taxesEnabled && !(fields.reverse_charge === "yes" && ["VAT", "GST", "Custom Tax"].includes(fields.tax_system)) && flag("inclusive", "Prices include tax")}
          {fields.exempt === "yes" && optional("document", ["Tax exemption reason"])}
          {taxesEnabled && fields.reverse_charge === "yes" && field("reverse_charge_note", "Reverse-charge note (optional)", { maxLength: 300 })}
        </Section>}
        <Section title="Discounts and charges">
          {grid([field("discount_type", "Overall discount type", { choices: ["Percent", "Fixed"] }),
            numeric("discount", "Overall discount value", "0", fields.discount_type === "Fixed" ? "100000000" : "100", fields.discount_type === "Fixed" ? moneyStep : "0.01"),
            numeric("shipping", "Shipping charges"), numeric("handling", "Handling charges"), numeric("fees", "Additional fees"),
            numeric("adjustment", "Other adjustments", "-100000000"), numeric("round_off", "Round-off adjustment", "-100000000")])}
          {taxesEnabled && flag("charges_taxable", "Apply the default tax rate to shipping, handling and fees")}
        </Section>
      </section>
      <section className="space-y-4">
        <h2>Payment Information</h2>
        <Section title="Payment terms and instructions">
          {optional("payment", quote ? ["Payment terms", "Payment instructions", "Payment method", "Payment link"] : payments.filter((label) => label !== "Payment status"))}
          {fields["payment.Payment method"] === "Other / Custom" && optional("payment", ["Custom payment method"])}
          {grid([!quote && numeric("paid", "Amount paid outside payment records", "0", "10000000000"), fileField("payment_qr", "Payment QR image")])}
        </Section>
        <Section title="Bank details">
          {optional("bank", bankFields(fields))}
        </Section>
        {!quote && <Section title="Payment records">
          <p className="text-sm"><strong>Payment status</strong> {paymentStatus(fields, totals)}</p>
          {field("payment.Payment status", "Payment status override", {
            value: fields["payment.Payment status"] || "Auto", choices: ["Auto", "Unpaid", "Paid", "Partially Paid", "Overdue"],
            labels: { Auto: "Automatic" },
          })}
          {flag("hide.payment.Payment status", "Hide payment status on PDF")}
          {records.map((record) => <div className="space-y-2" key={record.id}>
            {grid((["amount", "date", "method", "reference"] as const).map((key) =>
              <Field key={key} label={key[0].toUpperCase() + key.slice(1)} value={record[key]} type={key === "amount" ? "number" : key === "date" ? "date" : "text"}
                choices={key === "method" ? methods : undefined} max={key === "amount" ? "10000000000" : undefined}
                step={key === "amount" ? moneyStep : undefined}
                maxLength={100} set={(value) => update((current) => ({ ...current, records: current.records.map((entry) => entry.id === record.id ? { ...entry, [key]: value } : entry) }))} />))}
            <button type="button" className="text-link" onClick={() => update((current) => ({ ...current, records: current.records.filter((entry) => entry.id !== record.id) }))}>Remove payment</button>
          </div>)}
          <button type="button" className="btn btn-secondary" disabled={records.length >= 30} onClick={() => update((current) => ({ ...current, records: [...current.records, { id: id(), amount: "", date: "", method: "", reference: "" }] }))}>Add payment</button>
        </Section>}
      </section>
      <section className="space-y-4">
        <h2>Additional Document Details</h2>
        <Section title="Delivery, project and notes">
          {optional("delivery", delivery.filter((key) => india || !["Vehicle number", "E-way bill number"].includes(key)))}
          {field("internal_notes", "Internal notes (draft only)", { multiline: true })}
          {field("notes", "Customer-facing notes", { multiline: true, maxLength: 800 })}
          {optional("document", ["Terms and conditions"])}
        </Section>
        {quote && <Section title="Quotation details and approval">
          <p className="text-sm"><strong>Quotation status</strong> {fields["document.Document status"] || "Draft"}</p>
          {optional("quote", quoteFields)}
          {fileField("approval_signature", "Customer approval / signature")}
          <label><span className="field-label">Saved quotation</span><select className="field" value={selectedQuote} onChange={(event) => {
            const entry = quotes.find((saved) => saved.id === event.target.value);
            setSelectedQuote(event.target.value);
            if (entry) update(() => entry.draft);
          }}><option value="">New quotation</option>{quotes.map((saved) => <option key={saved.id} value={saved.id}>{saved.label}</option>)}</select></label>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-secondary" type="button" onClick={() => saveQuote()}>Save quotation</button>
            {["Accepted", "Rejected"].map((status) => <button key={status} className="btn btn-secondary" type="button" onClick={() => {
              const next = { ...draft, fields: { ...fields, "document.Document status": status } };
              update(() => next); saveQuote(next);
            }}>{status === "Accepted" ? "Mark accepted" : "Mark rejected"}</button>)}
            {fields["document.Document status"] === "Accepted" && <button className="btn btn-primary" type="button" onClick={convertQuote}>Convert to invoice</button>}
          </div>
        </Section>}
        <Section title="Attachments">
          <label className="block"><span className="field-label">PDF attachments (up to 3 files, 256 KB each)</span>
            <input className="field" type="file" accept="application/pdf" disabled={attachments.length >= 3 || reading > 0} onChange={async (event) => {
              const input = event.currentTarget, file = input.files?.[0];
              input.value = "";
              if (!file) return;
              setReading((value) => value + 1);
              try {
                const data = await encode(file, 256, ["application/pdf"]);
                update((current) => ({ ...current, attachments: [...current.attachments, { name: file.name.slice(-120), data }] }));
                setError("");
              } catch (cause) { setError((cause as Error).message); }
              finally { setReading((value) => value - 1); }
            }} />
          </label>
          {attachments.map((file, index) => <div className="flex gap-2 text-sm" key={index}>
            <span>{file.name}</span><button className="text-link" type="button" onClick={() => update((current) => ({ ...current, attachments: current.attachments.filter((_, position) => position !== index) }))}>Remove</button>
          </div>)}
          {!!attachments.length && flag("hide_attachments", "Exclude attachments from PDF")}
        </Section>
      </section>
      <Section title="Advanced Settings">
        <h3>Numbering and formats</h3>
        {grid([
          field("numbering", "Document numbering", { choices: ["Automatic", "Manual"], required: true }),
          fields.numbering !== "Manual" && field("prefix", "Custom number prefix", { maxLength: 16 }),
          field("date_format", "Date format", { choices: ["Auto", "DMY", "MDY", "ISO"], value: fields.date_format || "Auto",
            labels: { Auto: "Automatic", DMY: "Day / month / year", MDY: "Month / day / year", ISO: "Year-month-day (ISO)" } }),
          field("number_format", "Number format", { choices: ["Auto", "en", "en-IN", "fr", "de", "es"], value: fields.number_format || "Auto",
            labels: { Auto: "Automatic", en: "English", "en-IN": "Indian English", fr: "French", de: "German", es: "Spanish" } }),
          field("currency_display", "Currency display", { choices: ["Symbol", "Code"] }),
          <CurrencyPicker key="reporting" label="Reporting currency" value={fields.reporting_currency || ""} set={(value) => put("reporting_currency", value)} optional />,
          fields.reporting_currency && field("exchange_rate", "Exchange rate (reporting units per document unit)", { type: "number", min: "0.000001", max: "1000000", step: "0.000001", required: true }),
        ])}
        <h3>PDF labels</h3>
        {grid([["title", "Custom PDF title"], ["description", "Custom item description heading"],
          ["payment", "Custom payment heading"], ["total", "Custom grand total label"]]
          .map(([key, label]) => field(`label.${key}`, label, { maxLength: 60 })))}
        <h3>Custom document fields</h3>
        {custom.map((pair) => <div key={pair.id} className="space-y-2">
          {grid((["label", "value"] as const).map((key) => <Field key={key} label={key === "label" ? "Field name" : "Field value"} value={pair[key]} maxLength={key === "label" ? 80 : 1200} set={(value) => update((current) => ({ ...current, custom: current.custom.map((entry) => entry.id === pair.id ? { ...entry, [key]: value } : entry) }))} />))}
          <button className="text-link" type="button" onClick={() => update((current) => ({ ...current, custom: current.custom.filter((entry) => entry.id !== pair.id) }))}>Remove field</button>
        </div>)}
        <button className="btn btn-secondary" type="button" disabled={custom.length >= 20} onClick={() => update((current) => ({ ...current, custom: [...current.custom, { id: id(), label: "", value: "" }] }))}>Add custom field</button>
        {!!custom.length && flag("hide_custom", "Hide custom fields on PDF")}
      </Section>
      <section className="space-y-3">
        <h2>Live Document Preview</h2>
        {previewError ? <p className="notice notice-error">{previewError}</p> : preview ?
          <><iframe title="Live document PDF preview" src={preview} className="h-[32rem] w-full rounded-xl border border-border" />
            <a className="text-link" href={preview} target="_blank" rel="noreferrer">Open preview in a new tab</a></>
          : <p className="muted">Enter the issue date, business and customer names, and at least one priced item to preview the PDF.</p>}
      </section>
    </fieldset>
    <aside className="card work-card min-w-0 space-y-4 lg:sticky lg:top-24">
      <h2>{quote ? "Quote" : kind} totals</h2>
      <dl className="space-y-2 text-sm" aria-live="polite">
        {totalsRows.filter(([label, value]) => label === "Subtotal" || value !== 0).map(([label, value], index) =>
          <div className="flex justify-between gap-2" key={index}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
        {taxesEnabled && <div className="flex justify-between gap-2"><dt>Total tax</dt><dd>{money(totals.tax)}</dd></div>}
        <div className="flex justify-between gap-2 border-t border-border pt-3 font-bold"><dt>Grand total</dt><dd>{money(totals.total)}</dd></div>
        {!quote && <><div className="flex justify-between gap-2"><dt>Amount paid</dt><dd>{money(totals.paid)}</dd></div>
          <div className="flex justify-between gap-2 font-semibold"><dt>Balance due</dt><dd>{money(totals.balance)}</dd></div></>}
      </dl>
      {apiEnabled ? <button className="btn btn-primary w-full" type="submit" disabled={busy || reading > 0}>{busy ? "Creating PDF…" : "Create PDF"}</button> :
        <p className="muted text-sm">Start Toolkit with the API connected to download a PDF.</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-secondary" type="button" disabled={busy || reading > 0} onClick={() => save(storageKey, draft, "Draft saved in this browser.")}>Save draft</button>
        <button className="btn btn-secondary" type="button" disabled={busy || reading > 0} onClick={loadDraft}>Restore draft</button>
      </div>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {notice && <p className="muted text-sm" role="status">{notice}</p>}
      {result && <div className="space-y-2" role="status">
        <p className="text-sm font-semibold">{result.number} created</p>
        <a className="btn btn-secondary w-full" href={`/api/files/${result.file_id}/download`}>{quote ? "Download quotation PDF" : "Download PDF"} ↓</a>
        {quote && <button className="btn btn-secondary w-full" type="button" onClick={share}>Share quotation</button>}
        <p className="muted text-sm">Download available for 24 hours.</p>
      </div>}
    </aside>
  </form>;
}
