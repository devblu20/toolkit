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

const production = {
  APP_ENV: "production",
  API_INTERNAL_URL: "https://api.example.invalid",
  NEXT_PUBLIC_SITE_URL: "https://web.example.invalid",
  TOOLKIT_PROXY_SECRET: "s".repeat(40),
  NEXT_PUBLIC_API_ENABLED: "true",
  NEXT_PUBLIC_DIRECT_UPLOADS: "true",
};

test("production accepts hosted origins and uses the application sign-in flow", () => {
  assert.doesNotThrow(() => validateWebEnvironment(production));
  assert.throws(() => validateWebEnvironment({ ...production, STAGING_GATE_ENABLED: "1" }), /STAGING_GATE_PASSWORD/);
});

test("production rejects local or malformed origins and disabled uploads", () => {
  for (const url of ["http://localhost:5000", "https://localhost:5000", "https://api.example.invalid/api", "https://api.example.invalid/"]) {
    assert.throws(() => validateWebEnvironment({ ...production, API_INTERNAL_URL: url }), /API_INTERNAL_URL/);
  }
  assert.throws(() => validateWebEnvironment({ ...production, NEXT_PUBLIC_DIRECT_UPLOADS: "false" }), /NEXT_PUBLIC_DIRECT_UPLOADS/);
});
