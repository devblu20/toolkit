export const apiEnabled = process.env.NEXT_PUBLIC_API_ENABLED === "true";
export const aiEnabled = process.env.NEXT_PUBLIC_AI_ENABLED === "true";
export const usageLimitsEnabled = process.env.NEXT_PUBLIC_ENFORCE_USAGE_LIMITS === "1";
export const guestTesting = process.env.NEXT_PUBLIC_GUEST_TESTING === "true";
export const wordToPdfAvailable = process.env.NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE === "true";
export const websiteAuditAvailable = process.env.NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED !== "false";

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: "include", ...init });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload as T;
}
