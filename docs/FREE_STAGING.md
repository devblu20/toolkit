# Private senior-review staging: Vercel + Render + R2

Prepared 27 November 2026. **Not deployed. Batch 3 has not started.** This guide supersedes the earlier SMTP/Redis staging recipe for this specific guest-testing deployment. No schema changes or new package dependencies were introduced.

## Architecture and limits

The browser first authenticates to Next with Basic Auth (username `staging`). Next strips that credential and injects a separate `X-Toolkit-Proxy-Secret` header into API rewrites. Flask rejects every path except `/health` without the matching secret, including unknown routes. Keep both secrets server-only. API shared-secret enforcement is in `apps/api/app/__init__.py`; hosted startup validation is in `apps/api/app/config.py` and `apps/web/lib/staging-config.ts`; web injection/gating is in `apps/web/proxy.ts`.

API jobs run in a standard-library executor with one active job and at most four accepted active/pending jobs per process. Full capacity returns a readable 503; failed reservations use existing run failure/refund behavior. Use **one Gunicorn worker, no preload**. `apps/api/start_render.py` validates settings, runs migrations and starts one worker with four request threads. `IN_PROCESS_JOBS=1` and `QUEUE_ENABLED=1` together fail startup. No Redis or separate worker service is needed.

`IN_PROCESS_CLEANUP=1` starts cleanup immediately and then hourly while the process is alive. Render free services sleep after inactivity, so the timer is **best effort**, not a guaranteed wall-clock hourly schedule. Sleeping/restarts can interrupt jobs; this does not fix D-10 crash recovery. Configure a one-day R2 lifecycle deletion rule for the dedicated testing bucket as a second cleanup layer. File downloads are independently blocked after expiry. [Render free-service limits](https://render.com/docs/free)

Render free PostgreSQL expires after 30 days and is not durable production storage. Render free API memory/CPU suitability for large spreadsheets, PDF conversions and concurrent users is **UNVERIFIED**. Test with your senior's actual documents; keep the scope to a small private review. [Render free database limits](https://render.com/docs/free)

## Upload decision: what is and is not confirmed

**We cannot confirm a deployed Vercel 10 MiB proxy upload without deploying.** Local Next-to-Flask multipart regression accepts exactly 10 MiB and rejects 10 MiB + 1 byte with JSON 413. That is not proof of Vercel's edge behavior.

Vercel Functions default to a 4.5 MB payload ceiling. The newer 20 MiB beta requires Performance/4 GB memory, while Hobby uses 2 GB. Setting Next's `proxyClientMaxBodySize` cannot raise a platform Function limit. External rewrites are a different path, so this guide does not claim that every external rewrite is capped at 4.5 MB. Their exact production behavior for this app remains UNVERIFIED. [Function payload limits](https://vercel.com/docs/errors/function_payload_too_large), [memory limits](https://vercel.com/docs/functions/configuring-functions/memory)

For **Vercel free**, set `NEXT_PUBLIC_DIRECT_UPLOADS=true`. Every existing workbench's `/files` call uses the shared client helper: request a signed URL through Next, PUT the bytes from the browser directly to R2, then call completion through Next. Only small JSON messages cross Vercel. Signing enforces the 10 MiB free-plan limit; completion checks the actual stored length and deletes a mismatched object. The signed URL is a short-lived capability, not the API shared secret. A client bypassing completion can leave an unready object until cleanup/lifecycle; no storage-provider upload-body cap is claimed.

The signing API returns HTTP 201 at exactly 10 MiB and JSON 413 above it in automated tests. The UI displays errors and never marks a failed R2 PUT complete. Real R2 transfer, CORS and Vercel hosting remain **UNVERIFIED**. Downloads use short-lived R2 redirects; do not replace them with a function that buffers large files.

`apps/web/vercel.json` enables `skipMiddlewareRequestBody`: the password/header gate reads only headers, and external rewrite targets still receive their body. It does not increase Function payload limits. [Vercel setting](https://vercel.com/changelog/skip-sending-request-bodies-to-routing-middleware)

### If file bytes must pass through the web proxy

Host Next as a Render **Node web service**, using `infra/render-web-fallback.yaml` instead of Vercel. Repository root: leave blank. Build: `npm ci --include=dev && npm run build`. Start: `npm run start -w apps/web -- --hostname 0.0.0.0 --port $PORT`. Node: 24. Set `NEXT_PUBLIC_DIRECT_UPLOADS=false`, retain the gate and shared secret, and change `NEXT_PUBLIC_SITE_URL` / API `PUBLIC_WEB_URL` to the Render web HTTPS URL. Update bucket CORS to that origin. Use the API's HTTPS URL for `API_INTERNAL_URL`. Local regression verifies this ordinary Next/Flask path; the deployed Render path still needs a boundary test. Two free web services share the account's free-instance allowance. No separate Redis, worker, SMTP, or public bucket is needed.

## Render API and PostgreSQL

Root `render.yaml` describes one free Docker web service and one free PostgreSQL database in the same region. It does not create a web frontend, worker, Redis, SMTP or R2 bucket. Import only when you are ready to deploy; nothing was submitted to Render here. Automatic deploys are off in the blueprint.

The API Docker build includes LibreOffice Writer and runs the DOCX-to-PDF smoke test. `start_render.py` normalizes Render's `postgresql://` or `postgres://` connection URL to the installed psycopg 3 driver via `Settings`. The database stays restricted to Render's internal network. `/health` is open, returns only status, and checks database/storage. A successful health check does not prove signed PUT permissions or job completion.

### Every API application setting

Values below are instructions/placeholders, not credentials. Blank/omit means the default is appropriate for this recipe.

| Variable | Value for this setup | Where it comes from / purpose |
|---|---|---|
| `APP_ENV` | `staging` | Blueprint; enables hosted validation and secure cookies. |
| `DATABASE_URL` | Automatic | Blueprint `fromDatabase.connectionString`, internal Render PostgreSQL URL. |
| `SECRET_KEY` | Generated, 32+ characters | Blueprint `generateValue`; keep stable to preserve sessions. |
| `TOOLKIT_PROXY_SECRET` | Generated, 32+ characters | Blueprint; copy this same value into Vercel's server environment. Never public. |
| `PUBLIC_WEB_URL` | `https://YOUR-SITE.vercel.app` | Your stable Vercel domain; exact origin for API origin checks. |
| `TOOLKIT_GUEST_TESTING` | `1` | Blueprint; allows testing without sign-in. |
| `ALLOW_HOSTED_GUEST_TESTING` | `1` | Explicit approved hosted override; blueprint. |
| `ENFORCE_USAGE_LIMITS` | `1` | Blueprint; hosted API always enforces limits. |
| `WEBSITE_AUDIT_ENABLED` | `0` | Blueprint; keep off until D-02 is fixed. |
| `IN_PROCESS_JOBS` | `1` | Blueprint; use bounded executor inside the API. |
| `QUEUE_ENABLED` | `0` | Blueprint; no Redis/RQ worker. |
| `REDIS_URL` | Omit | Unused with queue off. |
| `IN_PROCESS_CLEANUP` | `1` | Blueprint; startup/hourly best-effort cleanup. |
| `CLEANUP_TRIGGER_TOKEN` | Generated, 32+ characters | Blueprint; separate admin-only cleanup token. Do not put on Vercel. |
| `STORAGE_BACKEND` | `s3` | Blueprint; R2 uses the S3-compatible adapter. |
| `S3_BUCKET` | Your private bucket name | R2 dashboard. Use a dedicated test bucket. |
| `S3_ENDPOINT` | `https://ACCOUNT_ID.r2.cloudflarestorage.com` | R2 bucket S3 API endpoint; use dashboard endpoint for jurisdiction-specific buckets. |
| `S3_REGION` | `auto` | R2 requirement; blueprint. |
| `AWS_ACCESS_KEY_ID` | R2 access key ID | R2 S3 API credentials, scoped Object Read & Write to this bucket. |
| `AWS_SECRET_ACCESS_KEY` | Matching R2 secret | Same R2 credential creation screen; API secret manager only. |
| `AWS_SESSION_TOKEN` | Omit | Only needed if using temporary credentials; normal R2 keys do not use it. |
| `STORAGE_DIR` | Omit | Only used by local encrypted storage, not R2. |
| `STORAGE_KEY` | Omit | Only used by local encrypted storage, not R2. |
| `AI_ENABLED` | `0` initially | Blueprint; set `1` only after provider settings and provider-side budget are ready. |
| `AI_BASE_URL` | Omit when off | AI provider's OpenAI-compatible API base URL. |
| `AI_API_KEY` | Omit when off | Provider secret manager key; API only. |
| `AI_MODEL` | Omit when off | Provider's supported model identifier. |
| `AI_INPUT_USD_PER_MILLION` | Omit/`0` when off | Actual model input token price; positive value required when hosted AI is on. |
| `AI_OUTPUT_USD_PER_MILLION` | Omit/`0` when off | Actual model output token price; positive value required when hosted AI is on. |
| `SMTP_HOST` | Omit | Not required in approved guest mode. Required again if disabling guest mode. |
| `SMTP_PORT` | Omit (587) | Only relevant when email sign-in is restored. |
| `SMTP_FROM` | Omit | Sender address if email sign-in is restored. |
| `SMTP_USER` | Omit | Mail provider login if email sign-in is restored. |
| `SMTP_PASSWORD` | Omit | Mail provider secret if email sign-in is restored. |
| `GOOGLE_CLIENT_ID` | Omit | OAuth is unused in guest mode. |
| `GOOGLE_CLIENT_SECRET` | Omit | OAuth is unused in guest mode; paired with ID if later enabled. |
| `PORT` | Automatic | Render injects the listening port; startup defaults to 10000. |
| `WINDIR` | Omit | Windows font discovery only; Docker uses Linux fonts. |

SDK/OS settings are not required here: `AWS_PROFILE`, `AWS_SHARED_CREDENTIALS_FILE`, `AWS_CONFIG_FILE`, `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `REQUESTS_CA_BUNDLE`, `SSL_CERT_FILE`. Leave unset unless your administrator explicitly configures an alternative credential/proxy/CA chain. `PATH` is supplied by the container so startup can find LibreOffice and Gunicorn. No real keys are in templates.

Anonymous limits remain enabled: up to 10 uploads/day, two utility runs/day, and two AI runs per tool/day under the existing anonymous/session/IP rules. Reverse-proxy users can share an IP allowance, so a small group may hit the same cap. Guest override bypasses sign-in, **not quotas**. Per-account/anonymous quotas are not a global AI spending budget; configure a provider-side budget before enabling AI.

## Vercel web settings and every web variable

- Framework preset: **Next.js**.
- Root Directory: **apps/web**. Enable inclusion of files outside the root for the workspace/root lockfile.
- Node.js: **24.x**.
- Install command: `cd ../.. && npm ci --include=dev`.
- Build command: `npm run build` (runs the apps/web script from that root).
- Output directory: Next.js default (`.next`); no static export.
- Apply the following to the Vercel environment you intend to share. Rebuild after changing any `NEXT_PUBLIC_*` value. Use one stable domain; API origin checks intentionally do not allow arbitrary preview domains.

| Variable | Value | Where to get it / purpose |
|---|---|---|
| `APP_ENV` | `staging` | Set explicitly; activates startup checks and gate. |
| `API_INTERNAL_URL` | `https://YOUR-API.onrender.com` | Render API service URL; despite the name it is public HTTPS here. |
| `NEXT_PUBLIC_SITE_URL` | Your HTTPS Vercel URL | Vercel project domain; same origin as API `PUBLIC_WEB_URL`. |
| `STAGING_GATE_ENABLED` | `1` | Password protection. Cannot be disabled when hosted. |
| `STAGING_GATE_PASSWORD` | Random password, 16+ characters | Create in a password manager; share only with invited reviewers. Username is `staging`. |
| `TOOLKIT_PROXY_SECRET` | Same value as API | Copy Render-generated value into Vercel's secret environment. Never prefix NEXT_PUBLIC. |
| `NEXT_PUBLIC_API_ENABLED` | `true` | Use real workbenches. |
| `NEXT_PUBLIC_GUEST_TESTING` | `true` | Guest testing UI. |
| `ALLOW_HOSTED_GUEST_TESTING` | `1` | Explicit override, matching the API. |
| `NEXT_PUBLIC_ENFORCE_USAGE_LIMITS` | `1` | Show limits; API enforces them independently. |
| `NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED` | `false` | Hide the disabled tool from directory/search. |
| `NEXT_PUBLIC_DIRECT_UPLOADS` | `true` | Browser-to-R2 uploads avoid large Vercel request bodies. |
| `NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE` | `true` after API image smoke passes | API Docker includes LibreOffice; keep false if the API image is not ready. |
| `NEXT_PUBLIC_AI_ENABLED` | `false` initially | Change to true only with API `AI_ENABLED=1` and provider configuration. |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | `false` | No OAuth in guest mode. |
| `TOOLKIT_STAGING_DIST_DIR` | Omit | Local isolated-test build output only. |
| `TOOLKIT_STAGING` | Omit/`0` | Legacy isolated-test output switch; not hosted staging mode. |
| `TOOLKIT_TEST_WEB_ORIGIN` | Omit | Local test runner only; not used by hosted app. |
| `NODE_ENV` | Platform managed | Vercel sets production for its builds/runtime. |
| `PORT` | Platform managed | Vercel handles routing; Render fallback injects its own port. |
| `NODE_VERSION` | Render fallback only: `24` | Vercel uses project settings instead; native Render service uses this platform variable. |

Do not place API database, R2, cleanup, or AI credentials on Vercel. The web needs only its gate password and shared proxy secret. Vercel's platform-managed variables are not read by Toolkit itself.

## R2 configuration and CORS

Create a private bucket and keep public access / r2.dev disabled. Create bucket-scoped S3 API credentials with Object Read & Write permissions. Use the S3 endpoint from the dashboard and region `auto`. The adapter detects official `*.r2.cloudflarestorage.com` hosts, signs using SigV4 and omits unsupported AWS SSE headers. R2 encrypts objects at rest automatically; AWS S3 retains its explicit AES256 header. [R2 API compatibility](https://developers.cloudflare.com/r2/api/s3/api/), [R2 encryption](https://developers.cloudflare.com/r2/reference/data-security/)

Copy `infra/r2-cors.example.json` into the bucket's CORS policy and replace its placeholder with your **exact** site origin, without a trailing slash. Add the Render-web origin only if using that fallback. Do not use wildcard origins for this private review.

```json
[
  {
    "AllowedOrigins": ["https://YOUR-SITE.vercel.app"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

R2 handles preflight OPTIONS itself. Do not put the Toolkit proxy/cleanup secret in bucket CORS headers or browser requests. Signed URLs expire after five minutes; retrying an upload obtains a new URL. CORS does not make the bucket public. [R2 CORS guidance](https://developers.cloudflare.com/r2/buckets/cors/)

## Protected cleanup fallback

Call the API directly from a trusted administrator machine or scheduler using **both** secrets. `/internal/cleanup` is deliberately outside the web app's `/api/*` rewrite, so knowing the reviewer password alone does not expose it. Missing or wrong proxy/cleanup credentials return 401; a missing cleanup-token configuration disables the endpoint. It returns `{"deleted": N}` on success, or a generic 503 if storage/database cleanup fails. No secrets or file names are returned.

PowerShell example (populate these environment variables privately first; do not paste actual values into chat):

```powershell
$headers = @{
  'X-Toolkit-Proxy-Secret' = $env:TOOLKIT_PROXY_SECRET
  'X-Toolkit-Cleanup-Token' = $env:CLEANUP_TRIGGER_TOKEN
}
Invoke-RestMethod -Method Post -Uri "$env:API_INTERNAL_URL/internal/cleanup" -Headers $headers
```

This also wakes a sleeping Render service; allow for its cold start and retry if the first request times out. An hourly external scheduler can call it, but no scheduler was provisioned. R2 lifecycle should remain enabled independently.

## Verification boundary

See `FREE_STAGING_VERIFICATION_2026-11-27.md` for actual local command output, failures reproduced and final results. **UNVERIFIED:** Vercel build/runtime behavior, deployed multipart boundaries, real R2 signing/PUT/GET/CORS/delete/lifecycle, Render blueprint acceptance, Linux Docker build/DOCX smoke, PostgreSQL migration on Render, free-tier memory/cold starts, timer operation across host sleep, interrupted job recovery and live AI budgets. Docker/Render CLI are unavailable locally. No hosted credentials were used, no account settings changed, no secrets printed, and no deployment was performed.
