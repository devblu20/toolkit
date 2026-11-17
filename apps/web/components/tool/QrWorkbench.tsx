"use client";

import { useEffect, useState } from "react";
import { apiEnabled } from "@/lib/api";
import type { ToolManifest } from "@/lib/types";
import { runTool } from "./workbenchRun";

type Result = { short_url: string; destination: string; file_id: string };

export function QrWorkbench({ tool }: { tool: ToolManifest }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Result>();
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!result?.file_id) return;
    let disposed = false;
    let objectUrl = "";
    fetch(`/api/files/${result.file_id}/download`, { credentials: "include" })
      .then((response) => response.ok ? response.blob() : Promise.reject())
      .then((blob) => { if (!disposed) { objectUrl = URL.createObjectURL(blob); setPreview(objectUrl); } })
      .catch(() => { if (!disposed) setPreview(""); });
    return () => { disposed = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [result?.file_id]);

  async function run() {
    if (!url.trim() || busy || !apiEnabled) return;
    setBusy(true); setError(""); setNotice(""); setResult(undefined); setPreview("");
    try { setResult(await runTool<Result>(tool.slug, { url: url.trim() }, {})); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create the link."); }
    finally { setBusy(false); }
  }

  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <form className="card work-card space-y-4" onSubmit={(event) => { event.preventDefault(); void run(); }}>
      <h2>Create a shareable link</h2>
      <label className="block"><span className="field-label">Destination URL</span>
        <input className="field" type="url" required maxLength={2048} value={url} disabled={busy}
          placeholder="https://example.com/page" onChange={(event) => { setUrl(event.target.value); setResult(undefined); setPreview(""); }} />
      </label>
      <button className="btn btn-primary" type="submit" disabled={busy || !url.trim() || !apiEnabled}>
        {busy ? "Creating…" : "Create QR code and short link"}
      </button>
      {!apiEnabled && <p className="notice">Connect the Toolkit API to use this tool.</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <p className="muted text-sm">The QR code opens the short link. Local preview links work while this Toolkit server is reachable.</p>
    </form>
    <section className="card work-card min-w-0 space-y-4" aria-live="polite">
      <h2>Your QR code and link</h2>
      {result ? <>
        {preview && <img className="mx-auto max-h-64 w-auto rounded-lg border border-border" src={preview} alt="QR code for your short link" />}
        <div><span className="field-label">Short link</span><a className="block break-all text-primary" href={result.short_url} target="_blank" rel="noopener noreferrer">{result.short_url}</a></div>
        <p className="muted break-all text-sm">Destination: {result.destination}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(result.short_url); setNotice("Link copied."); }
            catch { setNotice("Clipboard unavailable. Select the link above to copy it."); }
          }}>Copy short link</button>
          <a className="btn btn-secondary" href={`/api/files/${result.file_id}/download`}>Download QR PNG</a>
        </div>
        {notice && <p className="muted text-sm" role="status">{notice}</p>}
      </> : <p className="muted">Your saved link and downloadable QR code will appear here.</p>}
    </section>
  </div>;
}
