// Real production Next proxy -> Flask -> encrypted database blobs, on isolated ports.
// SQLite is used when local PostgreSQL is unavailable; this does not verify PostgreSQL.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const api = join(root, 'apps', 'api');
const windows = process.platform === 'win32';
const python = join(api, '.venv', windows ? 'Scripts/python.exe' : 'bin/python');
const base = join(api, '.staging');
mkdirSync(base, { recursive: true });
const state = mkdtempSync(join(base, 'database-origin-'));
const origin = 'http://localhost:3014';
const apiOrigin = 'http://127.0.0.1:5014';
const password = randomBytes(24).toString('hex');
const proxySecret = randomBytes(32).toString('hex');
const apiEnv = {
  ...process.env, APP_ENV: 'test', DATABASE_URL: `sqlite:///${join(state, 'test.sqlite3').replaceAll('\\', '/')}`,
  STORAGE_BACKEND: 'database', DATABASE_STORAGE_MAX_MB: '200', SECRET_KEY: randomBytes(32).toString('hex'),
  STORAGE_KEY: '', TOOLKIT_PROXY_SECRET: proxySecret, TOOLKIT_GUEST_TESTING: '1', ENFORCE_USAGE_LIMITS: '1',
  PUBLIC_WEB_URL: origin, AI_ENABLED: '0', WEBSITE_AUDIT_ENABLED: '0', QUEUE_ENABLED: '0',
  IN_PROCESS_JOBS: '1', IN_PROCESS_CLEANUP: '1',
};
const webEnv = {
  ...process.env, APP_ENV: 'staging', PORT: '3014', API_INTERNAL_URL: apiOrigin,
  NEXT_PUBLIC_SITE_URL: 'https://toolkit-test.example', STAGING_GATE_ENABLED: '1',
  STAGING_GATE_PASSWORD: password, TOOLKIT_PROXY_SECRET: proxySecret, ALLOW_HOSTED_GUEST_TESTING: '1',
  NEXT_PUBLIC_GUEST_TESTING: 'true', NEXT_PUBLIC_ENFORCE_USAGE_LIMITS: '1', NEXT_PUBLIC_API_ENABLED: 'true',
  NEXT_PUBLIC_DIRECT_UPLOADS: 'false', NEXT_PUBLIC_AI_ENABLED: 'false', NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED: 'false',
  NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE: 'false', TOOLKIT_STAGING_DIST_DIR: '.next-staging/render-database',
};
const children = new Set();
function start(command, args, cwd, env) {
  const child = spawn(command, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  children.add(child);
  child.on('exit', () => children.delete(child));
  return child;
}
function run(command, args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = start(command, args, cwd, env);
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Command exited ${code}`)));
  });
}
async function ready(url, expected) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    try { if ((await fetch(url, { signal: AbortSignal.timeout(3000) })).status === expected) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Service did not become ready at ${url}`);
}
try {
  console.log('Building production web app with the private staging gate enabled');
  await run(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/render-web.mjs', 'build'], root, webEnv);
  console.log('Migrating isolated SQLite database (PostgreSQL remains UNVERIFIED)');
  await run(python, ['-m', 'alembic', 'upgrade', 'head'], api, apiEnv);
  start(python, ['-m', 'flask', '--app', 'app', 'run', '--host', '127.0.0.1', '--port', '5014'], api, apiEnv);
  start(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/render-web.mjs', 'start'], root, webEnv);
  await ready(`${apiOrigin}/health`, 200);
  await ready(origin, 401);
  assert.equal((await fetch(`${apiOrigin}/files`)).status, 401);
  console.log('PASS: health is open; the web gate and direct API both reject unauthenticated requests');
  await run(process.execPath, ['--test', 'scripts/upload-boundary.test.mjs'], root, {
    ...process.env, TOOLKIT_TEST_WEB_ORIGIN: origin, TOOLKIT_TEST_STAGING_PASSWORD: password,
  });
  console.log('PASS: production web proxy + database storage accept 10 MiB and return readable JSON 413 for 10 MiB + 1 byte');
} finally {
  for (const child of children) {
    if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
    else child.kill();
  }
}
