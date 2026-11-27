import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";

test("private staging gate protects pages, assets and API; disabled audit stays hidden", { timeout: 120000 }, async (t) => {
  const password = randomBytes(32).toString("hex");
  const proxySecret = randomBytes(32).toString("hex");
  let trustedRequest = false;
  const upstream = createServer((req, res) => {
    trustedRequest = req.headers['x-toolkit-proxy-secret'] === proxySecret && !req.headers.authorization;
    res.writeHead(trustedRequest ? 200 : 401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: trustedRequest }));
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamUrl = `http://127.0.0.1:${upstream.address().port}`;
  const origin = "http://127.0.0.1:3011";
  const child = spawn(process.execPath, [fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3011"], {
    cwd: fileURLToPath(new URL("../apps/web", import.meta.url)), stdio: "ignore", windowsHide: true,
    env: { ...process.env, APP_ENV: "staging", STAGING_GATE_ENABLED: "1", STAGING_GATE_PASSWORD: password,
      TOOLKIT_PROXY_SECRET: proxySecret,
      API_INTERNAL_URL: upstreamUrl, NEXT_PUBLIC_SITE_URL: "https://staging.example.invalid",
      NEXT_PUBLIC_API_ENABLED: "true", NEXT_PUBLIC_GUEST_TESTING: "true", ALLOW_HOSTED_GUEST_TESTING: "1", NEXT_PUBLIC_ENFORCE_USAGE_LIMITS: "1",
      NEXT_PUBLIC_AI_ENABLED: "false", NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED: "false", NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE: "false",
      TOOLKIT_STAGING_DIST_DIR: ".next-staging/staging-qa" },
  });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 90; attempt++) {
      if (child.exitCode !== null) throw new Error("Staging test server exited before readiness");
      try { ready = (await fetch(origin, { signal: AbortSignal.timeout(2000) })).status === 401; } catch {}
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert.ok(ready, "staging server must demand authentication");
    for (const path of ["/", "/api/files", "/icon.svg"]) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 401, path);
      assert.match(response.headers.get("www-authenticate"), /Basic/);
      t.diagnostic(`${path}: unauthenticated 401`);
    }
    const wrong = await fetch(origin, { headers: { Authorization: "Basic invalid" } });
    assert.equal(wrong.status, 401);
    const headers = { Authorization: `Basic ${Buffer.from(`staging:${password}`).toString("base64")}` };
    assert.equal((await fetch(upstreamUrl + '/api/probe')).status, 401);
    const proxied = await fetch(origin + '/api/probe', { headers: { ...headers, 'X-Toolkit-Proxy-Secret': 'forged' } });
    assert.equal(proxied.status, 200);
    assert.ok(trustedRequest, 'web injects its own secret and strips Basic credentials');
    assert.ok(!JSON.stringify([...proxied.headers]).includes(proxySecret), 'secret must not appear in response headers');
    assert.equal(proxied.headers.get('x-toolkit-proxy-secret'), null);
    t.diagnostic('proxy: authenticated server header received; forged header overwritten; Basic credentials stripped; direct upstream 401');
    for (const path of ["/", "/tools", "/tools/website-audit"]) {
      const response = await fetch(origin + path, { headers });
      assert.equal(response.status, 200, path);
      const html = await response.text();
      assert.doesNotMatch(html, /href="\/tools\/website-audit"/);
      if (path.endsWith("website-audit")) {
        assert.match(html, /Website Audit is disabled/);
        assert.doesNotMatch(html, /Audit website/);
      }
      t.diagnostic(`${path}: authenticated 200; audit entry hidden or disabled`);
    }
  } finally {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
    else child.kill("SIGTERM");
    await new Promise(resolve => upstream.close(resolve));
  }
});
