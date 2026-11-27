# Free-hosting staging verification — 27 November 2026

All output below comes from this implementation session. Excerpts preserve the actual test names/counts/durations. No deployment was performed. Tests use local fixtures, mocks and ephemeral test credentials; hosted success is not implied.

## 1. In-process jobs and cleanup

Before implementation:

```text
$ .venv/Scripts/python.exe -m pytest tests/test_inprocess.py -q
FAILED tests/test_inprocess.py::test_background_jobs_are_bounded_and_do_not_block_requests
FAILED tests/test_inprocess.py::test_cleanup_timer_runs_immediately_repeats_and_stops
FAILED tests/test_inprocess.py::test_cleanup_deletes_only_expired_files
FAILED tests/test_inprocess.py::test_inprocess_and_redis_cannot_both_be_enabled
4 failed in 1.65s
```

The failure causes were absent background/maintenance modules and absent `in_process_jobs` settings. Successive coverage additions and actual reruns:

```text
$ .venv/Scripts/python.exe -m pytest tests/test_inprocess.py -q
4 passed in 0.49s

$ .venv/Scripts/python.exe -m pytest tests/test_inprocess.py -q
5 passed in 0.67s

$ .venv/Scripts/python.exe -m pytest tests/test_inprocess.py -q
6 passed in 1.05s
```

Covers a bounded executor, immediate/repeating/stoppable cleanup timer, real expired file removal without removing a live file, conflicting flags, protected manual cleanup and a real queued PDF merge with downloadable output plus busy-queue 503. Timer repetition uses a shortened interval, not an hour-long wall-clock wait.

## 2. Hosted guest mode without SMTP

Reproduced before change:

```text
$ .venv/Scripts/python.exe -m pytest tests/test_staging.py -q
ValueError: SMTP_HOST and SMTP_FROM are required for hosted email links
FAILED tests/test_staging.py::test_explicit_hosted_guest_mode_does_not_require_smtp
1 failed, 13 passed in 4.97s
```

After the explicit guest override exemption:

```text
$ .venv/Scripts/python.exe -m pytest tests/test_staging.py -q
14 passed in 4.31s
```

Hosted limits remain enforced; normal hosted sign-in still requires SMTP.

## 3. API secret and private gate

```text
$ .venv/Scripts/python.exe -m pytest tests/test_proxy_auth.py tests/test_staging.py -q
16 passed in 12.76s

$ node --test scripts/staging-config.test.mjs scripts/staging-web.test.mjs
✔ local web keeps existing defaults (2.399ms)
✔ hosted web rejects each missing required setting by name (4.1663ms)
✔ hosted web refuses guest mode without override (1.1994ms)
✔ hosted web refuses disabled gate and usage limits (0.7747ms)
✔ private staging gate protects pages, assets and API; disabled audit stays hidden (37099.1535ms)
ℹ /: unauthenticated 401
ℹ /api/files: unauthenticated 401
ℹ /icon.svg: unauthenticated 401
ℹ proxy: authenticated server header received; forged header overwritten; Basic credentials stripped; direct upstream 401
ℹ /: authenticated 200; audit entry hidden or disabled
ℹ /tools: authenticated 200; audit entry hidden or disabled
ℹ /tools/website-audit: authenticated 200; audit entry hidden or disabled
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 37353.8432
```

Flask tests exercise its real before-request protection and the dual-secret cleanup endpoint. Next integration uses a local stub upstream to verify header injection/stripping, response-header non-disclosure and guest override with the gate active. It is not a Render test. Node emitted a nonfatal MODULE_TYPELESS_PACKAGE_JSON warning when importing TypeScript test subjects.

## 4. Direct uploads and proxy boundaries

```text
$ node --test scripts/direct-upload.test.mjs
✔ exact 10 MiB goes directly to storage with no app credentials (41.3554ms)
✔ oversized signing rejection remains readable and uploads no bytes (5.3744ms)
✔ storage failure cannot mark an upload complete (0.8214ms)
ℹ tests 3
ℹ suites 0
ℹ pass 3
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 284.5551
```

These client tests mock storage fetch and metadata responses; they verify transport selection and error handling, not live R2. The actual backend signing size checks are exercised in section 5.

Fresh actual local web-origin regression:

```text
$env:TOOLKIT_TEST_WEB_ORIGIN='http://localhost:3000'
$ node --test scripts/upload-boundary.test.mjs scripts/word-readiness-web.test.mjs
✔ web origin accepts exactly 10 MiB and returns JSON 413 above the limit (8721.5685ms)
✔ local web hides unavailable Word to PDF links and shows a clear direct-page state (9694.1276ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9837.5878

$health = Invoke-WebRequest http://127.0.0.1:5000/health
HTTP 200
{"status":"ok"}
```

The test asserts 10,485,760 bytes -> HTTP 201; 10,485,761 bytes -> HTTP 413 with `{"error":"File exceeds your plan limit"}`. Vercel-hosted and Render-hosted multipart checks are **UNVERIFIED**. This does not override the Vercel Function body ceiling. The supplied Vercel configuration uses direct-to-R2 file bytes instead.

## 5. R2 compatibility

Before fix:

```text
$ .venv/Scripts/python.exe -m pytest tests/test_r2.py -q
AssertionError: assert 'ServerSideEncryption' not in ...
AttributeError: 'Storage' object has no attribute 'upload_headers'
2 failed in 0.52s
```

After fix:

```text
$ .venv/Scripts/python.exe -m pytest tests/test_r2.py tests/test_api.py -q
8 passed in 3.72s
```

Coverage verifies official R2 endpoint detection, region `auto`, SigV4, omission of unsupported SSE headers, AWS encryption preservation, exact-limit signing, oversized signing rejection and size-checked completion. Cloud storage calls are mocked. Live credentials, CORS preflight and actual R2 PUT/GET/delete are **UNVERIFIED**.

## 6. Full regression and build

```text
# Working directory: apps/api
$ .venv/Scripts/python.exe -m pytest tests -q
........................................................................ [ 75%]
........................                                                 [100%]
96 passed in 19.50s

# Working directory: repository root
$ npm run typecheck
> typecheck
> npm run typecheck -w apps/web

> @toolkit/web@0.1.0 typecheck
> tsc --noEmit
```

Both exited 0. The full API run includes Render PostgreSQL connection-string normalization tests.

```text
$env:TOOLKIT_STAGING_DIST_DIR='.next-staging/free-host-build'
$ npm run build
> build
> npm run build -w apps/web

> @toolkit/web@0.1.0 build
> next build --webpack

▲ Next.js 16.4.6 (webpack)
✓ Running next.config.ts took 177ms
- Experiments (use with caution):
  · proxyClientMaxBodySize: 106954752

  Creating an optimized production build ...
✓ Compiled successfully in 18.6s
  Running TypeScript ...
  Finished TypeScript in 6.6s ...
  Collecting page data using 7 workers ...
  Generating static pages using 7 workers (0/27) ...
  Generating static pages using 7 workers (6/27)
  Generating static pages using 7 workers (13/27)
  Generating static pages using 7 workers (20/27)
✓ Generating static pages using 7 workers (27/27) in 2.6s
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

Build exited 0. Next additionally reported generated tsconfig include-path updates for the isolated output directory; those generated changes are restored rather than committed.

### Hosted-flags production build and credential check

A second build used `APP_ENV=staging`, the explicit guest override, enforced limits, direct uploads, disabled Website Audit, and ephemeral generated gate/proxy secrets. Site/API URLs were `.invalid` placeholders; the build made no hosted-service calls. Output directory: `.next-staging/free-hosted-build`.

```text
$ npm run build
> build
> npm run build -w apps/web

> @toolkit/web@0.1.0 build
> next build --webpack

▲ Next.js 16.4.6 (webpack)
✓ Running next.config.ts took 66ms
- Experiments (use with caution):
  · proxyClientMaxBodySize: 106954752

  Creating an optimized production build ...
✓ Compiled successfully in 17.3s
  Running TypeScript ...
  Finished TypeScript in 7.7s ...
  Collecting page data using 7 workers ...
  Generating static pages using 7 workers (0/27) ...
  Generating static pages using 7 workers (6/27)
  Generating static pages using 7 workers (13/27)
  Generating static pages using 7 workers (20/27)
✓ Generating static pages using 7 workers (27/27) in 2.1s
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

Browser asset secret check: PASS (0 credential matches)
```

Exit code 0. The post-build check scanned browser static assets for the two generated credential values without printing either value. No matches were found. This is a targeted check, not a general secret audit. Next's generated include-path notice was omitted from this excerpt; generated path changes were restored after testing.

## Unavailable validation tools

```text
$ docker --version
The term 'docker' is not recognized as a name of a cmdlet, function, script file, or executable program.

$ render --version
The term 'render' is not recognized as a name of a cmdlet, function, script file, or executable program.
```

No new YAML/schema packages were installed. Render blueprint acceptance, Docker image build/DOCX conversion, live PostgreSQL migration and all hosted service checks remain **UNVERIFIED**. D-02, D-08 and D-10 remain open; these deployment adaptations do not resolve the deferred security/reliability batches.
