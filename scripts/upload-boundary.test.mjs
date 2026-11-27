import assert from "node:assert/strict";
import { test } from "node:test";

const origin = process.env.TOOLKIT_TEST_WEB_ORIGIN;
const limit = 10 * 1024 * 1024;

async function upload(size) {
  const body = new FormData();
  body.append("file", new Blob([Buffer.alloc(size, 65)], { type: "application/pdf" }), "boundary.pdf");
  const password = process.env.TOOLKIT_TEST_STAGING_PASSWORD;
  const headers = password ? { Authorization: `Basic ${Buffer.from(`staging:${password}`).toString("base64")}` } : {};
  const response = await fetch(`${origin}/api/files`, { method: "POST", headers, body });
  return { status: response.status, contentType: response.headers.get("content-type"), body: await response.json() };
}

test("web origin accepts exactly 10 MiB and returns JSON 413 above the limit", { skip: !origin }, async () => {
  const allowed = await upload(limit);
  assert.equal(allowed.status, 201, JSON.stringify(allowed.body));
  assert.equal(allowed.body.size, limit);

  const oversized = await upload(limit + 1);
  assert.equal(oversized.status, 413, JSON.stringify(oversized.body));
  assert.match(oversized.contentType, /application\/json/);
  assert.equal(oversized.body.error, "File exceeds your plan limit");
});
