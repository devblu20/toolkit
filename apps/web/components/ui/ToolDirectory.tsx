"use client";
import { useEffect, useMemo, useState } from "react";
import type { Category, ToolManifest } from "@/lib/types";
import { ToolCard } from "./ToolCard";

export function ToolDirectory({ tools }: { tools: ToolManifest[] }) {
  const [query, setQuery] = useState(""); const [filter, setFilter] = useState<"all" | Category>("all");
  useEffect(() => { const category = new URLSearchParams(window.location.search).get("category"); if (["documents", "ai-analysis", "writing", "web"].includes(category || "")) setFilter(category as Category); }, []);
  const filtered = useMemo(() => tools.filter((tool) => (filter === "all" || tool.category === filter) && `${tool.name} ${tool.summary}`.toLowerCase().includes(query.toLowerCase())), [tools, query, filter]);
  const filters: ["all" | Category, string][] = [["all", "All tools"], ["documents", "Documents"], ["ai-analysis", "AI analysis"], ["writing", "Writing"], ["web", "Web"]];
  return <><div className="search-wrap directory-search"><span className="search-icon" aria-hidden="true" /><input className="search-field" type="search" aria-label="Filter tools" placeholder="Find a tool for your task..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    <div className="filter-row" role="group" aria-label="Filter by category">{filters.map(([value, label]) => <button key={value} className={`filter-chip ${filter === value ? "active" : ""}`} onClick={() => setFilter(value)} aria-pressed={filter === value}>{label}</button>)}</div>
    <p className="muted" style={{ fontSize: 13, marginBottom: 14 }}>{filtered.length} {filtered.length === 1 ? "tool" : "tools"} · Most used first</p>
    {filtered.length ? <div className="tool-grid">{filtered.map((tool) => <ToolCard tool={tool} key={tool.slug} />)}</div> : <div className="card empty-state">No tools match. Try another search or category.</div>}
  </>;
}
