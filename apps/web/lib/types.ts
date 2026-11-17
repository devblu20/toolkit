export type Category = "documents" | "ai-analysis" | "writing" | "web";
export type Input = { id: string; kind: "file" | "text" | "url"; label: string; accept?: string; max_chars?: number; multiple?: boolean };
export type Option = { id: string; label: string; kind: "select" | "chips"; values: string[] };
export type ToolManifest = {
  slug: string; name: string; category: Category; summary: string; type: "utility" | "ai";
  credits: number; free: boolean; inputs: Input[]; options: Option[];
  result: "text" | "file" | "table" | "chart" | "chat";
  seo: { title: string; description: string }; icon: string; popularity: number;
  listed?: boolean; family?: string; ui?: "pdf" | "chat" | "sheet" | "email" | "invoice" | "extractor" | "text" | "image" | "meeting" | "qr" | "report" | "audit";
  status?: "preview" | "planned";
};
