import assert from "node:assert/strict";
import { test } from "node:test";
import { hasWordConverter } from "./word-readiness.mjs";

test("marks Word conversion unavailable when neither executable starts", () => {
  assert.equal(hasWordConverter(() => ({ status: null })), false);
});

test("accepts a working soffice executable", () => {
  assert.equal(hasWordConverter((command) => ({ status: command === "soffice" ? 0 : null })), true);
});
