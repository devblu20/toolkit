import { apiJson } from "@/lib/api";

export async function runTool<T>(slug: string, inputs: Record<string, string>, options: Record<string, string>) {
  type Run = { id: string; status: string; result?: T; error?: string };
  let run = await apiJson<Run>(`/tools/${slug}/run`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputs, options }),
  });
  for (let attempt = 0; run.status === "queued" || run.status === "running"; attempt++) {
    if (attempt >= 300) throw new Error("The run is still processing. Check Recent results.");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    run = await apiJson<Run>(`/runs/${run.id}`);
  }
  if (run.status !== "done" || !run.result) throw new Error(run.error || "The tool could not complete the run.");
  return run.result;
}

export function downloadText(name: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
