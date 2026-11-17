"use client";

import { useEffect, useState } from "react";
import { apiEnabled, apiJson } from "@/lib/api";
import { product } from "@/lib/config";
import type { ToolManifest } from "@/lib/types";
import { runTool } from "./workbenchRun";

type Operation = "Compress" | "Resize" | "Convert";
type ImageResult = {
  operation: Operation; source_format: string; output_format: string;
  original_width: number; original_height: number; width: number; height: number;
  before_bytes: number; after_bytes: number; file_id: string; file_name: string;
};
const operations: Operation[] = ["Compress", "Resize", "Convert"];
const formats = ["WEBP", "JPEG", "PNG"];
const formatSize = (bytes: number) => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function ImageWorkbench({ tool }: { tool: ToolManifest }) {
  const [file, setFile] = useState<File>();
  const [sourcePreview, setSourcePreview] = useState("");
  const [resultPreview, setResultPreview] = useState("");
  const [operation, setOperation] = useState<Operation>("Compress");
  const [format, setFormat] = useState("WEBP");
  const [quality, setQuality] = useState("80");
  const [maxWidth, setMaxWidth] = useState("1200");
  const [maxHeight, setMaxHeight] = useState("");
  const [result, setResult] = useState<ImageResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) { setSourcePreview(""); return; }
    const url = URL.createObjectURL(file);
    setSourcePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!result?.file_id) { setResultPreview(""); return; }
    let disposed = false;
    let url = "";
    fetch(`/api/files/${result.file_id}/download`, { credentials: "include" })
      .then((response) => response.ok ? response.blob() : Promise.reject(new Error("Preview unavailable")))
      .then((blob) => {
        if (disposed) return;
        url = URL.createObjectURL(blob);
        setResultPreview(url);
      }).catch(() => { if (!disposed) setResultPreview(""); });
    return () => { disposed = true; if (url) URL.revokeObjectURL(url); };
  }, [result?.file_id]);

  function choose(incoming?: File) {
    if (!incoming) return;
    if (!/\.(png|jpe?g|webp)$/i.test(incoming.name) || !incoming.size
        || incoming.size > product.plans.free.maxFileMb * 1024 * 1024) {
      setFile(undefined); setResult(undefined);
      setError(`Choose one PNG, JPEG, or WebP image up to ${product.plans.free.maxFileMb} MB.`);
      return;
    }
    setFile(incoming); setResult(undefined); setError("");
  }

  async function run() {
    if (!file || busy || !apiEnabled) return;
    setBusy(true); setError(""); setResult(undefined);
    try {
      const form = new FormData(); form.set("file", file);
      const uploaded = await apiJson<{ id: string }>("/files", { method: "POST", body: form });
      const options = { operation, ...(operation === "Resize" ? { max_width: maxWidth, max_height: maxHeight } : {}),
        ...(operation === "Convert" ? { format } : {}), quality };
      setResult(await runTool<ImageResult>(tool.slug, { file: uploaded.id }, options));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not process the image.");
    } finally {
      setBusy(false);
    }
  }

  const reduction = result ? (result.before_bytes - result.after_bytes) / result.before_bytes * 100 : 0;
  return <div className="space-y-5">
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <form className="card work-card space-y-4" onSubmit={(event) => { event.preventDefault(); void run(); }}>
        <h2>Prepare your image</h2>
        <label className="block"><span className="field-label">PNG, JPEG, or WebP image</span>
          <input className="field" type="file" accept=".png,.jpg,.jpeg,.webp" disabled={!apiEnabled || busy}
            onChange={(event) => { choose(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
        </label>
        {file && <p className="text-sm font-semibold break-all">{file.name} · {formatSize(file.size)}</p>}
        <div className="chip-row" role="group" aria-label="Image task">
          {operations.map((choice) => <button className={`option-chip ${operation === choice ? "selected" : ""}`}
            key={choice} type="button" aria-pressed={operation === choice} disabled={busy}
            onClick={() => { setOperation(choice); setResult(undefined); }}>{choice}</button>)}
        </div>
        {operation === "Resize" && <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="field-label">Maximum width (px)</span>
            <input className="field" type="number" min={1} max={8000} step={1} value={maxWidth} disabled={busy}
              onChange={(event) => { setMaxWidth(event.target.value); setResult(undefined); }} /></label>
          <label><span className="field-label">Maximum height (px)</span>
            <input className="field" type="number" min={1} max={8000} step={1} value={maxHeight} disabled={busy}
              onChange={(event) => { setMaxHeight(event.target.value); setResult(undefined); }} /></label>
          <p className="muted text-sm sm:col-span-2">Keeps the original proportions and never enlarges a small image.</p>
        </div>}
        {operation === "Convert" && <label className="block"><span className="field-label">Output format</span>
          <select className="field" value={format} disabled={busy} onChange={(event) => { setFormat(event.target.value); setResult(undefined); }}>
            {formats.map((choice) => <option key={choice} value={choice}>{choice === "WEBP" ? "WebP" : choice}</option>)}
          </select>
          {format === "JPEG" && <span className="muted text-xs">Transparent areas become white in JPEG.</span>}
        </label>}
        {(operation === "Compress" || (operation === "Convert" && format !== "PNG")) && <label className="block">
          <span className="field-label">Quality: {quality}</span>
          <input className="w-full" type="range" min={30} max={95} value={quality} disabled={busy}
            onChange={(event) => { setQuality(event.target.value); setResult(undefined); }} />
          <span className="muted text-xs">PNG uses lossless optimization; quality applies to JPEG and WebP.</span>
        </label>}
        <button className="btn btn-primary" type="submit" disabled={!apiEnabled || !file || busy || (operation === "Resize" && !maxWidth && !maxHeight)}>
          {busy ? "Processing…" : `${operation} image`}
        </button>
        {!apiEnabled && <p className="notice">Connect the Toolkit API to use this tool.</p>}
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <p className="muted text-xs">Your image is stored privately for up to 24 hours. Files are not sent to the AI provider.</p>
      </form>
      <section className="card work-card space-y-3">
        <h2>Original</h2>
        {sourcePreview ? <img className="max-h-80 w-full rounded-lg border border-border object-contain" src={sourcePreview} alt="Original image preview" />
          : <p className="muted">Choose an image to preview it here.</p>}
      </section>
    </div>
    {result && <section className="card work-card space-y-4" aria-label="Image result">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2>{result.operation} result</h2>
          <p className="muted text-sm">{result.source_format} {result.original_width} × {result.original_height} → {result.output_format} {result.width} × {result.height}</p>
          <p className="muted text-sm">{formatSize(result.before_bytes)} → {formatSize(result.after_bytes)}
            {result.operation === "Compress" && (reduction > 0 ? ` · ${reduction.toFixed(1)}% smaller` : " · original kept because optimization was not smaller")}</p>
        </div>
        <a className="btn btn-primary" href={`/api/files/${result.file_id}/download`}>Download image ↓</a>
      </div>
      {resultPreview && <img className="max-h-96 w-full rounded-lg border border-border object-contain" src={resultPreview} alt="Processed image preview" />}
    </section>}
  </div>;
}
