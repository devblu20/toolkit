"use client";

import { useState } from "react";
import { aiEnabled, apiEnabled } from "@/lib/api";
import type { ToolManifest } from "@/lib/types";
import { downloadText, runTool } from "./workbenchRun";

type Report = { title: string; executive_summary: string; findings: string[];
  recommendations: string[]; next_steps: string[]; report_type: string };
const types = ["Business brief", "Project update", "Analysis report"];
function asText(report: Report) {
  return [report.title, "", "Executive summary", report.executive_summary, "",
    ...(["findings", "recommendations", "next_steps"] as const).flatMap((key) => [
      key === "next_steps" ? "Suggested next steps" : key.replace("_", " ").replace(/^./, (letter) => letter.toUpperCase()),
      ...(report[key].length ? report[key].map((item) => `• ${item}`) : ["None provided."]), "",
    ])].join("\n");
}

export function ReportWorkbench({ tool }: { tool: ToolManifest }) {
  const [notes, setNotes] = useState("");
  const [reportType, setReportType] = useState(types[0]);
  const [result, setResult] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run() {
    if (!notes.trim() || busy || !apiEnabled || !aiEnabled) return;
    setBusy(true); setError(""); setNotice(""); setResult(undefined);
    try { setResult(await runTool<Report>(tool.slug, { notes }, { report_type: reportType })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not write the report."); }
    finally { setBusy(false); }
  }

  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <form className="card work-card space-y-4" onSubmit={(event) => { event.preventDefault(); void run(); }}>
      <h2>Write a report</h2>
      <label className="block"><span className="field-label">Your notes or data</span>
        <textarea className="field" rows={15} required maxLength={12000} value={notes} disabled={busy}
          placeholder="Paste facts, figures, outcomes, and open questions…"
          onChange={(event) => { setNotes(event.target.value); setResult(undefined); }} /></label>
      <p className="muted text-xs">{notes.length.toLocaleString()} / 12,000 characters</p>
      <label className="block"><span className="field-label">Report type</span>
        <select className="field" value={reportType} disabled={busy} onChange={(event) => { setReportType(event.target.value); setResult(undefined); }}>
          {types.map((type) => <option key={type}>{type}</option>)}
        </select></label>
      <button className="btn btn-primary" type="submit" disabled={busy || !notes.trim() || !apiEnabled || !aiEnabled}>
        {busy ? "Writing…" : "Create report"}</button>
      <p className="muted text-sm">{!apiEnabled ? "Connect the Toolkit API to use this tool." : !aiEnabled
        ? "Configure an AI provider to use this tool." : "Your notes are sent to the configured AI provider. Check facts and figures before sharing."}</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
    </form>
    <section className="card work-card min-w-0 space-y-4" aria-live="polite" aria-busy={busy}>
      <h2>{result?.title || "Your report"}</h2>
      {result ? <>
        <div><h3 className="font-semibold">Executive summary</h3><p className="mt-2 whitespace-pre-wrap">{result.executive_summary}</p></div>
        {(["findings", "recommendations", "next_steps"] as const).map((key) => <div key={key}>
          <h3 className="font-semibold capitalize">{key === "next_steps" ? "Suggested next steps" : key.replace("_", " ")}</h3>
          {result[key].length ? <ul className="mt-2 list-disc space-y-1 pl-5">{result[key].map((item, index) => <li key={index}>{item}</li>)}</ul>
            : <p className="muted mt-2">None provided.</p>}</div>)}
        <div className="flex flex-wrap gap-2"><button className="btn btn-primary" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(asText(result)); setNotice("Report copied."); }
          catch { setNotice("Clipboard unavailable. Download the report instead."); }
        }}>Copy report</button><button className="btn btn-secondary" type="button" onClick={() => downloadText("business-report.txt", asText(result))}>Download TXT</button></div>
        {notice && <p className="muted text-sm" role="status">{notice}</p>}
      </> : <p className="muted">A structured report will appear here. Review it against your source notes.</p>}
    </section>
  </div>;
}
