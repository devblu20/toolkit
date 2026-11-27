# Render-only verification — 27 November 2026

No deployment, Git push or Batch 3 work was performed. No new package dependencies were added. The approved schema change adds encrypted `file_blobs`. Output below is captured from commands run in this session; selected log excerpts are identified. Exit codes are from the command runner, not inferred from text.

## Changes and commits

| Commit | Change |
|---|---|
| `9d7df68` | Database blob storage, encryption, capacity locking, expiry cleanup, health and migration; backend regressions |
| `3d1a70b` | Plain startup errors and automatic Render web URL; startup tests |
| `02177aa` | One Free Render Blueprint for web/API/PostgreSQL and shared generated secrets |
| `376a7e6` | Production web-origin database-upload regression behind the password gate |

## Full API suite

Working directory: `apps/api`. Command:

```powershell
.venv/Scripts/python.exe -m pytest -q
```

Final output excerpt, exit 0:

```text
109 passed in 94.99s (0:01:34)
```

The preceding full run also passed, before adding the database PDF-merge regression:

```text
108 passed in 106.61s (0:01:46)
```

The final suite adds coverage for encrypted roundtrip/overwrite/delete, inaccessible expired blobs, concurrent capacity accounting, expired orphan cleanup, exact upload boundary, full-store JSON 413, health at full capacity, cross-session isolation, PDF input/output persistence, no-S3/no-SMTP hosted database configuration, one-sentence startup errors, and fresh migration upgrade/downgrade. The PostgreSQL locking branch is not exercised by SQLite.

## Typecheck

Repository-root command, exit 0:

```text
> npm run typecheck

> typecheck
> npm run typecheck -w apps/web

> @toolkit/web@0.1.0 typecheck
> tsc --noEmit
```

The production build below also completed its own TypeScript phase. Generated isolated-build paths in `tsconfig.json` and `next-env.d.ts` were restored afterward; no application source was changed by that restoration.

## Production build

Repository-root command, exit 0:

```powershell
node scripts/database-origin.test.mjs
```

This runner first executes the same Render build wrapper used by the Blueprint, with hosted web validation, password gate, proxy secret, guest override and limits enabled. It then starts production Next on port 3014 and Flask on port 5014, using an isolated SQLite database storage backend. It does not deploy or touch the normal local development database. Captured build output (Next's generated-tsconfig notice omitted):

```text
Building production web app with the private staging gate enabled
▲ Next.js 16.4.6 (webpack)
✓ Running next.config.ts took 448ms
- Experiments (use with caution):
  · proxyClientMaxBodySize: 106954752

  Creating an optimized production build ...
✓ Compiled successfully in 41s
  Running TypeScript ...
  Finished TypeScript in 20.4s ...
  Collecting page data using 7 workers ...
  Generating static pages using 7 workers (0/27) ...
  Generating static pages using 7 workers (6/27)
  Generating static pages using 7 workers (13/27)
  Generating static pages using 7 workers (20/27)
✓ Generating static pages using 7 workers (27/27) in 5.1s
  Finalizing page optimization ...
  Collecting build traces ...

Route (app)
┌ ○ /
├ ○ /_not-found
├ ○ /dashboard
├ ○ /icon.svg
├ ○ /login
├ ○ /opengraph-image
├ ○ /pricing
├ ○ /tools
└   /tools/[slug]
  ├ ● /tools/merge-pdf
  ├ ● /tools/compress-pdf
  ├ ● /tools/chat-with-document
  └ ● [+15 more paths]

ƒ Proxy (Middleware)

○  (Static)  prerendered as static content
●  (SSG)     prerendered as static HTML (uses generateStaticParams)
```

## Web-origin 10 MiB upload

The same runner invokes `node --test scripts/upload-boundary.test.mjs` against the production Next origin, with an ephemeral test gate password. File bytes pass through Next into encrypted database storage; no signed/direct upload path is used. Actual output excerpt:

```text
▲ Next.js 16.4.6
- Local:         http://localhost:3014
- Network:       http://0.0.0.0:3014
✓ Ready in 1173ms
✓ Running next.config.ts took 237ms
PASS: health is open; the web gate and direct API both reject unauthenticated requests
127.0.0.1 - - [27/Nov/2026 16:41:42] "POST /api/files HTTP/1.1" 201 -
127.0.0.1 - - [27/Nov/2026 16:41:42] "POST /api/files HTTP/1.1" 413 -
✔ web origin accepts exactly 10 MiB and returns JSON 413 above the limit (1394.7593ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1940.7741
PASS: production web proxy + database storage accept 10 MiB and return readable JSON 413 for 10 MiB + 1 byte
```

The test asserts 10,485,760 bytes -> 201 with matching size, and 10,485,761 bytes -> 413, JSON content type, and `{"error":"File exceeds your plan limit"}`. The UI already surfaces this API error; this session did not repeat a browser file-picker test. The API here was Flask's test/development server, not Linux Gunicorn. Deployed Render edge limits remain UNVERIFIED.

## Startup error checks

Command:

```powershell
node --test scripts/render-startup.test.mjs
```

Final output, exit 0:

```text
✔ web startup explains each missing setting in one sentence without a stack (1547.1117ms)
✔ web startup derives the public URL from Render without manual input (429.0812ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2331.1854
```

An earlier run of this same command also passed (2 tests, 3677.8897 ms). Backend startup/migration tests ran with storage tests first:

```powershell
.venv/Scripts/python.exe -m pytest tests/test_startup_messages.py tests/test_database_storage.py -q
```

```text
12 passed in 71.16s (0:01:11)
```

The initial storage-only run was:

```powershell
.venv/Scripts/python.exe -m pytest tests/test_database_storage.py -q
```

```text
.....                                                                    [100%]
5 passed in 6.59s
```

Those tests are also included in the final full suite. API tests assert exactly one stderr sentence, no stdout/traceback, and exit 1 for missing SECRET_KEY, TOOLKIT_PROXY_SECRET, DATABASE_URL or PUBLIC_WEB_URL and invalid DATABASE_STORAGE_MAX_MB. Valid hosted database configuration passes `start_render.py --check` without S3/SMTP; this is configuration validation only, not a database connection. Web tests assert the same behavior for its four required settings and verify the platform URL fallback.

## Migration and PostgreSQL availability

The integration runner upgraded a fresh isolated SQLite database through the new head, exit 0. Captured migration excerpt:

```text
INFO  [alembic.runtime.migration] Context impl SQLiteImpl.
INFO  [alembic.runtime.migration] Will assume non-transactional DDL.
INFO  [alembic.runtime.migration] Running upgrade  -> 5f7ba12fd5be, initial
INFO  [alembic.runtime.migration] Running upgrade 5f7ba12fd5be -> 5c5dc0c129a3, rate limits and progress
INFO  [alembic.runtime.migration] Running upgrade 5c5dc0c129a3 -> a8362e81dc19, Store independent invoice and quote counters.
INFO  [alembic.runtime.migration] Running upgrade a8362e81dc19 -> e17f2c1048a2, Track issued document numbers, including numbers already recorded in run history.
INFO  [alembic.runtime.migration] Running upgrade e17f2c1048a2 -> bc18cf8a6280, Persist QR tool redirects.
INFO  [alembic.runtime.migration] Running upgrade bc18cf8a6280 -> f27112026db1, Encrypted, capped staging file storage in the application database.
```

PostgreSQL dialect compilation used a dummy, nonsecret URL and **offline mode**, exit 0:

```powershell
$env:DATABASE_URL='postgresql+psycopg://test:test@127.0.0.1:5432/toolkit'
$sql = & .venv/Scripts/python.exe -m alembic upgrade head --sql
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$sql | Select-String -Pattern 'CREATE TABLE file_blobs','ciphertext BYTEA','encrypted_size INTEGER','expires_at TIMESTAMP WITH TIME ZONE'
Write-Output 'PostgreSQL offline migration SQL: OK (not connected to PostgreSQL)'
```

Captured output excerpt:

```text
INFO  [alembic.runtime.migration] Context impl PostgresqlImpl.
INFO  [alembic.runtime.migration] Generating static SQL
INFO  [alembic.runtime.migration] Will assume transactional DDL.
CREATE TABLE file_blobs (
    ciphertext BYTEA NOT NULL,
    encrypted_size INTEGER NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
PostgreSQL offline migration SQL: OK (not connected to PostgreSQL)
```

Local availability check used `Get-Command`, `Get-Service '*postgres*'` and `Get-NetTCPConnection -LocalPort 5432`, exit 0:

```text
PostgreSQL commands found: 0
PostgreSQL services found: 0
Listeners on port 5432: 0
Docker available: False
Render CLI available: False
```

Therefore live PostgreSQL startup/migration/encryption roundtrip/concurrency and Docker build/DOCX conversion are **UNVERIFIED**. No local PostgreSQL, Docker, LibreOffice or new package was installed.

## Render-only checks still UNVERIFIED

- Render schema/API validation and actual Blueprint creation; generated environment groups, cross-service public URL resolution and first-deploy ordering.
- Account eligibility and no-card onboarding; Free plans are explicitly selected but account policy is controlled by Render.
- Hosted PostgreSQL migration, advisory-lock concurrency and storage under real load.
- Linux Docker build, Gunicorn runtime and existing LibreOffice DOCX smoke.
- Deployed web/API reachability, TLS, cookies, 10 MiB boundary through Render's edge, free memory/CPU and cold starts.
- Timer cleanup after host sleep, process interruption and D-10 job recovery; timer is startup/hourly best effort, not an always-awake scheduler.
- Optional AI/provider spend limits and optional S3/B2/R2 transfers; disabled/unneeded for this Blueprint.

The [eight-step guide](FREE_STAGING.md) and [technical configuration](RENDER_ONLY_TECHNICAL.md) explain these constraints. D-02 remains off/Open; no Batch 3 finding has been marked fixed.
