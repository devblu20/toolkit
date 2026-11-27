import { uploadDirect } from "./file-upload";

export const apiEnabled = process.env.NEXT_PUBLIC_API_ENABLED === "true";
export const aiEnabled = process.env.NEXT_PUBLIC_AI_ENABLED === "true";
export const usageLimitsEnabled = process.env.NEXT_PUBLIC_ENFORCE_USAGE_LIMITS === "1";
export const guestTesting = process.env.NEXT_PUBLIC_GUEST_TESTING === "true";
export const wordToPdfAvailable = process.env.NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE === "true";
export const websiteAuditAvailable = process.env.NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED !== "false";

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  if (process.env.NEXT_PUBLIC_DIRECT_UPLOADS === "true" && path === "/files" && init?.body instanceof FormData) {
    const file = init.body.get("file");
    if (!(file instanceof File)) throw new Error("Choose a file");
    return await uploadDirect(file, apiJson) as T;
  }
  const response = await fetch(`/api${path}`, { credentials: "include", ...init });
  const payload = await response.json().catch(() => ({
    error: response.status === 413 ? "File is too large for this upload path. Please choose a smaller file or contact the site owner." : `Request failed (${response.status}). Please try again.`,
  }));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload as T;
}

