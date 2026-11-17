"use client";

import { useState } from "react";
import { aiEnabled, apiEnabled } from "@/lib/api";
import type { ToolManifest } from "@/lib/types";
import { downloadText, runTool } from "./workbenchRun";

const purposes = {
  "Meeting Request": "Request a meeting to discuss [topic] and ask for a convenient time.",
  "Business Proposal": "Introduce a proposal for [project] and ask to discuss next steps.",
  "Client Follow-up": "Follow up on [conversation] and ask whether the client has any updates.",
  "Payment Reminder": "Send a polite reminder about [invoice number] and ask for a payment update.",
  "Thank You": "Thank the recipient for [reason].",
  "Project Update": "",
};
const projectFields = {
  project_name: { label: "Project name", placeholder: "Toolkit", limit: 120, required: true },
  progress: { label: "Progress", placeholder: "Completed invoice export and verified the PDF layout.", limit: 2000, required: true },
  open_items: { label: "Open items", placeholder: "The team still needs to review email drafts.", limit: 2000, required: false },
  next_steps: { label: "Next steps", placeholder: "Review the drafts and share feedback by Friday.", limit: 2000, required: false },
};
const refinements = { shorter: "Make shorter", professional: "More professional", friendlier: "Make friendlier", expand: "Expand details" };
const contacts = { recipient_name: "Recipient name", recipient_company: "Recipient company", sender_name: "Sender name", sender_company: "Sender company" };
type Draft = { subject: string; body: string; demo: boolean };

export function EmailWriterWorkbench({ tool }: { tool: ToolManifest }) {
  const [mode, setMode] = useState<"New" | "Reply">("New");
  const [context, setContext] = useState("");
  const [original, setOriginal] = useState("");
  const [purpose, setPurpose] = useState("");
  const [people, setPeople] = useState<Record<string, string>>({});
  const [tone, setTone] = useState("Professional");
  const [length, setLength] = useState("Medium");
  const [project, setProject] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastRequest, setLastRequest] = useState<{ inputs: Record<string, string>; options: Record<string, string> }>();

  async function run(inputs: Record<string, string>, options: Record<string, string>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await runTool<Draft>(tool.slug, inputs, options);
      setDraft(next);
      if (!options.refinement) setLastRequest({ inputs, options });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create a draft.");
    } finally {
      setBusy(false);
    }
  }

  const isUpdate = mode === "New" && purpose === "Project Update";
  const ready = isUpdate ? !!(project.project_name?.trim() && project.progress?.trim())
    : !!context.trim() && (mode !== "Reply" || !!original.trim());
  const draftText = draft ? `Subject: ${draft.subject}\n\n${draft.body}` : "";
  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <form className="card work-card space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (busy || !ready) return;
      const details: Record<string, string> = mode === "Reply" ? { original_email: original } : { purpose, ...(isUpdate ? project : {}) };
      void run({ context: isUpdate ? "" : context, ...people, ...details }, { mode, tone, length });
    }}>
      <h2>Write an email</h2>
      <div className="chip-row" role="group" aria-label="Email mode">
        {(["New", "Reply"] as const).map((choice) => <button key={choice} type="button" disabled={busy}
          className={`option-chip ${mode === choice ? "selected" : ""}`} aria-pressed={mode === choice}
          onClick={() => setMode(choice)}>{choice === "New" ? "New email" : "Reply to an email"}</button>)}
      </div>
      {mode === "Reply" ? <label className="block"><span className="field-label">Original email</span>
        <textarea className="field" rows={5} required maxLength={16000} value={original} onChange={(event) => setOriginal(event.target.value)} />
      </label> : <>
        <label className="block"><span className="field-label">Purpose</span>
          <select className="field" value={purpose} onChange={(event) => {
            const next = event.target.value as keyof typeof purposes;
            if (!context.trim() || context === purposes[purpose as keyof typeof purposes]) setContext(purposes[next] || "");
            setPurpose(next);
          }}><option value="">Custom email</option>{Object.keys(purposes).map((key) => <option key={key}>{key}</option>)}</select>
        </label>
      </>}
      <details className="rounded-lg border border-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Sender and recipient details</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {Object.entries(contacts).map(([key, label]) => <label key={key}><span className="field-label">{label}</span>
              <input className="field" maxLength={120} value={people[key] || ""} onChange={(event) => setPeople({ ...people, [key]: event.target.value })} />
            </label>)}
          </div>
      </details>
      {isUpdate ? Object.entries(projectFields).map(([key, field]) => <label key={key} className="block">
        <span className="field-label">{field.label}{!field.required && " (optional)"}</span>
        {key === "project_name" ? <input className="field" required maxLength={field.limit}
          placeholder={field.placeholder} value={project[key] || ""} onChange={(event) => setProject({ ...project, [key]: event.target.value })} />
          : <textarea className="field" rows={2} required={field.required} maxLength={field.limit}
            placeholder={field.placeholder} value={project[key] || ""} onChange={(event) => setProject({ ...project, [key]: event.target.value })} />}
      </label>) : <label className="block"><span className="field-label">{mode === "Reply" ? "What should the reply say?" : "What should the email say?"}</span>
        <textarea className="field" rows={5} required maxLength={4000} value={context} onChange={(event) => setContext(event.target.value)} />
      </label>}
      <div className="grid grid-cols-2 gap-3">
        <label><span className="field-label">Tone</span><select className="field" value={tone} onChange={(event) => setTone(event.target.value)}>
          {tool.options.find((option) => option.id === "tone")?.values.map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <label><span className="field-label">Length</span><select className="field" value={length} onChange={(event) => setLength(event.target.value)}>
          {["Short", "Medium", "Long"].map((value) => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      <button type="submit" className="btn btn-primary" disabled={!apiEnabled || busy || !ready}>
        {busy ? "Working…" : mode === "Reply" ? "Draft reply" : "Draft email"}
      </button>
      <p className="muted text-sm">{!apiEnabled ? "Connect the Toolkit API to draft an email." : aiEnabled ? "Your text is sent to the configured AI provider when you run the tool." : "Template mode works best with a preset purpose or a simple request."}</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
    </form>
    <section className="card work-card min-w-0 space-y-4" aria-busy={busy}>
      <h2>Your draft</h2>
      {draft ? <>
        {draft.demo && <p className="muted text-sm">Template draft</p>}
        <label className="block"><span className="field-label">Subject</span>
          <input className="field" maxLength={240} disabled={busy} value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} />
        </label>
        <label className="block"><span className="field-label">Message</span>
          <textarea className="field" rows={12} maxLength={12000} disabled={busy} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
        </label>
        <div className="chip-row" role="group" aria-label="Refine draft">
          {Object.entries(refinements).filter(([refinement]) => !draft.demo || refinement !== "expand").map(([refinement, label]) => <button key={refinement} type="button" className="option-chip"
            disabled={busy || !draft.subject.trim() || !draft.body.trim()} onClick={() => run(
              { context: "Refine the current draft.", subject: draft.subject, body: draft.body }, { refinement },
            )}>{label}</button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={async () => {
            try { await navigator.clipboard.writeText(draftText); setNotice("Draft copied."); }
            catch { setNotice("Clipboard unavailable. You can download the draft."); }
          }}>Copy draft</button>
          <button type="button" className="btn btn-secondary" onClick={() => downloadText("email-draft.txt", draftText)}>Download TXT</button>
          <button type="button" className="btn btn-secondary" disabled={busy || !lastRequest}
            onClick={() => lastRequest && run(lastRequest.inputs, lastRequest.options)}>Regenerate</button>
        </div>
        <p className="muted text-sm" role="status">{notice}</p>
      </> : <p className="muted">Your subject and message will appear here for review.</p>}
    </section>
  </div>;
}
