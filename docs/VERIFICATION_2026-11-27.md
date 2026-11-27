# Fresh verification — 27 November 2026

D-04 review: typecheck exited 0; production build exited 0 and generated 27 pages. The local server reported LibreOffice unavailable. Word conversion has no directory/search entry (its manifest is unlisted), no PDF navigation link when unavailable, no saved-tool/history link, and no entry in Send to another tool (which contains only Chat and Spreadsheet).

Actual output from fresh checks:

```text
$ apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests -q
68 passed in 29.48s

$env:TOOLKIT_TEST_WEB_ORIGIN='http://localhost:3000'
$ node --test scripts/upload-boundary.test.mjs scripts/word-readiness-web.test.mjs
✔ web origin accepts exactly 10 MiB and returns JSON 413 above the limit (2305.9914ms)
✔ local web hides unavailable Word to PDF links and shows a clear direct-page state (1741.7428ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2772.7633
```

These HTTP checks alone do not establish the browser file-picker interaction. That UI check subsequently passed below. Hosted S3 behavior is covered with mocks, not a real bucket.

## Staging safeguards — command output

The following are actual output excerpts from runs on 27 November, not estimated results. The full command streams were also shown during execution.

```text
$ apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/test_staging.py -q
12 passed in 1.64s

$ node --test scripts/staging-config.test.mjs
✔ local web keeps existing defaults (4.0978ms)
✔ hosted web rejects each missing required setting by name (1.1439ms)
✔ hosted web refuses guest mode without override (0.6652ms)
✔ hosted web refuses disabled gate and usage limits (0.8634ms)
ℹ tests 4
ℹ pass 4
ℹ fail 0
ℹ duration_ms 360.718

$ apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests -q
80 passed in 19.46s

$ node --test scripts/staging-web.test.mjs
✔ private staging gate protects pages, assets and API; disabled audit stays hidden (33424.2487ms)
ℹ /: unauthenticated 401
ℹ /api/files: unauthenticated 401
ℹ /icon.svg: unauthenticated 401
ℹ /: authenticated 200; audit entry hidden or disabled
ℹ /tools: authenticated 200; audit entry hidden or disabled
ℹ /tools/website-audit: authenticated 200; audit entry hidden or disabled
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 33603.1097
```

Node emitted a nonfatal MODULE_TYPELESS_PACKAGE_JSON warning in the config test. The isolated staging test used an ephemeral generated password without printing it and terminated its own server afterward.

## Final regression after deployment review — command output

An additional test verifies that hosted bucket/Redis defaults cannot silently fall back to development values, and an empty S3 endpoint selects the AWS default endpoint.

```text
# Working directory: apps/api
$ .venv/Scripts/python.exe -m pytest tests -q
........................................................................ [ 88%]
.........                                                                [100%]
81 passed in 21.51s

$ npm run typecheck
> typecheck
> npm run typecheck -w apps/web

> @toolkit/web@0.1.0 typecheck
> tsc --noEmit

$response = Invoke-WebRequest http://127.0.0.1:5000/health
HTTP 200
{"status":"ok"}

$env:TOOLKIT_TEST_WEB_ORIGIN='http://localhost:3000'
$ node --test scripts/upload-boundary.test.mjs scripts/word-readiness-web.test.mjs
✔ web origin accepts exactly 10 MiB and returns JSON 413 above the limit (22436.6302ms)
✔ local web hides unavailable Word to PDF links and shows a clear direct-page state (23766.9163ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 23998.3244
```

All commands above exited 0. The web-origin test asserts HTTP 201 and exactly 10,485,760 stored bytes, followed by HTTP 413, application/json and `File exceeds your plan limit` for 10,485,761 bytes.

## Final production build — command output

An isolated output directory kept the local demo server available. Next's generated TypeScript path edits were restored afterward; they are not application changes.

```text
$env:TOOLKIT_STAGING_DIST_DIR='.next-staging/final-build'
$ npm run build
> build
> npm run build -w apps/web

> @toolkit/web@0.1.0 build
> next build --webpack

▲ Next.js 16.4.6 (webpack)
✓ Running next.config.ts took 131ms
- Experiments (use with caution):
  · proxyClientMaxBodySize: 106954752

  Creating an optimized production build ...
✓ Compiled successfully in 21.2s
  Running TypeScript ...

  We detected TypeScript in your project and reconfigured your tsconfig.json file for you.
  The following suggested values were added to your tsconfig.json. These values can be changed to fit your project's needs:

  - include was updated to add '.next-staging/final-build/types/**/*.ts'
  - include was updated to add '.next-staging/final-build/dev/types/**/*.ts'

  Finished TypeScript in 12.1s ...
  Collecting page data using 7 workers ...
  Generating static pages using 7 workers (0/27) ...
  Generating static pages using 7 workers (6/27)
  Generating static pages using 7 workers (13/27)
  Generating static pages using 7 workers (20/27)
✓ Generating static pages using 7 workers (27/27) in 6.3s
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

Exit code: 0. Earlier D-04 and post-staging production builds also exited 0; this is the final completed build output.

## Browser upload demo

Using the in-app browser at `http://localhost:3000/tools/merge-pdf`, selected a 10,485,761-byte local fixture through the real file chooser. Observed accessibility output:

```text
text PDF only · up to 10 MB each Files must be 10 MB or smaller for this plan.
button Try again
```

The screenshot also showed the readable red error below the upload area. This verifies the client size guard; the HTTP regression separately verifies the server JSON error. No Word-to-PDF tab appeared in the PDF navigation.

Then selected the user-provided `REINFORCEMENT LEARNING.pdf` (350,459 bytes). Observed:

```text
text PDF only · up to 10 MB each Files PDF REINFORCEMENT LEARNING.pdf 342 KB
button (disabled) Merge PDFs (1) →
```

The valid demo upload succeeded. Merge correctly remains disabled until a second PDF is added. The original PDF was unchanged; neither its contents nor generated test uploads were committed.

## Docker validation — actual failure output

```text
$ docker compose -f infra/docker-compose.yml config --quiet
docker:
The term 'docker' is not recognized as a name of a cmdlet, function, script file, or executable program.
Check the spelling of the name, or if a path was included, verify that the path is correct and try again.

$ docker compose --env-file infra/.env.staging.example -f infra/docker-compose.staging.yml config --quiet
docker:
The term 'docker' is not recognized as a name of a cmdlet, function, script file, or executable program.
Check the spelling of the name, or if a path was included, verify that the path is correct and try again.
```

Both exited 1. Docker is not available. Compose interpolation/validation, Linux image builds and the embedded LibreOffice DOCX conversion smoke are **UNVERIFIED**. The example intentionally leaves required values blank; a deployment host must supply its own secret-managed values before running `config --quiet`.

## Remaining boundaries

No hosted PostgreSQL, Redis/RQ, S3 bucket, SMTP, OAuth or HTTPS service was provisioned or exercised. No public or private deploy occurred. Per-account limits are enforced in hosted configuration; there is no global AI spend cap in this application, so provider-side budget enforcement is required when enabling AI. D-02 remains open with hosted Website Audit disabled. Batch 3 was not started.
