export function validateWebEnvironment(env: NodeJS.ProcessEnv) {
  const hosted = ["staging", "production"].includes(env.APP_ENV || "development");
  if (!hosted) return;
  const requireValue = (name: string) => {
    if (!env[name]?.trim()) throw new Error(`${name} is required for hosted staging`);
  };
  for (const name of ["API_INTERNAL_URL", "NEXT_PUBLIC_SITE_URL", "STAGING_GATE_PASSWORD", "TOOLKIT_PROXY_SECRET"]) requireValue(name);
  if (env.TOOLKIT_PROXY_SECRET!.length < 32) throw new Error("TOOLKIT_PROXY_SECRET must contain at least 32 characters");
  if (!env.NEXT_PUBLIC_SITE_URL!.startsWith("https://")) throw new Error("NEXT_PUBLIC_SITE_URL must use HTTPS in hosted environments");
  if (env.STAGING_GATE_PASSWORD!.length < 16) throw new Error("STAGING_GATE_PASSWORD must contain at least 16 characters");
  if (env.STAGING_GATE_ENABLED === "0") throw new Error("STAGING_GATE_ENABLED cannot be 0 for private hosted staging");
  if (env.NEXT_PUBLIC_GUEST_TESTING === "true" && env.ALLOW_HOSTED_GUEST_TESTING !== "1") {
    throw new Error("NEXT_PUBLIC_GUEST_TESTING requires ALLOW_HOSTED_GUEST_TESTING=1 in hosted environments");
  }
  if (env.NEXT_PUBLIC_ENFORCE_USAGE_LIMITS && env.NEXT_PUBLIC_ENFORCE_USAGE_LIMITS !== "1") {
    throw new Error("NEXT_PUBLIC_ENFORCE_USAGE_LIMITS must be 1 in hosted environments");
  }
}
