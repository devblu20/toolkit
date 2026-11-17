import assert from "node:assert/strict";
import { test } from "node:test";
import { startCleanupScheduler } from "./cleanup-scheduler.mjs";

test("runs immediately and on a schedule without overlapping", async () => {
  let calls = 0;
  let release;
  const first = new Promise((resolve) => { release = resolve; });
  const stop = startCleanupScheduler(async () => {
    calls += 1;
    if (calls === 1) await first;
  }, { intervalMs: 10 });
  await new Promise((resolve) => setTimeout(resolve, 35));
  assert.equal(calls, 1);
  release();
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(calls >= 2);
  stop();
  const afterStop = calls;
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(calls, afterStop);
});

test("reports a failed cleanup and continues on the next tick", async () => {
  let calls = 0;
  const errors = [];
  const stop = startCleanupScheduler(async () => {
    calls += 1;
    if (calls === 1) throw new Error("temporary failure");
  }, { intervalMs: 10, onError: (error) => errors.push(error.message) });
  await new Promise((resolve) => setTimeout(resolve, 35));
  stop();
  assert.deepEqual(errors, ["temporary failure"]);
  assert.ok(calls >= 2);
});
