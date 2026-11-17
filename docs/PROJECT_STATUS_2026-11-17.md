# Toolkit project handoff — 17 November 2026

## Project overview

Toolkit is a browser-based collection of practical business tools for PDFs, invoices, document and spreadsheet analysis, and writing. It is aimed at individuals and small teams that want to complete routine office tasks in one place. The current stage is a local functional preview, not a public launch.

Suggested goal for the next two weeks: make the already working tools reliable and accurately presented, then prepare a private hosted staging environment for review.

## Stack

- Web: Next.js 16, React 19, TypeScript, Tailwind CSS 3, and substantial hand-written CSS in `apps/web/app/globals.css`.
- API: Python Flask in `apps/api`; handles uploads, PDF processing, invoice/quote generation, extraction, email writing, spreadsheet analysis, AI calls, run history, and authentication endpoints.
- Shared package: `packages/shared/manifest.schema.json` only; it defines the tool manifest shape and is not a built TypeScript package.
- Database: SQLite for local development; Alembic migrations; PostgreSQL required by hosted staging configuration.
- Auth: email link and optional Google OAuth are implemented; local guest testing currently bypasses sign-in for tools.
- Storage: encrypted local files in development with 24-hour expiry; S3 support for hosted environments. No verified private hosted staging site is recorded in this repository.

## State of the 12 listed tools

| Tool | State |
| --- | --- |
| Merge PDF | Working with connected local API. |
| Chat with a document | Working with configured AI provider; sample fallback without it. |
| Email and reply writer | Working with configured AI provider; template fallback without it. |
| Spreadsheet analyst | Working with configured AI provider for custom questions; suggested calculations work locally. |
| Invoice and quote maker | Working PDF generation and document numbering. |
| Invoice data extractor | Working extraction and editable CSV review. |
| Image toolkit | Not started; directory/page placeholder. |
| Rewrite, proofread, translate | Not started; directory/page placeholder. |
| Meeting notes | Not started; directory/page placeholder. |
| QR code and short link | Not started; directory/page placeholder. |
| Report writer | Not started; directory/page placeholder. |
| Website audit | Not started; directory/page placeholder. |

Six additional PDF sub-jobs are linked from the Merge PDF family: Compress PDF, Split PDF, PDF to Word, Word to PDF, Reorder PDF, and PDF to images. They have processing handlers but are hidden from the main 12-tool directory.

## Pages

- `/`: designed landing page; some preview copy is stale.
- `/tools`: functional search and directory; intro copy is stale.
- `/tools/[slug]`: functional for implemented tools; planned tools show a placeholder.
- `/pricing`: designed comparison of placeholder plans; no billing.
- `/dashboard`: functional recent results and downloads in guest testing; account features exist for signed-in mode.
- `/login`: implemented email-link/optional Google UI, but redirects to `/tools` while guest testing is enabled.

## What bothers me

- Several visible statements still claim there are no real uploads or only four preview tools, while the connected local API processes real files.
- The invoice and extractor manifests have no explicit status, while other tools use `preview` or `planned`.
- `ToolWorkbench.tsx` mixes multiple large workflows in one file, making changes and review harder.
- Hosted staging has not been verified; production depends on PostgreSQL, private S3 storage, SMTP, and operational checks.
- AI interpretation can be imperfect; the spreadsheet tests found two planner mistakes that were corrected, and more varied workbooks should be tested.

## Top three priorities

1. Align copy and manifest statuses with current behavior; remove misleading preview text.
2. Run a focused end-to-end regression across the six working listed tools and PDF sub-jobs, including realistic files and failure cases.
3. Set up a private hosted staging environment and verify storage, sign-in, AI, worker, expiry cleanup, and downloads before expanding the planned catalog.

## Requested file contents

### `apps/web/lib/registry.ts`

```ts
import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { ToolManifest } from "./types";

const directory = path.join(process.cwd(), "sample-data", "manifests");

export function getTools(): ToolManifest[] {
  return fs.readdirSync(directory).filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(fs.readFileSync(path.join(directory, file), "utf8")) as ToolManifest)
    .sort((a, b) => b.popularity - a.popularity);
}
export function getTool(slug: string): ToolManifest | undefined { return getTools().find((tool) => tool.slug === slug); }
export function getListedTools(): ToolManifest[] { return getTools().filter((tool) => tool.listed !== false); }
```

### `apps/web/lib/config.ts`

```ts
export const product = {
  name: "Toolkit",
  tagline: "Good work, without the busywork.",
  plans: {
    free: { utilityRunsPerDay: 5, aiCreditsPerMonth: 10, maxFileMb: 10 },
    pro: { monthlyUsd: 20, aiCreditsPerMonth: 1000, maxFileMb: 100 }
  },
  features: { ads: false, upgrades: true }
} as const;
```

### `apps/web/app/layout.tsx`

```tsx
import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";
import { getListedTools } from "@/lib/registry";
import { product } from "@/lib/config";

export const metadata: Metadata = { title: { default: product.name, template: `%s | ${product.name}` }, description: "A growing library of useful tools for documents, data, writing, and the web." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      {/* Browser extensions such as Grammarly can add body attributes before hydration. */}
      <body suppressHydrationWarning>
        <Header tools={getListedTools()} />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
```

### `apps/web/components/tool/ToolWorkbench.tsx`

```tsx
"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import type { ChangeEvent, DragEvent } from "react";
import type { ToolManifest } from "@/lib/types";
import { product } from "@/lib/config";
import { AdSlot } from "@/components/shell/AdSlot";
import { UpgradePrompt } from "@/components/shell/UpgradePrompt";
import { EmailWriterWorkbench } from "./EmailWriterWorkbench";
import { SpreadsheetWorkbench } from "./SpreadsheetWorkbench";
import { ExtractorWorkbench } from "./ExtractorWorkbench";
import { InvoiceWorkbench } from "./InvoiceWorkbench";
import { aiEnabled, apiEnabled, apiJson, guestTesting, usageLimitsEnabled } from "@/lib/api";

type Phase = "empty" | "selected" | "running" | "done" | "error" | "limit";
const formatSize = (size: number) => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
function describeCompression(before: number, after: number) {
  if (after === before) return `No size reduction with this setting. Original PDF kept (${formatSize(before)}).`;
  const reduction = ((before - after) / before) * 100;
  return `${formatSize(before)} → ${formatSize(after)} · ${reduction < 0.1 ? "<0.1" : reduction.toFixed(1)}% smaller`;
}
const pdfLabel: Record<string, string> = { "merge-pdf": "Merge PDFs", "split-pdf": "Split PDF", "compress-pdf": "Compress PDF", "reorder-pdf": "Reorder pages", "pdf-to-word": "Convert to Word", "word-to-pdf": "Convert to PDF", "pdf-to-images": "Export images" };

function DropZone({ accept, multiple, onFiles, label }: { accept?: string; multiple?: boolean; onFiles: (files: File[]) => void; label: string }) {
  const [dragging, setDragging] = useState(false);
  const acceptFiles = (files: File[]) => { onFiles(files); setDragging(false); };
  return <label className={`dropzone ${dragging ? "dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event: DragEvent<HTMLLabelElement>) => { event.preventDefault(); acceptFiles(Array.from(event.dataTransfer.files)); }}>
    <input type="file" accept={accept} multiple={multiple} aria-label={label} onChange={(event: ChangeEvent<HTMLInputElement>) => { acceptFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
    <span><span className="upload-icon" aria-hidden="true">↑</span><strong>Drop files here or browse files</strong><small>{accept?.includes("pdf") && !accept.includes("doc") ? "PDF only" : accept?.includes("csv") ? "CSV or Excel" : accept?.includes("doc") ? "PDF or Word" : "Supported file types"} · up to {product.plans.free.maxFileMb} MB each</small></span>
  </label>;
}

function FileRows({ files, setFiles }: { files: File[]; setFiles: (files: File[]) => void }) {
  const [menu, setMenu] = useState<number | null>(null);
  const move = (from: number, to: number) => { if (to < 0 || to >= files.length) return; const next = [...files]; [next[from], next[to]] = [next[to], next[from]]; setFiles(next); setMenu(null); };
  return <div className="file-list"><span className="field-label">Files {files.length > 1 ? `(${files.length})` : ""}</span>{files.map((file, index) => <div className="file-row" key={`${file.name}-${file.size}-${index}`}><span className="file-badge">{file.name.split(".").pop()?.slice(0, 4).toUpperCase()}</span><div className="file-meta"><strong>{file.name}</strong><small>{formatSize(file.size)}</small></div><div className="file-actions"><button type="button" className="icon-button" aria-label={`Actions for ${file.name}`} aria-expanded={menu === index} onClick={() => setMenu(menu === index ? null : index)}>···</button>{menu === index && <div className="file-menu"><button type="button" disabled={index === 0} onClick={() => move(index, index - 1)}>Move up</button><button type="button" disabled={index === files.length - 1} onClick={() => move(index, index + 1)}>Move down</button><button type="button" onClick={() => { setFiles(files.filter((_, position) => position !== index)); setMenu(null); }}>Remove</button></div>}</div></div>)}</div>;
}

function PrivacyNote() { return <p className="privacy-note">Preview only: files are not uploaded or processed. At launch, private encrypted storage and scheduled deletion after 24 hours must be implemented.</p>; }
function SideRail({ tool }: { tool: ToolManifest }) { const hasFile = tool.inputs.some((input) => input.kind === "file"); return <aside className="tool-side"><div className="card side-card"><h3>Privacy by design</h3><p>{hasFile ? apiEnabled ? "Uploaded files are encrypted in local development storage and scheduled for deletion after 24 hours. Production requires private encrypted S3 storage." : "This preview uses sample data only. Real uploads are disabled. The launch plan calls for private, encrypted files and deletion after 24 hours." : "This preview keeps text in your browser unless the AI provider is enabled."}</p></div><div className="card side-card"><h3>Quick guide</h3><ol><li>Add your input</li><li>Choose any options</li><li>Run and review the result</li></ol>{usageLimitsEnabled && tool.type === "ai" && <p style={{ marginTop: 10 }}>{tool.credits} {tool.credits === 1 ? "credit" : "credits"} per planned run</p>}</div><AdSlot placement="beside-result" /></aside>; }
function Progress({ value, label }: { value: number; label: string }) { return <div role="status" aria-live="polite"><p className="muted" style={{ fontSize: 13 }}>{label} · {value}%</p><div className="progress-track"><div className="progress-fill" style={{ width: `${value}%` }} /></div></div>; }
function SendToTool() { const [open, setOpen] = useState(false); return <div style={{ position: "relative" }}><button className="btn btn-quiet" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Send to another tool ⌄</button>{open && <div className="file-menu" style={{ left: 0, right: "auto", top: 45, minWidth: 190 }}><Link style={{ display: "block", padding: 9, fontSize: 13 }} href="/tools/chat-with-document">Chat with a document</Link><Link style={{ display: "block", padding: 9, fontSize: 13 }} href="/tools/spreadsheet-analyst">Spreadsheet analyst</Link></div>}</div>; }
function PreviewBadge() { return <span className="tag tag-neutral">SAMPLE RESULT</span>; }

function ChatWorkbench({ tool }: { tool: ToolManifest }) {
  const [file, setFile] = useState<File | null>(null); const [question, setQuestion] = useState(""); const [answer, setAnswer] = useState(""); const preview = useRef<HTMLDivElement>(null); const [page, setPage] = useState(1);
  return <><div className="tool-layout"><div><div className="card work-card shadow-card"><h2>Ask a document</h2><p className="help">Choose a file to see the sample summary and chat layout.</p><DropZone label={tool.inputs[0].label} accept={tool.inputs[0].accept} onFiles={(files) => setFile(files[0] || null)} />{file && <div className="file-row" style={{ marginTop: 17 }}><span className="file-badge">DOC</span><div className="file-meta"><strong>{file.name}</strong><small>{formatSize(file.size)}</small></div><button className="icon-button" type="button" aria-label="Remove file" onClick={() => setFile(null)}>×</button></div>}<PrivacyNote /><div className="notice" style={{ marginTop: 17 }}>This sample uses a fictional document and costs no credits.</div></div></div><SideRail tool={tool} /></div>
    <div className="card result-card" style={{ borderColor: "#DCE4F0" }}><PreviewBadge /><h2 style={{ marginTop: 12 }}>Document summary and chat</h2><p>Sample document: Service agreement · 4 pages</p><div className="preview-split"><div className="document-preview" ref={preview}><div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 13 }}><strong>Document preview</strong><span className="muted">Page {page} of 4</span></div><div className="doc-paper"><strong>Service agreement</strong><p>Page {page}</p><p>{page === 1 ? "This agreement sets out the project scope, timing, payment, and responsibilities of the parties." : page === 2 ? "The project is scheduled in two stages. The first deliverable is a draft for review." : "The parties will review the work, provide feedback, and follow the agreed payment schedule."}</p><hr style={{ border: "0", borderTop: "1px solid #DCE4F0", margin: "20px 0" }} /><p>Additional contract text is omitted from this interface preview.</p></div><div className="chip-row" style={{ justifyContent: "center", marginTop: 13 }}>{[1, 2, 3, 4].map((n) => <button type="button" key={n} className={`option-chip ${page === n ? "selected" : ""}`} onClick={() => setPage(n)}>{n}</button>)}</div></div><div className="chat-panel"><strong style={{ fontSize: 13 }}>Summary</strong><p style={{ fontSize: 13, lineHeight: 1.6 }}>This fictional agreement outlines a two-stage project, review period, and payment schedule. <button type="button" className="cite" onClick={() => { setPage(1); preview.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>p. 1</button> <button type="button" className="cite" onClick={() => { setPage(2); preview.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>p. 2</button></p><div className="chat-bubble">What are the main deadlines?</div><div className="chat-bubble">The sample agreement describes a first draft followed by a review stage. <button type="button" className="cite" onClick={() => { setPage(2); preview.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>p. 2</button></div>{answer && <div className="chat-bubble">{answer} <button type="button" className="cite" onClick={() => setPage(2)}>p. 2</button></div>}<label className="field-label" htmlFor="chat-question">Ask a follow-up</label><input id="chat-question" className="field" placeholder="Ask about this sample document..." value={question} onChange={(event) => setQuestion(event.target.value)} /><button className="btn btn-primary" style={{ marginTop: 9 }} disabled={!question.trim()} onClick={() => { setAnswer("This preview uses a fixed sample answer. A real document run will answer from your file and cite its pages."); setQuestion(""); }}>Ask sample question →</button></div></div></div>
  </>;
}

type PagePreview = { page: number; image?: string };
type ApiRun = { id: string; status: string; progress?: number; result?: Record<string, number | string>; error?: string };

function PdfWorkbenchComplete({ tool }: { tool: ToolManifest }) {
  const [files, setFiles] = useState<File[]>([]);
  const [phase, setPhase] = useState<Phase>("empty");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [runs, setRuns] = useState(0);
  const [result, setResult] = useState<ApiRun["result"]>();
  const [option, setOption] = useState(tool.options[0]?.values[0] || "");
  const [pages, setPages] = useState<PagePreview[]>([]);
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [previewFileId, setPreviewFileId] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const pageJob = tool.slug === "split-pdf" || tool.slug === "reorder-pdf";
  const needTwo = tool.slug === "merge-pdf";
  const canRun = files.length >= (needTwo ? 2 : 1) && (!pageJob || !previewLoading) && (tool.slug !== "split-pdf" || selectedPages.length > 0);

  const upload = async (file: File): Promise<string> => {
    const form = new FormData(); form.append("file", file);
    const response = await fetch("/api/files", { method: "POST", credentials: "include", body: form });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Upload failed");
    return payload.id;
  };

  const chooseFiles = (incoming: File[]) => {
    if (!incoming.length) return;
    const accept = tool.inputs[0]?.accept || "";
    if (incoming.some((file) => file.size > product.plans.free.maxFileMb * 1024 * 1024)) { setError(`Files must be under ${product.plans.free.maxFileMb} MB in this preview.`); setPhase("error"); return; }
    if (incoming.some((file) => accept.includes("pdf") && !accept.includes("doc") ? !file.name.toLowerCase().endsWith(".pdf") : accept.includes("doc") && !accept.includes("pdf") ? !/\.docx?$/i.test(file.name) : false)) { setError("Choose a supported file type for this PDF job."); setPhase("error"); return; }
    const next = tool.inputs[0]?.multiple ? [...files, ...incoming] : incoming.slice(0, 1);
    setFiles(next); setPhase("selected"); setError(""); setResult(undefined);
    setPreviewFileId("");
    if (pageJob) {
      const sample = [1, 2, 3, 4].map((page) => ({ page }));
      setPages(sample); setPageOrder(sample.map((item) => item.page)); setSelectedPages(sample.map((item) => item.page));
      if (apiEnabled) {
        setPreviewLoading(true);
        upload(next[0]).then(async (id) => {
          setPreviewFileId(id);
          const response = await apiJson<{ page_count: number; thumbnails: PagePreview[] }>(`/files/${id}/pages`);
          setPages(response.thumbnails);
          setPageOrder(response.thumbnails.map((item) => item.page));
          setSelectedPages(response.thumbnails.map((item) => item.page));
        }).catch((caught) => { setError(caught instanceof Error ? caught.message : "Could not preview PDF pages"); setPhase("error"); })
          .finally(() => setPreviewLoading(false));
      }
    }
  };

  const movePage = (index: number, direction: number) => {
    const target = index + direction; if (target < 0 || target >= pageOrder.length) return;
    const next = [...pageOrder]; [next[index], next[target]] = [next[target], next[index]]; setPageOrder(next);
  };

  const run = async () => {
    if (usageLimitsEnabled && runs >= 2 && !apiEnabled) { setPhase("limit"); return; }
    setPhase("running"); setProgress(10); setError("");
    if (!apiEnabled) {
      const timer = window.setInterval(() => setProgress((value) => {
        if (value >= 95) { window.clearInterval(timer); setPhase("done"); setRuns((count) => count + 1); return 100; }
        return value + 17;
      }), 300);
      return;
    }
    try {
      const ids = await Promise.all(files.map((file, index) => index === 0 && previewFileId ? Promise.resolve(previewFileId) : upload(file)));
      const inputs = needTwo ? { files: ids } : { file: ids[0] };
      const options: Record<string, unknown> = tool.options[0] ? { [tool.options[0].id]: option } : {};
      if (tool.slug === "split-pdf") options.ranges = selectedPages;
      if (tool.slug === "reorder-pdf") options.order = pageOrder;
      let response = await apiJson<ApiRun>(`/tools/${tool.slug}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inputs, options }) });
      for (let attempt = 0; response.status === "queued" || response.status === "running"; attempt++) {
        if (attempt >= 300) throw new Error("The job is taking longer than expected. Check its run status later.");
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        response = await apiJson<ApiRun>(`/runs/${response.id}`);
        setProgress(response.progress || 10);
      }
      if (response.status !== "done") throw new Error(response.error || "The job failed");
      setResult(response.result); setProgress(100); setPhase("done"); setRuns((count) => count + 1);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not complete the job"); setPhase("error"); }
  };

  const pageList = pageOrder.map((number) => pages.find((item) => item.page === number) || { page: number });
  return <>
    <div className="tool-layout"><div className="card work-card shadow-card">
      <h2>{tool.inputs[0]?.label || "Add files"}</h2>
      <p className="help">{needTwo ? "Choose at least two PDFs, then set their order." : pageJob ? "Choose a PDF and review its pages before continuing." : tool.slug === "pdf-to-word" ? "Convert a PDF with selectable text into an editable Word document. Review the spacing and page breaks before sharing." : "Choose a file and adjust any options."}</p>
      <DropZone accept={tool.inputs[0]?.accept} multiple={tool.inputs[0]?.multiple} onFiles={chooseFiles} label={tool.inputs[0]?.label || "Choose file"} />
      {!!files.length && <FileRows files={files} setFiles={(next) => { setFiles(next); setPhase(next.length ? "selected" : "empty"); if (!next.length) { setPages([]); setPreviewFileId(""); } }} />}
      {pageJob && !!files.length && <div className="option-group"><span className="field-label">{tool.slug === "split-pdf" ? "Select pages to export" : "Set the page order"} <span className="muted" style={{ fontWeight: 400 }}>({apiEnabled ? "your PDF" : "sample preview"})</span></span>
        {previewLoading && <p className="muted" role="status">Preparing page thumbnails...</p>}
        <div className="page-grid">{pageList.map((item, index) => <div className={`page-thumb ${selectedPages.includes(item.page) ? "selected" : ""}`} key={item.page}>
          {tool.slug === "split-pdf" ? <button type="button" className="page-paper" aria-pressed={selectedPages.includes(item.page)} aria-label={`Select page ${item.page}`} onClick={() => setSelectedPages((current) => current.includes(item.page) ? current.filter((page) => page !== item.page) : [...current, item.page])}>{item.image ? <img src={item.image} alt={`Preview of page ${item.page}`} /> : <span>Page {item.page}</span>}</button> : <div className="page-paper">{item.image ? <img src={item.image} alt={`Preview of page ${item.page}`} /> : <span>Page {item.page}</span>}</div>}
          <strong>Page {item.page}</strong>{tool.slug === "reorder-pdf" && <div className="page-order-actions"><button type="button" aria-label={`Move page ${item.page} earlier`} disabled={index === 0} onClick={() => movePage(index, -1)}>↑</button><button type="button" aria-label={`Move page ${item.page} later`} disabled={index === pageList.length - 1} onClick={() => movePage(index, 1)}>↓</button></div>}
        </div>)}</div>
      </div>}
      {tool.options.map((choice) => <div className="option-group" key={choice.id}><label className="field-label" htmlFor={`option-${choice.id}`}>{choice.label}</label>{choice.kind === "chips" ? <div className="chip-row" id={`option-${choice.id}`}>{choice.values.map((value) => <button type="button" className={`option-chip ${option === value ? "selected" : ""}`} aria-pressed={option === value} onClick={() => setOption(value)} key={value}>{value}</button>)}</div> : <select id={`option-${choice.id}`} className="field" value={option} onChange={(event) => setOption(event.target.value)}>{choice.values.map((value) => <option key={value}>{value}</option>)}</select>}</div>)}
      {tool.slug === "compress-pdf" && <p className="help">{option === "Best quality" ? "Optimizes the PDF without lowering image quality." : option === "Smallest file" ? "Reduces image resolution and quality more to save space." : "Reduces large images while keeping text and vector graphics sharp."}</p>}
      {phase === "error" && <div className="notice notice-error" role="alert">{error} <button type="button" className="text-link" onClick={() => setPhase(files.length ? "selected" : "empty")}>Try again</button></div>}
      {phase === "limit" && <UpgradePrompt reason="limit" />}
      {phase === "running" && <Progress value={progress} label={apiEnabled ? "Processing file" : "Preparing sample result"} />}
      <div className="action-row"><button type="button" className="btn btn-primary" disabled={!canRun || phase === "running" || phase === "limit"} onClick={run}>{phase === "running" ? "Working..." : `${pdfLabel[tool.slug]} ${needTwo && files.length ? `(${files.length})` : ""} →`}</button><span className="muted" style={{ fontSize: 12 }}>{usageLimitsEnabled ? "Free runs have a daily limit" : "No daily run cap during testing"}</span></div>
      {apiEnabled ? <p className="privacy-note">Files are encrypted in local storage and scheduled for deletion after 24 hours. Production uses private S3 storage.</p> : <PrivacyNote />}
    </div><SideRail tool={tool} /></div>
    {phase === "done" && <div className="card result-card shadow-card" role="status" aria-live="polite"><div className="result-top"><div>{!apiEnabled && <PreviewBadge />}<h2 style={{ marginTop: 12 }}>{tool.name} {apiEnabled ? "is ready" : "sample is ready"}</h2><p>{tool.slug === "compress-pdf" ? apiEnabled && result ? describeCompression(Number(result.before_bytes), Number(result.after_bytes)) : "Before 2.4 MB → after 1.7 MB (illustrative)" : apiEnabled ? `${result?.file_name || "Result file"} · ${formatSize(Number(result?.file_size || 0))}` : `${files.length} source files · no actual processing performed`}</p></div>{apiEnabled && result?.file_id ? <a className="btn btn-primary" href={`/api/files/${result.file_id}/download`}>Download file ↓</a> : <button type="button" className="btn btn-secondary" disabled>Download at launch</button>}</div><div className="result-actions"><SendToTool />{!apiEnabled && <span className="muted" style={{ fontSize: 12 }}>This result is sample data. Your files were not changed.</span>}</div>{usageLimitsEnabled && runs === 1 && <div style={{ marginTop: 16 }}><UpgradePrompt reason="save" /></div>}</div>}
  </>;
}

function AiFileWorkbench({ tool }: { tool: ToolManifest }) {
  const [file, setFile] = useState<File | null>(null);
  const [fileId, setFileId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [usage, setUsage] = useState(0);
  const run = async () => {
    if (!file) return;
    setWorking(true); setError("");
    try {
      let id = fileId;
      if (!id) {
        const form = new FormData(); form.append("file", file);
        const upload = await fetch("/api/files", { method: "POST", credentials: "include", body: form });
        const data = await upload.json();
        if (!upload.ok) throw new Error(data.error || "Upload failed");
        id = data.id; setFileId(id);
      }
      let response = await apiJson<ApiRun>(`/tools/${tool.slug}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inputs: { file: id, question } }) });
      for (let attempt = 0; ["queued", "running"].includes(response.status); attempt++) {
        if (attempt >= 300) throw new Error("Analysis is taking longer than expected.");
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        response = await apiJson<ApiRun>(`/runs/${response.id}`);
      }
      if (response.status !== "done") throw new Error(response.error || "Analysis failed");
      setAnswer(String(response.result?.text || "")); setUsage((value) => value + 1);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Analysis failed"); }
    finally { setWorking(false); }
  };
  return <><div className="tool-layout"><div className="card work-card shadow-card"><h2>{tool.name}</h2><p className="help">Upload a PDF or DOCX. The model answers from extracted text and cites page numbers. Scanned files need OCR.</p><DropZone label={tool.inputs[0].label} accept={tool.inputs[0].accept} onFiles={(incoming) => { setFile(incoming[0] || null); setFileId(""); setAnswer(""); setError(""); }} />{file && <div className="file-row" style={{ marginTop: 16 }}><span className="file-badge">{file.name.split(".").pop()?.toUpperCase()}</span><div className="file-meta"><strong>{file.name}</strong><small>{formatSize(file.size)}</small></div><button className="icon-button" type="button" aria-label="Remove file" onClick={() => { setFile(null); setFileId(""); setAnswer(""); }}>×</button></div>}<label className="field-label" htmlFor="ai-question" style={{ marginTop: 18 }}>Ask a question, or leave blank for a summary</label><textarea id="ai-question" className="field" maxLength={2000} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="For example: What are the main deadlines?" />{error && <p className="notice notice-error" role="alert">{error} {!guestTesting && error.toLowerCase().includes("sign in") && <Link className="text-link" href="/login">Sign in →</Link>}</p>}<div className="action-row"><button className="btn btn-primary" type="button" disabled={!file || working} onClick={run}>{working ? "Analysing..." : usage ? "Ask another question →" : "Analyse file →"}</button><span className="muted" style={{ fontSize: 12 }}>{usageLimitsEnabled ? `${tool.credits} credits per run` : "No Toolkit credits used"}</span></div><p className="privacy-note">Your file is stored privately for up to 24 hours. Extracted content is sent to the configured AI provider when you run this tool.</p></div><SideRail tool={tool} /></div>{answer && <div className="card result-card" role="status"><h2>Document answer</h2><p style={{ whiteSpace: "pre-wrap", marginTop: 18 }}>{answer}</p><div className="result-actions"><button className="btn btn-secondary" type="button" onClick={() => navigator.clipboard.writeText(answer)}>Copy answer</button></div></div>}</>;
}

function PlannedWorkbench({ tool }: { tool: ToolManifest }) { return <div className="tool-layout"><div className="card work-card"><span className="tag tag-neutral">PLANNED FOR VERSION 1</span><h2 style={{ marginTop: 16 }}>{tool.name}</h2><p className="help">This tool is listed in the launch plan. The shared manifest already supplies its directory entry and server-rendered page. Its processing experience will follow the first four tools.</p><Link className="btn btn-primary" href="/tools">Explore available previews →</Link></div><SideRail tool={tool} /></div>; }
export function ToolWorkbench({ tool }: { tool: ToolManifest }) { if (tool.status === "planned") return <PlannedWorkbench tool={tool} />; if (tool.ui === "pdf") return <PdfWorkbenchComplete key={tool.slug} tool={tool} />; if (tool.ui === "invoice") return <InvoiceWorkbench />; if (tool.ui === "extractor") return <ExtractorWorkbench />; if (tool.ui === "email") return <EmailWriterWorkbench tool={tool} />; if (tool.ui === "sheet") return <SpreadsheetWorkbench tool={tool} />; if (tool.ui === "chat" && apiEnabled && aiEnabled) return <AiFileWorkbench tool={tool} />; if (tool.ui === "chat") return <ChatWorkbench tool={tool} />; return <PlannedWorkbench tool={tool} />; }
```

### `package.json`

```json
{
  "name": "toolkit-platform",
  "private": true,
  "workspaces": ["apps/web"],
  "scripts": {
    "dev": "node scripts/dev.mjs",
    "dev:web": "npm run dev -w apps/web",
    "build": "npm run build -w apps/web",
    "typecheck": "npm run typecheck -w apps/web"
  }
}
```

### Directory tree (Windows equivalent of `tree apps packages -I node_modules -I .next -L 3`)

```text
apps/
  api/
    app/
      __init__.py
      ai_gateway.py
      config.py
      database.py
      email_writer.py
      invoice.py
      invoice_extract.py
      invoice_labels.py
      limits.py
      models.py
      processing.py
      registry.py
      routes.py
      runs.py
      security.py
      spreadsheet_analysis.py
      spreadsheets.py
      storage.py
    migrations/
      versions/
      env.py
      script.py.mako
    tests/
      conftest.py
      test_ai_gateway_integration.py
      test_ai_processing.py
      test_api.py
      test_invoice.py
      test_invoice_extract.py
      test_pdf_processing.py
      test_tonm_workflows.py
    alembic.ini
    cleanup.py
    Dockerfile
    pyproject.toml
    toolkit-dev.sqlite3
    worker.py
  web/
    app/
      dashboard/
      login/
      pricing/
      tools/
      globals.css
      layout.tsx
      page.tsx
    components/
      shell/
      tool/
      ui/
    lib/
      api.ts
      config.ts
      registry.ts
      types.ts
      utils.ts
    public/
      spreadsheet-sample.csv
    sample-data/
      manifests/
    AGENTS.md
    components.json
    next-env.d.ts
    next.config.ts
    package.json
    postcss.config.js
    tailwind.config.ts
    tsconfig.json
    tsconfig.tsbuildinfo
packages/
  shared/
    manifest.schema.json
```
