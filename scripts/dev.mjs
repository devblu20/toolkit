import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startCleanupScheduler } from "./cleanup-scheduler.mjs";
import { hasWordConverter } from "./word-readiness.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const api = join(root, "apps", "api");
const web = join(root, "apps", "web");
const localEnv = join(api, ".env.local");
if (existsSync(localEnv)) {
  if (!process.loadEnvFile) {
    console.error("Reading apps/api/.env.local requires Node.js 20.12 or later. You can also set the variables in your shell.");
    process.exit(1);
  }
  process.loadEnvFile(localEnv);
}
const windows = process.platform === "win32";
const python = join(api, ".venv", ...(windows ? ["Scripts", "python.exe"] : ["bin", "python"]));
if (!existsSync(python)) {
  console.error("Create apps/api/.venv and install the API dependencies. See the README.");
  process.exit(1);
}

const state = join(api, ".staging", "local-3000");
mkdirSync(state, { recursive: true });
const keyPath = join(state, "session-key");
try {
  writeFileSync(keyPath, randomBytes(48).toString("hex"), { flag: "wx", mode: 0o600 });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}

const guest = process.env.TOOLKIT_GUEST_TESTING ?? "1";
const limits = process.env.ENFORCE_USAGE_LIMITS ?? "0";
const wordToPdfAvailable = hasWordConverter();
if (!wordToPdfAvailable) console.log("Word to PDF is unavailable in this environment: LibreOffice was not detected.");
const apiEnv = {
  ...process.env,
  APP_ENV: "development",
  TOOLKIT_GUEST_TESTING: guest,
  ENFORCE_USAGE_LIMITS: limits,
  QUEUE_ENABLED: "0",
  PUBLIC_WEB_URL: "http://localhost:3000",
  DATABASE_URL: process.env.DATABASE_URL ?? "sqlite:///.staging/local-3000/toolkit.sqlite3",
  STORAGE_BACKEND: process.env.STORAGE_BACKEND ?? "local",
  STORAGE_DIR: process.env.STORAGE_DIR ?? join(state, "files"),
  SECRET_KEY: process.env.SECRET_KEY ?? readFileSync(keyPath, "utf8"),
};
const { AI_API_KEY: _serverKey, ...publicProcessEnv } = process.env;
const webEnv = {
  ...publicProcessEnv,
  TOOLKIT_STAGING_DIST_DIR: ".next-staging/local-3000",
  API_INTERNAL_URL: "http://127.0.0.1:5000",
  NEXT_PUBLIC_API_ENABLED: "true",
  NEXT_PUBLIC_GUEST_TESTING: String(guest === "1"),
  NEXT_PUBLIC_ENFORCE_USAGE_LIMITS: limits,
  NEXT_PUBLIC_AI_ENABLED: String(apiEnv.AI_ENABLED !== "0" && Boolean(apiEnv.AI_BASE_URL && apiEnv.AI_API_KEY && apiEnv.AI_MODEL)),
  NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED: String(apiEnv.WEBSITE_AUDIT_ENABLED !== "0"),
  NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE: String(wordToPdfAvailable),
};
const children = new Set();
let stopping = false;
let stopCleanup = () => {};

function start(command, args, cwd, env) {
  const child = spawn(command, args, { cwd, env, stdio: "inherit" });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  stopCleanup();
  for (const child of children) child.kill();
  process.exitCode = code;
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

function run(command, args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = start(command, args, cwd, env);
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`Process exited with code ${code}`)));
  });
}

try {
  await run(python, ["-m", "alembic", "upgrade", "head"], api, apiEnv);
  if (!stopping) {
    const next = join(root, "node_modules", "next", "dist", "bin", "next");
    if (!existsSync(next)) throw new Error("Install web dependencies with npm install.");
    const serve = (command, args, cwd, env) => {
      const child = start(command, args, cwd, env);
      child.once("error", (error) => { console.error(error.message); stop(1); });
      child.once("exit", (code) => stop(code ?? 1));
    };
    serve(python, ["-m", "flask", "--app", "app", "run", "--host", "127.0.0.1", "--port", "5000"], api, apiEnv);
    serve(process.execPath, [next, "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3000"], web, webEnv);
    stopCleanup = startCleanupScheduler(
      () => run(python, ["cleanup.py"], api, apiEnv),
      { onError: (error) => console.error(`File cleanup failed: ${error.message}`) },
    );
  }
} catch (error) {
  if (!stopping) console.error(error.message);
  stop(1);
}
