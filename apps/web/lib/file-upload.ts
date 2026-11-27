type JsonRequest = <T>(path: string, init?: RequestInit) => Promise<T>;
type SignedUpload = { id: string; upload_url: string; required_headers: Record<string, string> };

// File bytes go straight to private storage. Only small metadata requests use Next.
export async function uploadDirect(file: File, jsonRequest: JsonRequest) {
  const signed = await jsonRequest<SignedUpload>("/files/sign", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size, kind: file.type || "application/octet-stream" }),
  });
  let response: Response;
  try {
    response = await fetch(signed.upload_url, {
      method: "PUT", body: file, headers: signed.required_headers, credentials: "omit",
    });
  } catch {
    throw new Error("File upload could not reach storage. Check your connection and the bucket CORS settings.");
  }
  if (!response.ok) throw new Error("Storage rejected the upload. Please try again to get a fresh upload link.");
  await jsonRequest(`/files/${signed.id}/complete`, { method: "POST" });
  return { id: signed.id, name: file.name, size: file.size, expires_in_hours: 24 };
}
