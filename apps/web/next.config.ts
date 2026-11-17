import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  distDir: process.env.TOOLKIT_STAGING_DIST_DIR ||
    (process.env.TOOLKIT_STAGING === "1" ? ".next-staging" : ".next"),
  async rewrites() {
    const api = process.env.API_INTERNAL_URL || "http://127.0.0.1:5000";
    return [
      { source: "/api/:path*", destination: `${api}/api/:path*` },
      { source: "/r/:code", destination: `${api}/api/r/:code` },
    ];
  }
};
export default nextConfig;
