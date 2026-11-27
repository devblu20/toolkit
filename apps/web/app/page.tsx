import Link from "next/link";
import { SearchBox } from "@/components/shell/SearchBox";
import { ToolCard } from "@/components/ui/ToolCard";
import FeaturedTools from "@/components/ui/demo";
import { getListedTools } from "@/lib/registry";
import { product } from "@/lib/config";
import { apiEnabled, usageLimitsEnabled } from "@/lib/api";

const categories = [
  { title: "Documents", caption: "PDFs, invoices, and files", href: "/tools?category=documents", color: "#335BB5" },
  { title: "AI analysis", caption: "Answers from your own data", href: "/tools?category=ai-analysis", color: "#6946A3" },
  { title: "Writing", caption: "Better words, less effort", href: "/tools?category=writing", color: "#9B4B1E" },
  { title: "Web", caption: "Make and improve your presence", href: "/tools?category=web", color: "#176C5A" }
];
export default function Home() {
  const tools = getListedTools();
  return <>
    <section className="hero"><div className="container hero-grid"><div><span className="eyebrow">One place for everyday business tasks</span><h1>Good work, without the busywork.</h1><p>Handle PDFs, understand documents and spreadsheets, write better emails, and keep moving. One growing toolkit for the jobs on your list.</p><SearchBox tools={tools} className="hero-search" /><div className="hero-actions"><Link className="btn btn-primary" href="/tools">Explore all tools <span aria-hidden="true">→</span></Link><Link className="text-link" href="/pricing">See plans and limits →</Link></div><div className="trustline"><span>✓ Try utility tools without an account</span><span>✓ {apiEnabled ? "Real file processing in local testing" : "File uploads need a connected API"}</span><span>✓ {apiEnabled ? "Private downloads expire after 24 hours" : "Start the API to enable private file handling"}</span></div></div>
      <FeaturedTools />
    </div></section>
    <section className="section"><div className="container"><div className="section-head"><div><span className="eyebrow">Start with one task</span><h2>Tools people reach for most</h2><p>Fast to find, easy to try, useful to keep.</p></div><Link className="text-link" href="/tools">Browse all {tools.length} tools →</Link></div><div className="tool-grid">{tools.slice(0, 6).map((tool) => <ToolCard key={tool.slug} tool={tool} />)}</div></div></section>
    <section className="section" style={{ paddingTop: 20 }}><div className="container"><div className="section-head"><div><span className="eyebrow">Find your way</span><h2>One toolkit, four categories</h2></div></div><div className="category-grid">{categories.map((category) => <Link key={category.title} href={category.href} className="card category-card"><span style={{ color: category.color, fontSize: 25, fontWeight: 800 }}>＋</span><strong>{category.title}</strong><span>{category.caption}</span></Link>)}</div></div></section>
    <section className="band"><div className="container band-inner"><div><h2>Try a task. Keep the tools you need.</h2><p>{usageLimitsEnabled ? `Free usage is limited. Pro is planned at about $${product.plans.pro.monthlyUsd}/month, with more room for everyday work.` : "Daily run quotas and AI credit charges are paused during testing."}</p></div><Link className="btn btn-primary" href="/pricing">Compare plans →</Link></div></section>
  </>;
}
