import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const hosted = ["staging", "production"].includes(process.env.APP_ENV || "development");
  const enabled = hosted || process.env.STAGING_GATE_ENABLED === "1";
  if (enabled) {
  const password = process.env.STAGING_GATE_PASSWORD;
  if (!password || password.length < 16) return new NextResponse("Staging access is not configured", { status: 503 });
  const expected = `Basic ${Buffer.from(`staging:${password}`).toString("base64")}`;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(request.headers.get("authorization") || ""), digest(expected))) {
    return new NextResponse("Private staging: authentication required", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Toolkit private staging", charset="UTF-8"', "Cache-Control": "no-store" },
    });
  }
  }
  const headers = new Headers(request.headers);
  headers.delete("authorization"); // Do not forward the shared gate credential to Flask.
  headers.delete("x-toolkit-proxy-secret"); // Never trust a browser-supplied value.
  const apiPath = request.nextUrl.pathname.startsWith("/api/") || request.nextUrl.pathname.startsWith("/r/");
  if (apiPath && process.env.TOOLKIT_PROXY_SECRET) {
    headers.set("x-toolkit-proxy-secret", process.env.TOOLKIT_PROXY_SECRET);
  }
  return NextResponse.next({ request: { headers } });
}
