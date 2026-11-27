# Toolkit diagnosis — Phase 2 status

Updated **27 November 2026** after Batch 2 and private staging preparation. Batch 3 has **not** started. No deployment has occurred. Current totals: **8 Fixed, 7 Open, 2 Deferred**. The original Phase 1 evidence below is retained as history; it is not today's test result.

## Current finding status

| ID | Status | Commit / disposition |
|---|---|---|
| D-01 | Fixed | `073af52`: multipart proxy ceiling fixed; exact 10 MiB succeeds and +1 byte returns JSON 413. Both web-origin checks rerun today. Browser file chooser also displayed a readable size error today. Real S3 remains unverified; signed-upload size checks have mocked coverage. |
| D-02 | Open | IP pinning is not implemented. `4ef044e` disables Website Audit by default when hosted, blocks execution, and removes directory/search/history links; staging Compose pins it off in `83b818d`. Mitigation only. |
| D-03 | Fixed | `8cdab3e`: local cleanup scheduler and accurate retention copy. Deployed cleanup remains unverified. |
| D-04 | Fixed | `2454cc9`: startup executable readiness, unavailable page, hidden links, Docker LibreOffice Writer dependency and build smoke test. `83b818d` packages hosted services. No local LibreOffice install; container conversion remains UNVERIFIED because Docker is absent. |
| D-05 | Open | Upload content validation pending Batch 3; no fix commit. |
| D-06 | Open | Search accessibility pending Batch 4; no fix commit. |
| D-07 | Open | Result handoff behavior/copy pending Batch 4; no fix commit. |
| D-08 | Open | CSRF policy pending Batch 3; no fix commit. The staging password gate is not a CSRF fix. |
| D-09 | Open | Provider error sanitization/output caps pending Batch 4. `4ef044e` adds AI opt-in and hosted cost/usage safeguards, not this finding's fix. |
| D-10 | Open | Worker crash recovery/credit reconciliation pending Batch 4; no fix commit. |
| D-11 | Fixed | `5b4deca`: pricing matches enforced utility allowance. |
| D-12 | Fixed | `cc665f2`: explicit manifest status. |
| D-13 | Deferred | User decision: no lint dependencies in this pass; no fix commit. |
| D-14 | Fixed | `141301a`: smooth-scroll metadata warning corrected. Production CSS preload behavior remains a separate UNVERIFIED check. |
| D-15 | Fixed | `e7fcb7c`: branded icon/social metadata; `4ef044e`: environment-based metadataBase. External social preview remains unverified. |
| D-16 | Deferred | User decision: split the workbench only after all other fixes pass regression; no fix commit. |
| D-17 | Fixed | `20fd04b`: QR guide describes real generation and saved links. |

## Fresh verification and deployment preparation

**Current target: Render only, Free web + API + PostgreSQL.** See the [eight-step guide](FREE_STAGING.md), [technical notes](RENDER_ONLY_TECHNICAL.md) and [new actual command output](RENDER_ONLY_VERIFICATION_2026-11-27.md). Approved encrypted database blob storage and migration: `9d7df68`; plain startup errors: `3d1a70b`; generated shared secrets and Free Blueprint: `02177aa`; production web-origin regression: `376a7e6`. Final API suite: **109 passed in 94.99s**. Typecheck, production build (27 pages), gated 10 MiB/+1-byte upload check and startup tests passed. The real database-storage PDF merge passed. Database payload cap is 200 MiB; files expire at 24 hours with startup/hourly best-effort cleanup. Guest override is ON behind the password gate; limits ON; Website Audit/AI OFF; no S3, Redis or SMTP required. No dependencies were added; the user approved the `file_blobs` schema addition.

**Still UNVERIFIED:** Render Blueprint validation/deployment, account no-card eligibility, generated secret/URL wiring, hosted upload boundaries and TLS/cookies, Free memory/cold starts, live PostgreSQL startup/migration/advisory locking, Docker build and DOCX smoke. Local PostgreSQL and Docker were not available. SQLite tests and offline PostgreSQL migration SQL passed but are not live PostgreSQL verification. No deployment or Batch 3 work occurred; finding totals and Open/Deferred statuses above are unchanged.

**Earlier configuration, retained as history:** the [previous free-hosting output](FREE_STAGING_VERIFICATION_2026-11-27.md) covered Vercel/Render/R2 preparation and 96 API tests. It added bounded in-process jobs/cleanup (`ce5b306`), SMTP-free approved guest mode (`55cc584`), server-to-server authentication (`787bfec`), direct signed uploads (`fae6c93`) and R2 compatibility (`c4ac269`). S3-compatible storage remains optional. The older verification bullets below describe the earlier Compose recipe, not the current Render-only defaults.

- D-04 commit: `2454cc9`; fresh Batch 2 evidence: `12811f9`; private staging configuration: `4ef044e`; deployment packaging: `83b818d`.
- Earlier Batch 2 API run: **81 passed in 21.51s**. Typecheck and production build exited 0; build generated 27 pages. Both required web-origin tests passed again without skips. See [actual command output](VERIFICATION_2026-11-27.md).
- Private staging integration test: unauthorized page/asset/API access returned 401; authenticated pages returned 200; Website Audit was hidden/unavailable. Hosted startup configuration and dependency-health failure cases have automated tests.
- Live internal `/health`: HTTP 200, `{"status":"ok"}`. This checks database SELECT 1 and storage reachability while preserving the status-only API contract. Local storage is read/write/delete checked; S3 uses HeadBucket and still needs a real hosted write test.
- Browser test: selecting a 10 MiB + 1 byte fixture displayed “Files must be 10 MB or smaller for this plan.” The user's 350,459-byte demo PDF also uploaded successfully. Its original file was unchanged and its content was not committed.
- Hosted guest testing is off, usage limits are on, Website Audit is off, and a shared-password gate protects the Next entry point. Local guest behavior is unchanged. AI is off by default; enabling it requires provider settings/costs and a provider-side hard budget for a global spend cap.
- [Deployment guide](PRIVATE_STAGING.md) lists service roles, enforcement locations, required variables and commands. Application inventories are `apps/web/.env.example` and `apps/api/.env.example`; Compose inputs are `infra/.env.staging.example`.
- Both `docker compose ... config --quiet` attempts failed because **docker is not installed**. Compose validation, image build and DOCX container smoke are **UNVERIFIED**, not passed.

## Original Phase 1 evidence (historical)

Date: 17 November 2026. Scope: repository, local Next.js/Flask application, live tool runs, and the available browser. This is a diagnosis only; no application source or schema was changed. The pasted project context is partly dated: the six tools it calls placeholders now have working implementations and passed a local happy-path run.

### Original summary

**17 findings: 0 Blocker, 4 High, 7 Medium, 6 Low.** The TypeScript check, production web build, 65 API tests, fresh SQLite migration, and npm dependency audit passed. All 12 listed tools passed at least one live API happy path; five of six hidden PDF jobs passed. Word to PDF failed locally because LibreOffice is absent. The clearest user-facing failure is an oversized upload through the Next.js proxy returning HTTP 500 rather than the API's HTTP 413. Private hosted staging has not been verified.

### Evidence and limits of testing

- `npm install --dry-run --ignore-scripts --no-audit --no-fund` reported up to date; an actual `npm install` was deferred because Phase 1 forbids dependency/file changes. `npm run typecheck` and `npm run build` passed; Next generated 25 static pages. `apps/api/.venv/Scripts/python.exe -m pytest tests -q` passed **65 tests**. `npm audit --json` reported **zero** advisories across 144 packages. `pip-audit` was unavailable.
- Local live runs covered Merge PDF, Chat with a document, Email and reply writer, Spreadsheet analyst, Invoice and quote maker, Invoice data extractor, Image toolkit, Rewrite/proofread/translate, Meeting notes, QR code and short link, Report writer, and Website audit. PDF subjobs Compress, Split, Reorder, PDF to Word, and PDF to images passed; Word to PDF returned HTTP 422 with “Word conversion service is unavailable.” Downloaded PDFs, images, and QR PNGs opened; the QR short link redirected, including after a later request.
- Spreadsheet answers were independently checked on five generated workbooks: two sheets (West total 20), merged cells and blank rows (sum 30), date-filtered rows (January 2026 sum 30), currency-formatted strings (sum 1,500), and 10,001 rows (sum 10,001). All five passed. Live AI runs returned a grounded document answer, a usable email, text transformation, meeting decisions/actions, report, and website audit for `example.com`.
- All 18 tool routes and `/`, `/tools`, `/pricing`, `/dashboard` returned HTTP 200; unknown tool returned 404; guest `/login` redirected to `/tools`. All 18 manifests passed the constraints in `packages/shared/manifest.schema.json` and the API manifest model. Invoice and extractor lack an explicit `status` property, although the schema permits omission.
- Failure probes: empty merge 400; invalid PDF processing 422; scanned PDF chat 422 with a no-selectable-text message; encrypted PDF conversion 422; excessive text 400; Unicode text 200. Cross-session file download and run detail both returned 404. A fake `.pdf` containing plain text was accepted at upload (201). A file one byte above 10 MiB returned correct 413 from Flask directly, but 500 through `localhost:3000/api/files`.
- Browser: home card stack, grid, and list were visible; a left drag advanced the stack without opening the link. The homepage had no document-wide overflow at 375, 768, 1024, or 1440 px; invoice page had none at 375 px. Console showed a CSS preload warning; the server warned about smooth scroll metadata. These measurements do not establish full mobile usability, keyboard accessibility, or color contrast.
- Fresh SQLite Alembic upgrade passed in an isolated database and model columns matched. Isolated `cleanup_once()` removed an expired database row and encrypted blob. PostgreSQL, hosted S3, SMTP, Google OAuth, deployed worker/cleanup, and backups were not available for verification.

## Findings

| ID | Severity | Area | Tool or page | What is wrong | How to reproduce | File and line | Proposed fix | Effort |
|---|---|---|---|---|---|---|---|---|
| D-01 | High | Upload/proxy | All file tools | A 10 MiB + 1 byte upload through the web origin returns 500 instead of a clear size error. Flask directly returns 413; Next truncates/rejects the request body before the rewrite forwards it. | POST multipart file over 10 MiB to `:3000/api/files`, then repeat at `:5000/api/files`. | `apps/web/next.config.ts:5-9`; `apps/api/app/routes.py:243-249` | Align the web proxy body limit with the advertised file limit, or give uploads a direct path; return a structured 413 at the web boundary. Add a regression test through the web origin. | M |
| D-02 | High | Security | Website audit | A DNS rebinding window remains: public IPs are checked, then `requests.get` resolves the hostname again. Any public TCP port is accepted. This is a code-level SSRF risk, **not a demonstrated exploit**. | Compare the preflight `getaddrinfo` with the subsequent request by hostname; a hostname whose DNS answer changes between calls could reach an unapproved address. | `apps/api/app/web_urls.py:22-37`; `apps/api/app/website_audit.py:56-65` | Pin the validated destination IP for the connection while preserving Host/TLS verification; restrict ports, redirects, and outbound network access. Test rebinding with controlled DNS. | L |
| D-03 | High | Privacy/operations | File tools, local preview | The UI says uploaded files are “scheduled for deletion after 24 hours,” but the local launcher starts only Flask and Next. `cleanup_once()` works when invoked manually; no local schedule invokes it. Expired downloads are blocked, but encrypted blobs/rows remain until cleanup runs. | Run local `npm run dev`; inspect started processes and wait beyond expiry, or call `cleanup_once()` manually to remove an expired fixture. | `scripts/dev.mjs:84-96`; `apps/web/components/tool/ToolWorkbench.tsx:46`; `apps/api/cleanup.py:11-27` | Start a local cleanup process/scheduler and verify timed deletion, or change local copy to accurately describe expiry until scheduled cleanup exists. Keep hosted schedule under test. | S |
| D-04 | High | Dependency/runtime | Word to PDF | The tool is offered locally but conversion cannot run without LibreOffice/`soffice`; a valid DOCX run returned 422 “Word conversion service is unavailable.” | Upload a valid DOCX and run Word to PDF on the current machine. | `apps/api/app/processing.py:135-145` | Bundle/provision LibreOffice in supported local and hosted runtimes; add a startup readiness check and end-to-end conversion smoke test. | M |
| D-05 | Medium | Upload validation | File tools | Upload trusts extension/MIME and stores arbitrary content; a plain-text body named `.pdf` returned 201. Processing rejects it later, so users wait until run time for the error and storage accepts junk. | POST a text body as a `.pdf` file to `/api/files`. | `apps/api/app/routes.py:235-257` | Validate magic/content and supported format at upload, with safe parsing limits; retain per-tool validation for deeper checks. | M |
| D-06 | Medium | Accessibility | Search box | The results container declares `role=listbox` but contains links without options or combobox/active-descendant keyboard behavior. Slash shortcut checks only input/textarea and can capture `/` in editable regions. | Search for a tool, inspect the accessibility tree and try Arrow keys; type `/` in a `contenteditable` region. | `apps/web/components/shell/SearchBox.tsx:10-25` | Use a semantic link list or implement the full combobox pattern; ignore shortcuts in all editable targets. | S |
| D-07 | Medium | UX/flow | PDF result | “Send to another tool” only navigates to Chat or Spreadsheet; it does not pass the generated file/result. The label promises a transfer that does not occur. | Finish a PDF run, click “Send to another tool,” choose a destination, and inspect its empty input. | `apps/web/components/tool/ToolWorkbench.tsx:48,166` | Transfer a compatible file ID/result via a safe handoff, or label the control as navigation until handoff exists. | M |
| D-08 | Medium | Security | Mutating API routes | Origin validation rejects a bad Origin but accepts requests with no Origin. Cookie SameSite reduces browser exposure, yet this is an incomplete CSRF boundary for authenticated mutations. No exploit was demonstrated. | POST a mutation without an `Origin` header; compare with a disallowed Origin. | `apps/api/app/routes.py:40-56`; `apps/api/app/__init__.py:15-17` | Require an explicit CSRF token or trusted Origin/Referer policy for cookie-authenticated mutations; test browser and nonbrowser clients. | M |
| D-09 | Medium | AI/error handling | AI tools | Provider HTTP/shape failures are caught as raw exception strings and copied to run errors (up to 500 chars), which may reveal internal provider details. Response content has no explicit size cap before storage/rendering. | Make the configured provider return 5xx or malformed JSON; inspect `/api/runs/<id>` error and result size behavior. | `apps/api/app/ai_gateway.py:20-29`; `apps/api/app/runs.py:80-90` | Map provider failures to stable user messages, log sanitized diagnostics server-side, cap response size/tokens and validate shape. | M |
| D-10 | Medium | Jobs | Long-running AI/file jobs | Run status is set to `running` before work, but no stale-run recovery is visible if the worker process dies; the client eventually times out after 300 polls. This is a code-level reliability risk, not a reproduced crash. | Kill a worker after it claims a run, then query status later. | `apps/api/app/runs.py:17-25`; `apps/web/components/tool/ToolWorkbench.tsx:133-135`; `apps/api/worker.py:1` | Add heartbeat/lease and stale-run failure or retry handling, including credit reconciliation, then test worker termination. | M |
| D-11 | Medium | Product/copy | Pricing | Pro utility runs are described as “Fair use,” while the API has a specific 1,000-run daily allowance when limits are enabled. The current testing mode pauses limits, so this is a future activation mismatch. | Compare Pro pricing text and API plan values. | `apps/web/app/pricing/page.tsx:6`; `apps/api/app/limits.py:12-14` | Publish the actual limit or make an explicit fair-use policy match enforcement before re-enabling quotas. | S |
| D-12 | Low | Manifest consistency | Invoice maker, extractor | These two active manifests omit explicit `status`; other active manifests declare preview status. The schema and app default permit omission, so this is inconsistency rather than a validation failure. | Inspect the two JSON manifests against the others. | `apps/web/sample-data/manifests/invoice-maker.json:1`; `apps/web/sample-data/manifests/data-extractor.json:2` | Add explicit active/preview status consistent with real behavior and validate all manifests in CI. | S |
| D-13 | Low | Build quality | Web | No lint command or lint gate is defined; typecheck/build do not replace lint checks. | Inspect root and web package scripts; `npm run lint` is undefined. | `package.json:5-9`; `apps/web/package.json:5-9` | Add a justified lint setup and CI gate, then clean findings. | M |
| D-14 | Low | Browser warnings | All pages | Next warns about `scroll-behavior: smooth` on `<html>` without `data-scroll-behavior="smooth"`; browser console also reported CSS preload timing warnings. No hydration mismatch was observed in this session. | Load the home page in development and inspect server/browser consoles. | `apps/web/app/globals.css:7`; `apps/web/app/layout.tsx:11-18` | Add the Next scroll attribute if smooth scrolling is intentional; inspect production preload behavior before treating the preload warning as a defect. | S |
| D-15 | Low | SEO | Site shell | Metadata has title/description but no explicit Open Graph metadata or favicon asset in the app tree. Social previews and brand icon are therefore unverified/likely generic. | Inspect metadata and `apps/web/app` assets. | `apps/web/app/layout.tsx:8` | Add branded icon and Open Graph metadata/assets, then inspect rendered head/social preview. | S |
| D-16 | Low | Maintainability | PDF/chat workbenches | `ToolWorkbench.tsx` still combines PDF run/upload/result flow, chat file flow, shared UI, and dispatch in one dense file, raising regression risk. | Inspect file and component boundaries. | `apps/web/components/tool/ToolWorkbench.tsx:30-48,61-205` | After every tool's regression suite passes, split PDF and chat workbenches and shared primitives into focused files without changing behavior. | M |

| D-17 | Low | Copy | QR and short link | The active QR tool's guide said it showed a sample result, and its workbench called functional local links “preview links.” Found in the Batch 1 rendered-copy sweep. | Open `/tools/qr-and-short-link` with the API enabled and read “How it works” and the link guidance. | `apps/web/app/tools/[slug]/page.tsx:20`; `apps/web/components/tool/QrWorkbench.tsx:49` | Describe the working QR PNG and saved short link, and label local links accurately. | S |

### Code-quality and integration notes

The demo card data and `CardData` fields match; the home stack rendered in all three modes. Dedicated workbench files already exist for invoice, extractor, email, text, image, meeting, QR, report, website audit, and spreadsheet. The remaining workflows inside `ToolWorkbench.tsx` are PDF (`PdfWorkbenchComplete`), chat (`AiFileWorkbench` and a sample fallback), upload/file rows, side rail, progress, result handoff, and dispatch. A behavioral split should follow—not precede—regression coverage. A broad dead CSS/unused export audit and bundle-size baseline remain unverified; no source deletion is proposed from this diagnosis.

## Original per-tool scorecard (17 November)

`PASS` means the named dimension was exercised and passed in this environment. `FAIL` means a reproduced failure (or a demonstrated copy/semantic mismatch). `UNVERIFIED` means the requested breadth was not covered; a happy-path pass does not imply production readiness. Failure coverage is marked PASS only when meaningful negative inputs were tried for that tool. Accessibility and mobile marks are conservative because document-wide overflow checks and basic accessibility-tree inspection are not full audits.

| Tool | Happy path | Failures | A11y | Mobile | Copy |
|---|---|---|---|---|---|
| Merge PDF | PASS | PASS | UNVERIFIED | UNVERIFIED | FAIL (D-03, D-07) |
| Chat with a document | PASS | PASS (scanned PDF) | UNVERIFIED | UNVERIFIED | FAIL (D-03) |
| Email and reply writer | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | PASS |
| Spreadsheet analyst | PASS (5 shapes) | UNVERIFIED | UNVERIFIED | UNVERIFIED | PASS |
| Invoice and quote maker | PASS (invoice PDF) | UNVERIFIED | UNVERIFIED | PASS (375 px overflow) | PASS |
| Invoice data extractor | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | PASS |
| Image toolkit | PASS (5 variants) | UNVERIFIED | UNVERIFIED | UNVERIFIED | PASS |
| Rewrite/proofread/translate | PASS (Unicode) | PASS (long text) | UNVERIFIED | UNVERIFIED | PASS |
| Meeting notes | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | PASS |
| QR code and short link | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | PASS |
| Report writer | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | PASS |
| Website audit | PASS | PASS (private URL blocked) | UNVERIFIED | UNVERIFIED | PASS |
| Compress PDF | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | FAIL (D-03, D-07) |
| Split PDF | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | FAIL (D-03, D-07) |
| PDF to Word | PASS | PASS (encrypted PDF) | UNVERIFIED | UNVERIFIED | FAIL (D-03, D-07) |
| Word to PDF | FAIL (D-04) | UNVERIFIED | UNVERIFIED | UNVERIFIED | FAIL (D-03, D-07) |
| Reorder PDF | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | FAIL (D-03, D-07) |
| PDF to images | PASS | UNVERIFIED | UNVERIFIED | UNVERIFIED | FAIL (D-03, D-07) |

The PDF download checks were performed through live API runs; the scorecard does not claim every tool's UI download or copy button was clicked. Invoice numbering/tax/rounding have existing automated coverage, but this session did not independently compare all currency/tax edge cases or export the extractor CSV for a row-by-row check.

## Staging readiness

| Item | Status | Evidence / what remains |
|---|---|---|
| PostgreSQL | UNVERIFIED | Config requires it for hosted environments (`apps/api/app/config.py:57`); no hosted instance or PostgreSQL migration run was available. Fresh SQLite migration passed. |
| Private S3 bucket | UNVERIFIED | S3 storage and signed upload path exist (`apps/api/app/storage.py:18-45`, `apps/api/app/routes.py:268-314`); bucket policy, encryption, lifecycle, and hosted transfer not tested. |
| SMTP / email link | UNVERIFIED | Auth routes exist; no outbound mail service was exercised. Guest mode hides sign-in locally. |
| Worker process | UNVERIFIED | Worker entrypoint exists; no deployed worker, crash/retry, or queue recovery test. |
| Expiry cleanup schedule | FIXED locally / UNVERIFIED hosted | Local launcher now starts cleanup (D-03). Staging Compose defines an hourly cleanup service; it has not been deployed. |
| Secrets / configuration | UNVERIFIED | Hosted config rejects missing PostgreSQL/S3/SMTP and weak secret; no hosted secret manager/config audit. Do not print secrets. |
| HTTPS / CORS / CSRF | UNVERIFIED | Cookie flags depend on environment; no TLS endpoint reviewed. Origin gap D-08 remains. |
| Health endpoint | VERIFIED locally / UNVERIFIED hosted | Live 200 plus automated database/storage failure checks passed on 27 November. S3 HeadBucket and load-balancer behavior remain unverified against hosted services. |
| Logging/monitoring | UNVERIFIED | Local server output observed; no hosted aggregation, alerting, or retention verified. |
| Backups/restore | MISSING evidence | No PostgreSQL or object-store backup and restore drill documented or run. |

## Approved scope and dependency decisions

- **D-04 dependency justification (approved for hosted use):** Word-to-PDF conversion invokes LibreOffice Writer. The API image already installed the broad LibreOffice package; Batch 2 uses `libreoffice-writer` explicitly and makes the image build convert and read a DOCX before it can succeed. This keeps the local workstation free of LibreOffice. The Docker build smoke remains UNVERIFIED here because Docker is unavailable in this environment.
- **Phase 2 is approved in batches.** Stop after each batch and wait for “continue” before the next one.
- The user explicitly approved the Render-only staging `file_blobs` migration (`9d7df68`). No routes or public API contract were changed. Further unapproved schema/API changes still require approval.
- D-13 lint is deferred by user decision; no lint dependency was added. LibreOffice is hosted-only and justified above. Gunicorn 27.0.1 was announced before adding it to the API image as the hosted WSGI server; it was not installed locally. See the deployment guide for its source and rationale.
- Hosted staging deployment, secret-manager writes, and production-like infrastructure should be reviewed against the chosen host and credentials before execution.

## UNVERIFIED and how to verify

- Actual `npm install` and Python vulnerability audit: run install in a writable dependency phase; install/run `pip-audit` or an approved equivalent against `apps/api/requirements*.txt` without disclosing secrets.
- Full per-tool failure matrix: exercise empty/wrong/oversized/corrupt/encrypted/scanned/long/Unicode input as applicable for each tool, plus double-submit, refresh mid-run, cancel, loading/progress/error UI, downloads, copy, and rate/credit prompts through the browser. Cancellation has no visible UI; define expected behavior first.
- AI absent/fallback behavior, prompt injection, output caps/cost accounting: run an isolated no-provider config and controlled malicious document/provider responses; do not treat current configured-provider passes as fallback passes.
- Invoice/quote international edge cases and extractor CSV: compare generated PDFs and CSV cells with independently calculated fixtures for numbering, currencies, tax/rounding, quote-specific fields, and multi-page layout.
- Every tool's keyboard-only use, focus states, labels, contrast, screen-reader announcements, reduced motion, touch drag, and mobile layout at all four requested widths. Home and invoice width checks above are only overflow checks. Search results and no-match state need a complete keyboard session.
- Full route navigation/back behavior, `error.tsx`/not-found UI, bundle metrics, image layout shift, unused exports/dead CSS, external social preview and production CSS preload/browser console behavior. Batch 1 completed the visible stale-copy sweep; the historical 18-route HTTP 200 check does not establish every visual detail.
- Auth email-link single-use/expiry, Google OAuth, SMTP, hosted cookie/TLS behavior, guest-mode staging exposure, request rate limits, S3 signed uploads and cleanup, Redis/RQ crash recovery, PostgreSQL migration, backups, and restore. These require disposable hosted services and test accounts.
- Website Audit rebinding exploit: use controlled DNS/network fixtures and an isolated outbound network; current finding is based on the two-resolution code path.
- Docker Compose validation and image builds, including the DOCX-to-PDF build smoke: run the commands in PRIVATE_STAGING.md on a Docker-capable host. Both local attempts returned command-not-found. No container or hosted-service success is claimed.

## Recommended fix order

1. **High:** D-01 upload response; D-02 website fetch network boundary; D-03 deletion schedule and copy; D-04 Word-to-PDF runtime/readiness.
2. **Medium:** D-05 validate upload content; D-08 CSRF policy; D-09 sanitize/cap provider responses; D-10 recover stale jobs; D-06 search accessibility; D-07 result handoff wording/behavior; D-11 pricing limits.
3. **Low:** D-12 manifest status, D-13 lint gate, D-14 scroll/preload warning, D-15 metadata, D-17 QR copy, D-16 workbench split **only after** complete regression checks.

Batch 2 and private staging preparation are complete to the verification limits above. Stop here; Batch 3 requires a new instruction. The status table at the top is authoritative. For later fixes, reproduce first, add automated backend coverage, and rerun typecheck, build, API tests and the relevant reproducing check after each logical change.
