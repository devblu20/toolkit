import type { Metadata } from "next";
import { ToolDirectory } from "@/components/ui/ToolDirectory";
import { getListedTools } from "@/lib/registry";
export const metadata: Metadata = { title: "All tools", description: "Find a tool for PDFs, spreadsheets, documents, writing, and the web." };
export default function ToolsPage() { return <div className="container"><div className="page-intro"><span className="eyebrow">The tool library</span><h1 className="page-title">Find the right tool for the job.</h1><p>Search by task or browse a category. All 12 listed tools have working implementations when the API and required services are available.</p></div><ToolDirectory tools={getListedTools()} /></div>; }
