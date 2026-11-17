import { FileText, Files, Mail, MessageSquareText, Table2 } from "lucide-react";
import { Component, type CardData } from "./morphing-card-stack";

const iconClass = "h-5 w-5";

const cards: CardData[] = [
  {
    id: "merge-pdf",
    title: "Merge PDF files",
    description: "Combine multiple PDFs in the order you choose.",
    href: "/tools/merge-pdf",
    icon: <Files className={iconClass} />,
    preview: (
      <ul className="space-y-2" aria-label="Example PDF files">
        {["Client proposal.pdf", "Terms and conditions.pdf"].map((name) => (
          <li key={name} className="flex items-center gap-2 rounded-lg border border-border bg-canvas p-3 text-sm">
            <FileText size={16} className="shrink-0 text-primary" aria-hidden="true" />
            {name}
          </li>
        ))}
      </ul>
    ),
  },
  {
    id: "chat-with-document",
    title: "Chat with a document",
    description: "Ask questions about a PDF or Word document.",
    href: "/tools/chat-with-document",
    icon: <MessageSquareText className={iconClass} />,
    preview: <blockquote className="rounded-lg bg-canvas p-4 text-sm">What are the key deadlines in this agreement?</blockquote>,
  },
  {
    id: "spreadsheet-analyst",
    title: "Spreadsheet analyst",
    description: "Ask questions about a CSV or Excel file.",
    href: "/tools/spreadsheet-analyst",
    icon: <Table2 className={iconClass} />,
    preview: <blockquote className="rounded-lg bg-canvas p-4 text-sm">What patterns appear in the sample sales rows?</blockquote>,
  },
  {
    id: "email-writer",
    title: "Email and reply writer",
    description: "Draft a business email in the tone you choose.",
    href: "/tools/email-writer",
    icon: <Mail className={iconClass} />,
    preview: <blockquote className="rounded-lg bg-canvas p-4 text-sm">Write a friendly follow-up about the proposal.</blockquote>,
  },
];

export default function FeaturedTools() {
  return <Component cards={cards} className="min-w-0" />;
}
