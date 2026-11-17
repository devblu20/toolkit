"use client";

import { useState } from "react";
import { aiEnabled, apiEnabled } from "@/lib/api";
import type { ToolManifest } from "@/lib/types";
import { downloadText, runTool } from "./workbenchRun";

const modes = ["Rewrite", "Proofread", "Translate"] as const;
type Mode = (typeof modes)[number];
const styles = ["Clearer", "Professional", "Concise", "Friendly"];
const languages = ["Arabic", "Bengali", "Chinese (Simplified)", "Chinese (Traditional)", "Dutch", "English", "French", "German", "Hindi", "Italian", "Japanese", "Korean", "Portuguese", "Spanish", "Tamil", "Telugu", "Urdu"];
type Result = { text: string; mode: Mode };

export function TextTransformWorkbench({ tool }: { tool: ToolManifest }) {
  const [mode, setMode] = useState<Mode>("Rewrite");
  const [source, setSource] = useState("");
  const [instructions, setInstructions] = useState("");
  const [style, setStyle] = useState("Clearer");
  const [language, setLanguage] = useState("Spanish");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run() {
    if (!source.trim() || busy || !apiEnabled || !aiEnabled) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await runTool<Result>(tool.slug,
        { text: source, instructions },
        { mode, ...(mode === "Rewrite" ? { style } : {}), ...(mode === "Translate" ? { target_language: language } : {}) });
      setResult(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not process the text.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <form className="card work-card space-y-4" onSubmit={(event) => { event.preventDefault(); void run(); }}>
      <h2>Work with your text</h2>
      <div className="chip-row" role="group" aria-label="Writing task">
        {modes.map((choice) => <button key={choice} type="button" disabled={busy}
          className={`option-chip ${mode === choice ? "selected" : ""}`} aria-pressed={mode === choice}
          onClick={() => { setMode(choice); setResult(undefined); setError(""); }}>
          {choice}
        </button>)}
      </div>
      <label className="block"><span className="field-label">Text to {mode.toLowerCase()}</span>
        <textarea className="field" rows={12} required maxLength={12000} value={source} disabled={busy}
          placeholder="Paste the text you want to work on…" onChange={(event) => { setSource(event.target.value); setResult(undefined); }} />
      </label>
      <p className="muted text-xs">{source.length.toLocaleString()} / 12,000 characters</p>
      {mode === "Rewrite" && <label className="block"><span className="field-label">Writing style</span>
        <select className="field" value={style} disabled={busy} onChange={(event) => setStyle(event.target.value)}>
          {styles.map((choice) => <option key={choice}>{choice}</option>)}
        </select>
      </label>}
      {mode === "Translate" && <label className="block"><span className="field-label">Translate into</span>
        <select className="field" value={language} disabled={busy} onChange={(event) => setLanguage(event.target.value)}>
          {languages.map((choice) => <option key={choice}>{choice}</option>)}
        </select>
      </label>}
      <details className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Additional instructions (optional)</summary>
        <label className="block mt-3"><span className="field-label">What should the result keep or change?</span>
          <textarea className="field" rows={3} maxLength={2000} value={instructions} disabled={busy}
            placeholder="For example: Keep the bullet list and use a warm tone."
            onChange={(event) => setInstructions(event.target.value)} />
        </label>
      </details>
      <button className="btn btn-primary" type="submit" disabled={busy || !source.trim() || !apiEnabled || !aiEnabled}>
        {busy ? "Working…" : mode === "Translate" ? "Translate text" : `${mode} text`}
      </button>
      <p className="muted text-sm">{!apiEnabled ? "Connect the Toolkit API to use this tool." : !aiEnabled ? "Configure an AI provider to use this tool." : "Your text is sent to the configured AI provider when you run the tool."}</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
    </form>
    <section className="card work-card min-w-0 space-y-4" aria-busy={busy}>
      <h2>{result ? `${result.mode} result` : "Your result"}</h2>
      {result ? <>
        <label className="block"><span className="field-label">Review and edit</span>
          <textarea className="field" rows={16} maxLength={24000} value={result.text}
            onChange={(event) => setResult({ ...result, text: event.target.value })} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={async () => {
            try { await navigator.clipboard.writeText(result.text); setNotice("Result copied."); }
            catch { setNotice("Clipboard unavailable. You can download the result."); }
          }}>Copy result</button>
          <button type="button" className="btn btn-secondary" onClick={() => downloadText(`${result.mode.toLowerCase()}-result.txt`, result.text)}>Download TXT</button>
        </div>
        {notice && <p className="muted text-sm" role="status">{notice}</p>}
      </> : <p className="muted">Your edited text will appear here. Review it against the original before sharing.</p>}
    </section>
  </div>;
}
