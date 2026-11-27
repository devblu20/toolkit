import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { ToolManifest } from "./types";
import { websiteAuditAvailable } from "./api";

const directory = path.join(process.cwd(), "sample-data", "manifests");

export function getTools(): ToolManifest[] {
  return fs.readdirSync(directory).filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(fs.readFileSync(path.join(directory, file), "utf8")) as ToolManifest)
    .sort((a, b) => b.popularity - a.popularity);
}
export function getTool(slug: string): ToolManifest | undefined { return getTools().find((tool) => tool.slug === slug); }
export function getListedTools(): ToolManifest[] { return getTools().filter((tool) => tool.listed !== false && (tool.slug !== "website-audit" || websiteAuditAvailable)); }
