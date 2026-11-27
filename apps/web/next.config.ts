import type { NextConfig } from "next";
import { validateWebEnvironment } from "./lib/staging-config";
validateWebEnvironment(process.env);
const hosted = ["staging", "production"].includes(process.env.APP_ENV || "development");
const nextConfig: NextConfig = {
  distDir: process.env.TOOLKIT_STAGING_DIST_DIR ||
    (process.env.TOOLKIT_STAGING === "1" ? ".next-staging" : ".next"),
  // Multipart headers put an allowed 100 MiB Pro file above its raw file size.
  // Flask still enforces the per-plan file limit and returns JSON 413 errors.
  experimental: { proxyClientMaxBodySize: 102 * 1024 * 1024 },
  env: {
    NEXT_PUBLIC_GUEST_TESTING: process.env.NEXT_PUBLIC_GUEST_TESTING || "false",
    NEXT_PUBLIC_ENFORCE_USAGE_LIMITS: hosted ? "1" : process.env.NEXT_PUBLIC_ENFORCE_USAGE_LIMITS || "0",
    NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED: process.env.NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED || (hosted ? "false" : "true"),
  },
  async rewrites() {
    const api = process.env.API_INTERNAL_URL || "http://127.0.0.1:5000";
    return [
      { source: "/api/:path*", destination: `${api}/api/:path*` },
      { source: "/r/:code", destination: `${api}/api/r/:code` },
    ];
  }
};
export default nextConfig;
