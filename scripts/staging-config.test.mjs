import { test } from "node:test";
import assert from "node:assert/strict";
import { validateWebEnvironment } from "../apps/web/lib/staging-config.ts";

const hosted = { APP_ENV: "staging", API_INTERNAL_URL: "http://api:5000", NEXT_PUBLIC_SITE_URL: "https://staging.invalid", STAGING_GATE_PASSWORD: "test-password-for-validation", TOOLKIT_PROXY_SECRET: "s".repeat(40) };
test("local web keeps existing defaults", () => assert.doesNotThrow(() => validateWebEnvironment({})));
test("hosted web rejects each missing required setting by name", () => {
  for (const name of ["API_INTERNAL_URL", "NEXT_PUBLIC_SITE_URL", "STAGING_GATE_PASSWORD", "TOOLKIT_PROXY_SECRET"]) {
    assert.throws(() => validateWebEnvironment({ ...hosted, [name]: "" }), new RegExp(name));
  }
});
test("hosted web refuses guest mode without override", () => {
  assert.throws(() => validateWebEnvironment({ ...hosted, NEXT_PUBLIC_GUEST_TESTING: "true" }), /ALLOW_HOSTED_GUEST_TESTING/);
  assert.doesNotThrow(() => validateWebEnvironment({ ...hosted, NEXT_PUBLIC_GUEST_TESTING: "true", ALLOW_HOSTED_GUEST_TESTING: "1" }));
});
test("hosted web refuses disabled gate and usage limits", () => {
  assert.throws(() => validateWebEnvironment({ ...hosted, STAGING_GATE_ENABLED: "0" }), /STAGING_GATE_ENABLED/);
  assert.throws(() => validateWebEnvironment({ ...hosted, NEXT_PUBLIC_ENFORCE_USAGE_LIMITS: "0" }), /NEXT_PUBLIC_ENFORCE_USAGE_LIMITS/);
});
