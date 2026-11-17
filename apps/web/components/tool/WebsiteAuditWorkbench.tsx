"use client";

import { useState } from "react";
import { aiEnabled, apiEnabled } from "@/lib/api";
import type { ToolManifest } from "@/lib/types";
import { downloadText, runTool } from "./workbenchRun";

type LinkCheck = { url: string; status: number | null };
type Audit = { url: string; http_status: number; response_ms: number; title: string; meta_description: string;
  h1_count: number; image_count: number; images_without_alt: number; links_checked: LinkCheck[];
  issues: string[]; summary: string };
function asText(result: Audit) {
  return ["Website audit", result.url, "", `HTTP ${result.http_status} · initial server response ${result.response_ms} ms`,
    `Title: ${result.title || "Missing"}`, `Meta description: ${result.meta_description || "Missing"}`,
    `H1 headings: ${result.h1_count}`, `Images without alt text: ${result.images_without_alt} / ${result.image_count}`,
    "", "Findings", ...(result.issues.length ? result.issues.map((issue) => `• ${issue}`) : ["No issues found in these checks."]),
    "", "Sampled internal links", ...result.links_checked.map((link) => `• ${link.status ?? "Not checked"} ${link.url}`),
    "", "Recommendations", result.summary, "", "This is a limited page check, not a full crawl or Core Web Vitals test."].join("\n");
}

export function WebsiteAuditWorkbench({ tool }: { tool: ToolManifest }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Audit>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function run() {
    if (!url.trim() || busy || !apiEnabled || !aiEnabled) return;
    setBusy(true); setError(""); setNotice(""); setResult(undefined);
    try { setResult(await runTool<Audit>(tool.slug, { url: url.trim() }, {})); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not audit the website."); }
    finally { setBusy(false); }
  }
  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <form className="card work-card space-y-4" onSubmit={(event) => { event.preventDefault(); void run(); }}>
      <h2>Check a public web page</h2>
      <label className="block"><span className="field-label">Website URL</span>
        <input className="field" type="url" required maxLength={2048} value={url} disabled={busy}
          placeholder="https://example.com" onChange={(event) => { setUrl(event.target.value); setResult(undefined); }} /></label>
      <button className="btn btn-primary" type="submit" disabled={busy || !url.trim() || !apiEnabled || !aiEnabled}>
        {busy ? "Checking…" : "Audit website"}</button>
      <p className="muted text-sm">{!apiEnabled ? "Connect the Toolkit API to use this tool." : !aiEnabled
        ? "Configure an AI provider to use this tool." : "Toolkit fetches the public page and up to five internal links. Measured findings are sent to the AI provider for recommendations."}</p>
      <p className="muted text-xs">Response time measures this server request only. It is not a browser speed or Core Web Vitals score.</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
    </form>
    <section className="card work-card min-w-0 space-y-4" aria-live="polite" aria-busy={busy}>
      <h2>Audit result</h2>
      {result ? <>
        <p className="muted break-all text-sm">{result.url}</p>
        <div className="grid gap-3 sm:grid-cols-2"><div><strong>HTTP status</strong><p>{result.http_status}</p></div>
          <div><strong>Initial response</strong><p>{result.response_ms} ms</p></div>
          <div><strong>H1 headings</strong><p>{result.h1_count}</p></div>
          <div><strong>Images missing alt</strong><p>{result.images_without_alt} / {result.image_count}</p></div></div>
        <div><h3 className="font-semibold">Page metadata</h3><p className="mt-2">Title: {result.title || "Missing"}</p>
          <p className="mt-1">Description: {result.meta_description || "Missing"}</p></div>
        <div><h3 className="font-semibold">Findings</h3>{result.issues.length
          ? <ul className="mt-2 list-disc space-y-1 pl-5">{result.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
          : <p className="muted mt-2">No issues found in these checks.</p>}</div>
        <div><h3 className="font-semibold">Recommendations</h3><p className="mt-2 whitespace-pre-wrap">{result.summary}</p></div>
        <div><h3 className="font-semibold">Sampled internal links</h3>{result.links_checked.length
          ? <ul className="mt-2 space-y-1">{result.links_checked.map((link) => <li className="break-all text-sm" key={link.url}>
              {link.status ?? "Not checked"} · {link.url}</li>)}</ul>
          : <p className="muted mt-2">No internal links sampled.</p>}</div>
        <button className="btn btn-secondary" type="button" onClick={() => downloadText("website-audit.txt", asText(result))}>Download report TXT</button>
        <button className="btn btn-primary" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(asText(result)); setNotice("Audit copied."); }
          catch { setNotice("Clipboard unavailable. Download the report instead."); }
        }}>Copy audit</button>
        {notice && <p className="muted text-sm" role="status">{notice}</p>}
      </> : <p className="muted">Page checks and recommendations will appear here.</p>}
    </section>
  </div>;
}
