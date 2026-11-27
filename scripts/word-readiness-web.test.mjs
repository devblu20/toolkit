import assert from "node:assert/strict";
import { test } from "node:test";

const origin = process.env.TOOLKIT_TEST_WEB_ORIGIN;

test("local web hides unavailable Word to PDF links and shows a clear direct-page state", { skip: !origin }, async () => {
  const [direct, merge, directory, home] = await Promise.all([
    "/tools/word-to-pdf", "/tools/merge-pdf", "/tools", "/",
  ].map(async (path) => {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 200, path);
    return response.text();
  }));
  assert.match(direct, /Unavailable in this environment/);
  assert.match(direct, /LibreOffice, which was not detected/);
  assert.doesNotMatch(direct, /type="file"/);
  for (const page of [merge, directory, home]) {
    assert.doesNotMatch(page, /href="\/tools\/word-to-pdf"/);
  }
});
