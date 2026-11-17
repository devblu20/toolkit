"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ToolManifest } from "@/lib/types";

export function SearchBox({ tools, className = "" }: { tools: ToolManifest[]; className?: string }) {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "/" && !["INPUT", "TEXTAREA"].includes((event.target as HTMLElement).tagName)) { event.preventDefault(); input.current?.focus(); }
      if (event.key === "Escape") { setFocused(false); input.current?.blur(); }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  const matches = query.trim() ? tools.filter((tool) => `${tool.name} ${tool.summary} ${tool.category}`.toLowerCase().includes(query.toLowerCase())).slice(0, 5) : [];
  return <div className={`search-wrap ${className}`}>
    <span className="search-icon" aria-hidden="true" />
    <input ref={input} className="search-field" type="search" placeholder="Search tools..." aria-label="Search tools" value={query} onChange={(event) => setQuery(event.target.value)} onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 150)} />
    <span className="search-shortcut" aria-hidden="true">/</span>
    {focused && query && <div className="search-popover" role="listbox" aria-label="Matching tools">
      {matches.length ? matches.map((tool) => <Link key={tool.slug} href={`/tools/${tool.slug}`} onClick={() => setFocused(false)}><span>{tool.name}</span><small>{tool.category.replace("-", " ")}</small></Link>) : <div className="empty-state">No matching tools</div>}
    </div>}
  </div>;
}
