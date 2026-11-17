"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { SearchBox } from "./SearchBox";
import type { ToolManifest } from "@/lib/types";
import { guestTesting } from "@/lib/api";
import { product } from "@/lib/config";
import { ShiftingDropDown } from "@/components/ui/shifting-dropdown";

export function Header({ tools }: { tools: ToolManifest[] }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const groups = [
    { label: "Documents", category: "documents" },
    { label: "Writing and analysis", category: "ai-analysis" },
  ].map(({ label, category }) => ({
    label,
    links: tools.filter((tool) => tool.status !== "planned" &&
      (tool.category === category || (category === "ai-analysis" && tool.category === "writing")))
      .map((tool) => ({ label: tool.slug === "merge-pdf" ? "PDF toolkit" : tool.name, href: `/tools/${tool.slug}` })),
  })).filter((group) => group.links.length > 0);
  const tabs = [
    { label: "Tools", groups, footer: { label: "Explore all tools", href: "/tools" } },
    { label: "Pricing", groups: [{ links: [
      { label: "Compare Free and Pro", href: "/pricing" },
      { label: "How AI credits work", href: "/pricing#ai-credits" },
    ] }] },
    { label: guestTesting ? "Recent results" : "Dashboard", groups: [{ links: [
      { label: guestTesting ? "View recent results" : "Open dashboard", href: "/dashboard" },
      ...(!guestTesting ? [{ label: "Log in", href: "/login" }] : []),
    ] }] },
  ];
  return <header className="site-header" onKeyDown={(event) => {
    if (open && event.key === "Escape") { setOpen(false); menuButton.current?.focus(); }
  }}>
    <div className="container header-inner">
      <Link className="brand" href="/" aria-label={`${product.name} home`}><span className="brand-mark" aria-hidden="true">+</span>{product.name}</Link>
      <ShiftingDropDown tabs={tabs} />
      <SearchBox tools={tools} className="header-search" />
      <div className="header-actions">{guestTesting ? <Link className="btn btn-primary" href="/tools">Explore tools</Link> : <><Link className="btn btn-quiet" href="/login">Log in</Link><Link className="btn btn-primary" href="/login">Get started</Link></>}</div>
      <div className="mobile-menu"><Link className="icon-button" href="/tools" aria-label="Search tools"><span className="search-icon" style={{ position: "relative", top: "auto", left: "auto" }} /></Link><button ref={menuButton} type="button" className="icon-button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>☰</button></div>
    </div>
    {open && <div className="mobile-nav"><ShiftingDropDown tabs={tabs} mobile onNavigate={() => setOpen(false)} /></div>}
  </header>;
}
