"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiEnabled, apiJson, guestTesting } from "@/lib/api";

export function SaveToolButton({ slug }: { slug: string }) {
  const [signedIn, setSignedIn] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!apiEnabled || guestTesting) return;
    apiJson<{ authenticated: boolean }>("/me").then(async (account) => {
      setSignedIn(account.authenticated);
      if (account.authenticated) setSaved((await apiJson<string[]>("/me/favourites")).includes(slug));
    }).catch(() => {});
  }, [slug]);
  if (!apiEnabled || guestTesting) return null;
  if (!signedIn) return <Link className="text-link" href="/login">Sign in to save this tool</Link>;
  return <span><button type="button" className="btn btn-secondary" disabled={busy} aria-pressed={saved} onClick={async () => {
    setBusy(true);
    try {
      await apiJson("/me/favourites", { method: saved ? "DELETE" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: slug }) });
      setSaved(!saved); setError("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not save tool");
    } finally { setBusy(false); }
  }}>{saved ? "★ Saved" : "☆ Save tool"}</button>{error && <span className="notice notice-error" role="alert">{error}</span>}</span>;
}
