"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { apiEnabled, apiJson } from "@/lib/api";
import { product } from "@/lib/config";

const fields = {
  supplier: "Supplier", invoice_number: "Invoice number", issue_date: "Issue date", due_date: "Due date",
  currency: "Currency", subtotal: "Subtotal", tax: "Tax", total: "Invoice total",
};
const columns = { description: "Description", quantity: "Quantity", unit_price: "Unit price", tax: "Line tax", amount: "Line total" };
type FieldKey = keyof typeof fields;
type Column = keyof typeof columns;
type Item = Record<Column, string> & { page: number | null };
type Extraction = {
  fields: Record<FieldKey, { value: string; page: number | null; status: "found" | "missing" | "review" }>;
  items: Item[];
  warnings: string[];
};
type Run = { id: string; status: string; result?: Extraction; error?: string };
const fieldKeys = Object.keys(fields) as FieldKey[];
const columnKeys = Object.keys(columns) as Column[];

function csvCell(value: string) {
  // Protect spreadsheet users from formulas embedded in invoice text.
  const safe = /^[\t\r\n]|^\s*[=+@-]/.test(value) && !/^[-+]?\d+(?:[., ]\d+)*$/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function downloadCsv(result: Extraction, name: string) {
  const details = fieldKeys.map((key) => result.fields[key].value);
  const rows = result.items.length ? result.items.map((item) => [...details, ...columnKeys.map((key) => item[key])]) : [details.concat(columnKeys.map(() => ""))];
  const header = [...Object.values(fields).map((label) => label === "Tax" ? "Invoice tax" : label), ...Object.values(columns)];
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv, "\r\n"], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replace(/\.pdf$/i, "") + "-extracted.csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function ExtractorWorkbench() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Extraction>();
  const [page, setPage] = useState(1);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(files: FileList | null) {
    setDragging(false);
    if (busy || !files?.length) return;
    const selected = files[0];
    if (files.length !== 1 || !/\.pdf$/i.test(selected.name) || !selected.size || selected.size > product.plans.free.maxFileMb * 1024 * 1024) {
      setError(`Choose one non-empty PDF up to ${product.plans.free.maxFileMb} MB.`);
      return;
    }
    setFile(selected);
    setPage(1);
    setResult(undefined);
    setError("");
  }

  async function extract() {
    if (!file || busy) return;
    setBusy("Uploading PDF…");
    setError("");
    setResult(undefined);
    try {
      const form = new FormData();
      form.append("file", file);
      const upload = await apiJson<{ id: string }>("/files", { method: "POST", body: form });
      setBusy("Extracting invoice data…");
      let run = await apiJson<Run>("/tools/data-extractor/run", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inputs: { file: upload.id } }),
      });
      for (let attempt = 0; run.status === "queued" || run.status === "running"; attempt++) {
        if (attempt >= 300) throw new Error("Extraction is still running. Check Recent results.");
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        run = await apiJson<Run>(`/runs/${run.id}`);
      }
      if (run.status !== "done" || !run.result) throw new Error(run.error || "Could not extract the invoice.");
      setResult(run.result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not extract the invoice.");
    } finally {
      setBusy("");
    }
  }

  return <div className="space-y-5">
    <section className="card work-card space-y-4">
      <div>
        <h2>Upload an invoice</h2>
        <p className="muted">Choose a PDF with selectable text, then check the extracted values against the original.</p>
      </div>
      <label className={`dropzone ${dragging ? "dragging" : ""}`}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); choose(event.dataTransfer.files); }}>
        <input type="file" aria-label="Choose an invoice PDF" accept=".pdf,application/pdf" disabled={!!busy || !apiEnabled}
          onChange={(event) => { choose(event.currentTarget.files); event.currentTarget.value = ""; }} />
        <span><span className="upload-icon" aria-hidden="true"><FileText size={20} /></span>
          <strong>{file?.name || "Drop a PDF here or browse files"}</strong>
          <small>One PDF · up to {product.plans.free.maxFileMb} MB · 30 pages</small>
        </span>
      </label>
      {!apiEnabled && <p className="notice">Connect the Toolkit API to extract invoice data.</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" type="button" disabled={!apiEnabled || !file || !!busy} onClick={extract}>Extract data</button>
        {file && <button className="btn btn-secondary" type="button" disabled={!!busy} onClick={() => {
          setFile(null); setResult(undefined); setError(""); setPage(1);
        }}>Remove PDF</button>}
        <span className="muted text-sm" role="status">{busy || (result ? "Extraction complete. Review the values before exporting." : "")}</span>
      </div>
    </section>

    {file && preview && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <section className="card work-card min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>Original PDF</h2>
          <a className="text-link" href={`${preview}#page=${page}`} target="_blank" rel="noreferrer">Open PDF</a>
        </div>
        <iframe className="h-[28rem] w-full rounded-lg border border-border bg-canvas lg:h-[36rem]"
          title="Original invoice PDF" src={`${preview}#page=${page}`} />
      </section>
      {result && <section className="card work-card min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>Review extracted data</h2>
          <button className="btn btn-primary gap-2" type="button" onClick={() => downloadCsv(result, file.name)}>
            <FileSpreadsheet aria-hidden="true" size={16} /> Download CSV
          </button>
        </div>
        {result.warnings.length > 0 && <ul className="notice space-y-1" aria-label="Extraction notes">
          {result.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>}
        <div className="grid gap-4 sm:grid-cols-2">
          {fieldKeys.map((key) => {
            const field = result.fields[key];
            return <div key={key}>
              <label className="block"><span className="field-label">{fields[key]}</span>
                <input className="field" value={field.value} maxLength={240} onChange={(event) => {
                  const value = event.target.value;
                  setResult({ ...result, fields: { ...result.fields, [key]: { ...field, value, status: value.trim() ? "found" : "missing" } } });
                }} />
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                {field.status !== "found" && <span className="rounded bg-amber-50 px-2 py-1 text-amber-900">{field.status === "missing" ? "Missing" : "Check value"}</span>}
                {field.page && <button className="text-link" type="button" onClick={() => setPage(field.page!)} aria-label={`Show ${fields[key].toLowerCase()} source page ${field.page}`}>Page {field.page}</button>}
              </div>
            </div>;
          })}
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3>Line items ({result.items.length})</h3>
            <button className="btn btn-secondary" type="button" onClick={() => setResult({ ...result, items: [...result.items, {
              description: "", quantity: "", unit_price: "", tax: "", amount: "", page: null,
            }] })}>Add line item</button>
          </div>
          {result.items.length > 0 && <div className="table-scroll" tabIndex={0} role="region" aria-label="Editable line items">
            <table className="data-table min-w-[40rem]">
              <thead><tr>{columnKeys.map((key) => <th scope="col" key={key}>{columns[key]}</th>)}<th scope="col">Actions</th></tr></thead>
              <tbody>{result.items.map((item, index) => <tr key={index}>
                {columnKeys.map((key) => <td key={key}><input className="field" aria-label={`${columns[key]} for line ${index + 1}`}
                  value={item[key]} maxLength={key === "description" ? 500 : 100} onChange={(event) => {
                    const value = event.target.value;
                    setResult({ ...result, items: result.items.map((row, position) => position === index ? { ...row, [key]: value } : row) });
                  }} /></td>)}
                <td><div className="flex flex-col items-start gap-2">
                  {item.page && <button className="text-link whitespace-nowrap" type="button" onClick={() => setPage(item.page!)}>Page {item.page}</button>}
                  <button className="text-link" type="button" aria-label={`Remove line item ${index + 1}`} onClick={() => setResult({
                    ...result, items: result.items.filter((_, position) => position !== index),
                  })}>Remove</button>
                </div></td>
              </tr>)}</tbody>
            </table>
          </div>}
        </div>
      </section>}
    </div>}
  </div>;
}
