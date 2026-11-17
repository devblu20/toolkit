"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { aiEnabled, apiEnabled, apiJson } from "@/lib/api";
import type { ToolManifest } from "@/lib/types";
import { downloadText, runTool } from "./workbenchRun";

type Row = Record<string, string | number | boolean | null>;
type Preview = { sheet: string; sheets: string[]; row_count: number; columns: string[]; sample_rows: Row[]; questions: string[] };
type Chart = { title: string; points: { label: string; value: number; kind?: string }[] };
type Analysis = { answer: string; detail: string; rows: Row[]; chart?: Chart; filterSummary?: { conditions: string[]; matchedRows: number; totalRows: number } };

function DataTable({ rows, columns, label }: { rows: Row[]; columns: string[]; label: string }) {
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="data-table">
      <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{columns.map((column) => <td key={column}>{String(row[column] ?? "")}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function Plot({ chart }: { chart: Chart }) {
  const svg = useRef<SVGSVGElement>(null);
  const min = Math.min(0, ...chart.points.map((point) => point.value));
  const max = Math.max(0, ...chart.points.map((point) => point.value));
  const points = chart.points.map((point, index) => ({
    ...point, x: chart.points.length === 1 ? 250 : 35 + index * 430 / (chart.points.length - 1),
    y: 150 - 125 * (point.value - min) / (max - min || 1),
  }));
  return <figure className="rounded-xl border border-border p-3">
    <figcaption className="font-semibold">{chart.title}</figcaption>
    <svg ref={svg} className="w-full text-primary" viewBox="0 0 500 175" role="img" aria-label={chart.title}>
      <title>{chart.title}</title>
      <line x1="35" x2="465" y1="150" y2="150" stroke="currentColor" opacity=".22" />
      {points.slice(1).map((point, index) => <line key={index} x1={points[index].x} y1={points[index].y} x2={point.x} y2={point.y}
        stroke="currentColor" strokeWidth="2.5" strokeDasharray={point.kind === "Forecast" ? "5 4" : undefined} />)}
      {points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r="4" fill="currentColor">
        <title>{point.label} · {point.value.toLocaleString()}{point.kind ? ` (${point.kind})` : ""}</title>
      </circle>)}
    </svg>
    <div className="flex justify-between gap-3 text-xs muted">
      <span>{points[0]?.label}</span>{points.length > 1 && <span>{points.at(-1)?.label}</span>}
    </div>
    {points.some((point) => point.kind === "Forecast") && <p className="mt-2 text-xs muted">Dashed line shows forecast values.</p>}
    <button type="button" className="btn btn-secondary mt-3" onClick={() => {
      if (!svg.current) return;
      const copy = svg.current.cloneNode(true) as SVGSVGElement;
      copy.removeAttribute("class");
      copy.setAttribute("color", "#2455d6");
      copy.setAttribute("width", "500");
      copy.setAttribute("height", "175");
      downloadText("spreadsheet-chart.svg", new XMLSerializer().serializeToString(copy), "image/svg+xml");
    }}>Download chart</button>
  </figure>;
}

function exportRows(rows: Row[], columns: string[]) {
  const escape = (value: unknown) => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[\t\r\n]|^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  downloadText("spreadsheet-analysis.csv", "\uFEFF" + [columns, ...rows.map((row) => columns.map((column) => row[column]))]
    .map((row) => row.map(escape).join(",")).join("\r\n"), "text/csv");
}

export function SpreadsheetWorkbench({ tool }: { tool: ToolManifest }) {
  const [file, setFile] = useState<{ id: string; name: string }>();
  const [preview, setPreview] = useState<Preview>();
  const [comparison, setComparison] = useState("");
  const [question, setQuestion] = useState("");
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<Analysis>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  function loadPreview(id: string, sheet?: string, compare?: string) {
    const query = new URLSearchParams();
    if (sheet) query.set("sheet", sheet);
    if (compare) query.set("comparison_sheet", compare);
    return apiJson<Preview>(`/tools/${tool.slug}/preview/${id}?${query}`);
  }

  async function perform(status: string, operation: () => Promise<void>) {
    if (busy) return;
    setBusy(status);
    setError("");
    try { await operation(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not complete the request."); }
    finally { setBusy(""); }
  }

  async function upload(incoming?: File) {
    let chosen = incoming;
    if (!chosen) {
      const sample = await fetch("/spreadsheet-sample.csv");
      if (!sample.ok) throw new Error("The sample spreadsheet is unavailable.");
      chosen = new File([await sample.blob()], "sample-sales.csv", { type: "text/csv" });
    }
    const form = new FormData();
    form.set("file", chosen);
    const next = await apiJson<{ id: string }>("/files", { method: "POST", body: form });
    setPreview(await loadPreview(next.id));
    setFile({ id: next.id, name: chosen.name });
    setComparison(""); setQuestion(""); setSelected(""); setResult(undefined);
  }

  function changeWorksheet(sheet: string, compare: string) {
    if (!file) return;
    void perform("Loading worksheet…", async () => {
      setPreview(await loadPreview(file.id, sheet, compare));
      setComparison(compare); setQuestion(""); setSelected(""); setResult(undefined);
    });
  }

  const outputColumns = result?.rows.length ? Object.keys(result.rows[0]) : [];
  return <div className="space-y-5">
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section className="card work-card min-w-0 space-y-4">
        <h2>Choose a spreadsheet</h2>
        <label className="block"><span className="field-label">CSV or Excel file</span>
          <input className="field" type="file" accept=".csv,.xlsx,.xls" disabled={!apiEnabled || !!busy} onChange={(event) => {
            const incoming = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (incoming) void perform("Loading spreadsheet…", () => upload(incoming));
          }} />
        </label>
        <button type="button" className="btn btn-secondary" disabled={!apiEnabled || !!busy}
          onClick={() => perform("Loading sample…", () => upload())}>Try sample data</button>
        {file && <p className="break-all text-sm font-semibold">{file.name}</p>}
        {preview && <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="field-label">Worksheet</span>
            <select className="field" disabled={!!busy} value={preview.sheet} onChange={(event) => changeWorksheet(event.target.value, "")}>
              {preview.sheets.map((sheet) => <option key={sheet}>{sheet}</option>)}
            </select>
          </label>
          {preview.sheets.length > 1 && <label><span className="field-label">Compare with</span>
            <select className="field" disabled={!!busy} value={comparison} onChange={(event) => changeWorksheet(preview.sheet, event.target.value)}>
              <option value="">No comparison</option>{preview.sheets.filter((sheet) => sheet !== preview.sheet).map((sheet) => <option key={sheet}>{sheet}</option>)}
            </select>
          </label>}
        </div>}
        {preview && <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          if (!file || !question.trim() || (!selected && !aiEnabled)) return;
          void perform("Analysing worksheet…", async () => {
            const next = await runTool<Analysis>(tool.slug, {
              file: file.id, sheet: preview.sheet, question,
              ...(comparison ? { comparison_sheet: comparison } : {}),
            }, { analysis_mode: selected === question ? "Suggested" : "Custom" });
            setResult(next);
          });
        }}>
          <label className="block"><span className="field-label">Question</span>
            <textarea className="field" rows={2} maxLength={2000} value={question} disabled={!!busy}
              onChange={(event) => { setQuestion(event.target.value); setSelected(""); }} />
          </label>
          <details open className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold">Suggested questions</summary>
            <div className="mt-3 flex flex-wrap gap-2">{preview.questions.map((suggestion) =>
              <button type="button" key={suggestion} disabled={!!busy} aria-pressed={selected === suggestion}
                className={`option-chip text-left ${selected === suggestion ? "selected" : ""}`}
                onClick={() => { setQuestion(suggestion); setSelected(suggestion); }}>{suggestion}</button>)}</div>
          </details>
          <p className="muted text-xs">{aiEnabled ? "For custom questions, the AI provider receives your question and column names and types. Toolkit calculates the answer using your worksheet." : "Choose a suggested question to calculate an answer. Custom questions require an AI provider."}</p>
          <button className="btn btn-primary" disabled={!!busy || !question.trim() || (!selected && !aiEnabled)}>Analyse</button>
        </form>}
        {!apiEnabled && <p className="notice">Connect the Toolkit API to analyse a worksheet.</p>}
        {busy && <p className="muted text-sm" role="status">{busy}</p>}
        {error && <p className="notice notice-error" role="alert">{error} {error.toLowerCase().includes("sign in") && <Link className="text-link" href="/login">Sign in</Link>}</p>}
      </section>
      <section className="card work-card min-w-0 space-y-3">
        <h2>Worksheet preview</h2>
        {preview ? <>
          <p className="muted text-sm">{preview.sheet} · {preview.row_count.toLocaleString()} rows · showing first {preview.sample_rows.length}</p>
          <DataTable columns={preview.columns} rows={preview.sample_rows} label="Worksheet preview" />
        </> : <p className="muted">Load a spreadsheet to preview its columns and rows.</p>}
      </section>
    </div>
    {result && <section className="card work-card space-y-4" aria-label="Analysis result">
      <h2>Analysis result</h2>
      <p className="font-semibold">{result.answer}</p><p className="muted">{result.detail}</p>
      {result.filterSummary && <p className="muted text-sm">{result.filterSummary.matchedRows} of {result.filterSummary.totalRows} rows matched · {result.filterSummary.conditions.join(" · ")}</p>}
      {result.chart && <Plot chart={result.chart} />}
      {outputColumns.length > 0 && <DataTable rows={result.rows} columns={outputColumns} label="Calculated results" />}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-secondary" type="button" onClick={() => downloadText("spreadsheet-analysis.txt", `${result.answer}\n\n${result.detail}`)}>Download TXT</button>
        {outputColumns.length > 0 && <button className="btn btn-primary" type="button" onClick={() => exportRows(result.rows, outputColumns)}>Download CSV</button>}
      </div>
    </section>}
  </div>;
}
