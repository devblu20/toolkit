import Link from "next/link";
import type { ToolManifest } from "@/lib/types";

const symbol: Record<string, string> = { pdf: "PDF", chat: "¶", chart: "▥", email: "@", invoice: "$", table: "▦", notes: "≡", report: "▤", rewrite: "Aa", globe: "◎", image: "▧", qr: "▦" };
export const categoryName: Record<string, string> = { documents: "Documents", "ai-analysis": "AI analysis", writing: "Writing", web: "Web" };
export function ToolCard({ tool }: { tool: ToolManifest }) { return <Link href={`/tools/${tool.slug}`} className="card tool-card">
  <div className="tool-card-top"><span className={`tool-icon tool-icon-${tool.category}`} aria-hidden="true">{symbol[tool.icon] || "•"}</span><span className={`tag tag-${tool.category}`}>{categoryName[tool.category]}</span></div>
  <h3>{tool.name === "Merge PDF" ? "PDF toolkit" : tool.name}</h3><p>{tool.summary}</p>
  <div className="tool-card-bottom"><div style={{ display: "flex", gap: 6 }}><span className="tag tag-neutral">{tool.type === "ai" ? "AI" : "Utility"}</span>{tool.free && <span className="tag tag-neutral">Free</span>}{tool.status === "planned" && <span className="tag tag-neutral">Planned</span>}</div><span className="text-link" aria-hidden="true">→</span></div>
  </Link>; }
