"use client";

import { useState } from "react";
import { aiEnabled, apiEnabled } from "@/lib/api";
import type { ToolManifest } from "@/lib/types";
import { downloadText, runTool } from "./workbenchRun";

type Action = { task: string; owner: string | null; due_date: string | null };
type Notes = { summary: string; decisions: string[]; action_items: Action[]; open_questions: string[] };

function asText(notes: Notes) {
  return ["Meeting notes", "", "Summary", notes.summary, "", "Decisions",
    ...(notes.decisions.length ? notes.decisions.map((item) => `• ${item}`) : ["None recorded."]),
    "", "Action items", ...(notes.action_items.length ? notes.action_items.map((item) =>
      `• ${item.task} — Owner: ${item.owner || "Not specified"}; Due: ${item.due_date || "Not specified"}`) : ["None recorded."]),
    "", "Open questions", ...(notes.open_questions.length ? notes.open_questions.map((item) => `• ${item}`) : ["None recorded."])]
    .join("\n");
}

export function MeetingNotesWorkbench({ tool }: { tool: ToolManifest }) {
  const [transcript, setTranscript] = useState("");
  const [notes, setNotes] = useState<Notes>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run() {
    if (!transcript.trim() || busy || !apiEnabled || !aiEnabled) return;
    setBusy(true); setError(""); setNotice(""); setNotes(undefined);
    try {
      setNotes(await runTool<Notes>(tool.slug, { transcript }, {}));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not prepare meeting notes.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <form className="card work-card space-y-4" onSubmit={(event) => { event.preventDefault(); void run(); }}>
      <h2>Prepare meeting notes</h2>
      <p className="muted text-sm">Paste a meeting transcript. Include speaker names if you want them reflected in the action items.</p>
      <label className="block"><span className="field-label">Meeting transcript</span>
        <textarea className="field" rows={16} required maxLength={20000} value={transcript} disabled={busy}
          placeholder="Alex: We agreed to send the revised proposal by Friday. Priya: I’ll update the budget…"
          onChange={(event) => { setTranscript(event.target.value); setNotes(undefined); setError(""); }} />
      </label>
      <p className="muted text-xs">{transcript.length.toLocaleString()} / 20,000 characters</p>
      <button className="btn btn-primary" type="submit" disabled={busy || !transcript.trim() || !apiEnabled || !aiEnabled}>
        {busy ? "Preparing notes…" : "Create meeting notes"}
      </button>
      <p className="muted text-sm">{!apiEnabled ? "Connect the Toolkit API to use this tool." : !aiEnabled
        ? "Configure an AI provider to use this tool." : "Your transcript is sent to the configured AI provider when you run the tool. Review the notes before sharing."}</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
    </form>
    <section className="card work-card min-w-0 space-y-5" aria-busy={busy} aria-live="polite">
      <h2>Your meeting notes</h2>
      {notes ? <>
        <div><h3 className="font-semibold">Summary</h3><p className="mt-2 whitespace-pre-wrap">{notes.summary}</p></div>
        <div><h3 className="font-semibold">Decisions</h3>{notes.decisions.length
          ? <ul className="mt-2 list-disc space-y-1 pl-5">{notes.decisions.map((item, index) => <li key={index}>{item}</li>)}</ul>
          : <p className="muted mt-2">None recorded.</p>}</div>
        <div><h3 className="font-semibold">Action items</h3>{notes.action_items.length
          ? <ul className="mt-2 space-y-3">{notes.action_items.map((item, index) => <li key={index} className="rounded-lg border border-border p-3">
              <strong>{item.task}</strong><p className="muted mt-1 text-sm">Owner: {item.owner || "Not specified"} · Due: {item.due_date || "Not specified"}</p>
            </li>)}</ul> : <p className="muted mt-2">None recorded.</p>}</div>
        <div><h3 className="font-semibold">Open questions</h3>{notes.open_questions.length
          ? <ul className="mt-2 list-disc space-y-1 pl-5">{notes.open_questions.map((item, index) => <li key={index}>{item}</li>)}</ul>
          : <p className="muted mt-2">None recorded.</p>}</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={async () => {
            try { await navigator.clipboard.writeText(asText(notes)); setNotice("Notes copied."); }
            catch { setNotice("Clipboard unavailable. Download the notes instead."); }
          }}>Copy notes</button>
          <button type="button" className="btn btn-secondary" onClick={() => downloadText("meeting-notes.txt", asText(notes))}>Download TXT</button>
        </div>
        {notice && <p className="muted text-sm" role="status">{notice}</p>}
      </> : <p className="muted">Your summary, decisions, action items, and open questions will appear here.</p>}
    </section>
  </div>;
}
