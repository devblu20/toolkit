"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiEnabled, apiJson, guestTesting, wordToPdfAvailable, websiteAuditAvailable } from "@/lib/api";

type Account = { authenticated: boolean; user?: { email: string }; plan: string; usage_limits_enabled: boolean; credits_left: number | null; limits: { credits: number } };
type History = { id: string; tool: string; status: string; started_at: string; result?: { file_id?: string; number?: string } };
const labels: Record<string, string> = { "merge-pdf": "Merge PDF", "split-pdf": "Split PDF", "compress-pdf": "Compress PDF", "reorder-pdf": "Reorder PDF", "pdf-to-word": "PDF to Word", "word-to-pdf": "Word to PDF", "pdf-to-images": "PDF to images", "email-writer": "Email writer", "invoice-maker": "Invoice and quote maker", "data-extractor": "Invoice data extractor", "spreadsheet-analyst": "Spreadsheet analyst", "chat-with-document": "Chat with a document", "rewrite-proofread-translate": "Rewrite, proofread, translate", "image-toolkit": "Image toolkit" };

function HistoryTool({ run }: { run: History }) {
  const label = `${labels[run.tool] || run.tool}${run.result?.number ? ` · ${run.result.number}` : ""}`;
  return (run.tool === "word-to-pdf" && !wordToPdfAvailable) || (run.tool === "website-audit" && !websiteAuditAvailable)
    ? <span>{label} · unavailable in this environment</span>
    : <Link href={`/tools/${run.tool}`}>{label}</Link>;
}

export function DashboardContent() {
  const [account, setAccount] = useState<Account | null>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!apiEnabled) return;
    apiJson<Account>("/me").then(async (person) => {
      setAccount(person);
      if (guestTesting) {
        setHistory(await apiJson<History[]>("/me/history"));
      } else if (person.authenticated) {
        const [runs, saved] = await Promise.all([apiJson<History[]>("/me/history"), apiJson<string[]>("/me/favourites")]);
        setHistory(runs); setFavourites(saved);
      }
    }).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load your account"));
  }, []);
  const visibleFavourites = favourites.filter((slug) => (wordToPdfAvailable || slug !== "word-to-pdf") && (websiteAuditAvailable || slug !== "website-audit"));
  if (!apiEnabled) return <div className="container"><div className="page-intro"><span className="eyebrow">Sample dashboard</span><h1 className="page-title">Your workspace</h1><p>Connect the API stack to see your own history and allowance here.</p></div><div className="dashboard-grid"><div className="card dashboard-card"><h2>Favourite tools</h2><div className="tool-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}><Link className="card" style={{ padding: 20 }} href="/tools/merge-pdf"><h3>PDF toolkit</h3><span className="text-link">Open tool →</span></Link><Link className="card" style={{ padding: 20 }} href="/tools/email-writer"><h3>Email writer</h3><span className="text-link">Open tool →</span></Link></div></div><div className="card dashboard-card"><h2>Account preview</h2><p>No real account data is shown in preview mode.</p><Link className="btn btn-primary" href="/tools">Explore tools →</Link></div></div></div>;
  if (error) return <div className="container"><div className="notice notice-error" role="alert">{error}</div></div>;
  if (!account) return <div className="container"><p role="status">Loading your workspace...</p></div>;
  if (guestTesting) return (
    <div className="container">
      <div className="page-intro"><h1 className="page-title">Recent results</h1><p>Results from this browser session. PDF downloads expire after 24 hours.</p></div>
      <div className="card dashboard-card">
        {history.length === 0 ? <Link className="btn btn-primary" href="/tools">Explore tools</Link> :
          <ul className="dashboard-list">{history.map((run) => (
            <li key={run.id}>
              <HistoryTool run={run} />
              {run.status === "done" && run.result?.file_id
                ? <a className="text-link" href={`/api/files/${run.result.file_id}/download`}>Download</a>
                : <span className="muted">{run.status}</span>}
            </li>
          ))}</ul>}
      </div>
    </div>
  );
  if (!account.authenticated) return <div className="container"><div className="page-intro"><h1 className="page-title">Your workspace</h1><p>Sign in to see recent results, saved tools, and credits.</p><Link className="btn btn-primary" href="/login">Sign in →</Link></div></div>;
  return <div className="container"><div className="page-intro"><span className="eyebrow">Your workspace</span><h1 className="page-title">Welcome back.</h1><p>{account.user?.email} · {account.plan} plan</p></div><div className="dashboard-grid"><div><div className="card dashboard-card"><h2>Favourites</h2>{visibleFavourites.length ? <div className="tool-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>{visibleFavourites.map((slug) => <Link className="card" style={{ padding: 20 }} key={slug} href={`/tools/${slug}`}><h3>{labels[slug] || slug}</h3><span className="text-link">Open tool →</span></Link>)}</div> : <p className="muted">No favourites saved yet.</p>}</div><div className="card dashboard-card" style={{ marginTop: 20 }}><h2>Recent results</h2>{history.length ? <ul className="dashboard-list">{history.map((run) => <li key={run.id}><span><HistoryTool run={run} /> <small className="muted"> · {new Date(run.started_at).toLocaleDateString()}</small></span>{run.status === "done" && run.result?.file_id ? <a className="text-link" href={`/api/files/${run.result.file_id}/download`}>Download</a> : <span className="muted">{run.status}</span>}</li>)}</ul> : <p className="muted">Your completed tool runs will appear here.</p>}</div></div><div><div className="card dashboard-card"><span className="eyebrow">Your allowance</span><h2 style={{ marginTop: 10 }}>AI credits</h2>{account.usage_limits_enabled ? <><div style={{ fontSize: 44, fontWeight: 800, letterSpacing: "-.05em" }}>{account.credits_left ?? 0} <span className="muted" style={{ fontSize: 17, fontWeight: 500 }}>/ {account.limits.credits}</span></div><p className="muted" style={{ fontSize: 13 }}>Current month · {account.plan} plan</p><Link className="text-link" href="/pricing">See plan options →</Link></> : <p className="muted">Test runs use no Toolkit credits.</p>}</div><div className="card dashboard-card" style={{ marginTop: 20 }}><h2>Stored files</h2><p className="muted">Downloads are private and expire 24 hours after upload or processing.</p></div></div></div></div>;
}
