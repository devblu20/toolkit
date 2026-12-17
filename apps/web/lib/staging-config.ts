export function validateWebEnvironment(env: NodeJS.ProcessEnv) {
  const production = env.APP_ENV === "production";
  const hosted = env.APP_ENV === "staging" || production;
  if (!hosted) return;
  const requireValue = (name: string) => {
    if (!env[name]?.trim()) throw new Error(`${name} is required in this hosted environment`);
  };
  for (const name of ["API_INTERNAL_URL", "NEXT_PUBLIC_SITE_URL", "TOOLKIT_PROXY_SECRET"]) requireValue(name);
  if (!production || env.STAGING_GATE_ENABLED === "1") {
    requireValue("STAGING_GATE_PASSWORD");
    if (env.STAGING_GATE_PASSWORD!.length < 16) throw new Error("STAGING_GATE_PASSWORD must contain at least 16 characters");
  }
  if (production) {
    for (const name of ["API_INTERNAL_URL", "NEXT_PUBLIC_SITE_URL"]) {
      const value = env[name]!;
      const url = URL.canParse(value) ? new URL(value) : null;
      if (!url || url.protocol !== "https:" || value !== url.origin ||
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
        throw new Error(`${name} must be a hosted HTTPS origin without a trailing slash`);
      }
    }
    for (const name of ["NEXT_PUBLIC_API_ENABLED", "NEXT_PUBLIC_DIRECT_UPLOADS"]) {
      if (env[name] !== "true") throw new Error(`${name} must be true in production`);
    }
  }
  if (env.TOOLKIT_PROXY_SECRET!.length < 32) throw new Error("TOOLKIT_PROXY_SECRET must contain at least 32 characters");
  if (!env.NEXT_PUBLIC_SITE_URL!.startsWith("https://")) throw new Error("NEXT_PUBLIC_SITE_URL must use HTTPS in hosted environments");
  if (env.APP_ENV === "staging" && env.STAGING_GATE_ENABLED === "0") throw new Error("STAGING_GATE_ENABLED cannot be 0 for private hosted staging");
  if (env.NEXT_PUBLIC_GUEST_TESTING === "true" && env.ALLOW_HOSTED_GUEST_TESTING !== "1") {
    throw new Error("NEXT_PUBLIC_GUEST_TESTING requires ALLOW_HOSTED_GUEST_TESTING=1 in hosted environments");
  }
  if (env.NEXT_PUBLIC_ENFORCE_USAGE_LIMITS && env.NEXT_PUBLIC_ENFORCE_USAGE_LIMITS !== "1") {
    throw new Error("NEXT_PUBLIC_ENFORCE_USAGE_LIMITS must be 1 in hosted environments");
  }
}
