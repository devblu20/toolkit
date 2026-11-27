# Render-only staging: technical notes

This is the current free private-review recipe. Older Vercel/R2 reports describe earlier configurations. Nothing has been deployed; Batch 3 remains unstarted. No package dependencies were added in this change. The approved schema addition is Alembic revision `f27112026db1`, table `file_blobs`.

## Blueprint and secrets

The root `render.yaml` creates two Free web services and one Free PostgreSQL database in Oregon. Repository root is used for both builds. Next.js uses Node 24; API uses the existing Dockerfile with LibreOffice and its build-time DOCX conversion smoke. Automatic service deploys are off. Blueprint auto-sync is a separate Render setting; future YAML changes may still trigger Blueprint updates.

| Variable / setting | Source | Service |
|---|---|---|
| `STAGING_GATE_PASSWORD` | Only required application input; 16+ characters | Web only |
| `TOOLKIT_PROXY_SECRET` | `generateValue` in `toolkit-staging-proxy`, linked to both services | Web + API, same value automatically |
| `SECRET_KEY`, `CLEANUP_TRIGGER_TOKEN` | `generateValue` in `toolkit-staging-api-secrets` | API only |
| `DATABASE_URL` | `fromDatabase: toolkit-db`, internal connection string | API |
| `API_INTERNAL_URL` | API service's built-in `RENDER_EXTERNAL_URL` via `fromService` | Web; public HTTPS API URL despite the variable name |
| `PUBLIC_WEB_URL` | Web service's built-in `RENDER_EXTERNAL_URL` via `fromService` | API |
| `NEXT_PUBLIC_SITE_URL` | `scripts/render-web.mjs` derives it from its own `RENDER_EXTERNAL_URL` | Web, during build and start |
| `PORT`, `RENDER_EXTERNAL_URL` | Render built-ins | Each web service |
| `NODE_VERSION=24`, `APP_ENV=staging` | Blueprint | Node version on web; environment on both |
| `STAGING_GATE_ENABLED=1` | Blueprint | Web |
| `TOOLKIT_GUEST_TESTING=1`, `ALLOW_HOSTED_GUEST_TESTING=1` | Blueprint | API; override also on web |
| `NEXT_PUBLIC_GUEST_TESTING=true`, `NEXT_PUBLIC_API_ENABLED=true` | Blueprint | Web |
| `ENFORCE_USAGE_LIMITS=1`, `NEXT_PUBLIC_ENFORCE_USAGE_LIMITS=1` | Blueprint | API / web respectively |
| `WEBSITE_AUDIT_ENABLED=0`, `NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED=false` | Blueprint | API / web respectively |
| `QUEUE_ENABLED=0`, `IN_PROCESS_JOBS=1`, `IN_PROCESS_CLEANUP=1` | Blueprint | API |
| `STORAGE_BACKEND=database`, `DATABASE_STORAGE_MAX_MB=200` | Blueprint | API |
| `NEXT_PUBLIC_DIRECT_UPLOADS=false` | Blueprint | Web; multipart bytes go through Next |
| `AI_ENABLED=0`, `NEXT_PUBLIC_AI_ENABLED=false` | Blueprint | API / web respectively |
| `NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE=true` | Blueprint | Web; API image must pass its LibreOffice smoke |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false` | Blueprint | Web |

All other application variables and descriptions remain in `apps/api/.env.example` and `apps/web/.env.example`. Leave optional SMTP, Redis, OAuth and S3 credentials unset for this recipe. No credentials need copying between services. Never change `SECRET_KEY` casually: it derives the database file-encryption key as well as signing sessions.

Render's documented `fromService.envVarKey` and shared environment-group mechanisms are used; actual cross-service built-in URL resolution, first-deploy ordering and Blueprint acceptance remain UNVERIFIED until Render runs it. [Blueprint reference](https://render.com/docs/blueprint-spec)

## Storage and jobs

`Storage(settings, sessions)` retains local and S3 adapters and adds the database adapter. Files are Fernet-encrypted before writing a PostgreSQL BYTEA blob. The key derives from `SECRET_KEY`, unless an explicit valid `STORAGE_KEY` is provided. The blob table has its own expiry, so a failed metadata transaction cannot leave a permanent orphan.

The 200 MiB cap counts **ciphertext bytes**, including encryption overhead, across uploads and generated outputs. It is not a cap on total PostgreSQL disk/WAL/index/metadata usage. PostgreSQL transaction advisory locking serializes capacity checks across writers. SQLite uses `BEGIN IMMEDIATE` for the local regression. Deletion frees capacity. A full store rejects new uploads with a readable JSON 413; tool-generated output failures retain the existing failed-run response. Downloads independently reject expired blobs.

Cleanup removes expired metadata and blobs, including expired orphans. It runs at API startup and hourly while awake. It cannot execute while Render has suspended the service. `/health` checks the database and blob-table reachability without exposing names, credentials or file contents; a full capacity limit is not treated as a health failure.

The existing bounded executor runs one job at a time with four accepted active/pending jobs. One Gunicorn worker with four request threads is required; the Render command enforces this. No Redis or extra worker is used. In-process jobs can be interrupted by sleep/restart; D-10 recovery remains OPEN.

## Access, startup and limits

`apps/web/proxy.ts` gates pages/assets/API rewrites using Basic Auth (`staging` + password), removes the browser Authorization and any forged proxy-secret header, then inserts the server-only shared secret. Flask rejects requests without that secret, except `/health`. The gate does not resolve D-08; Website Audit remains off while D-02 is OPEN.

`apps/api/start_render.py` validates before migrations/Gunicorn; `scripts/render-web.mjs` validates before build/start. Missing settings print one sentence with the variable and Render service Environment page, without a traceback. Migration failure gives a plain DATABASE_URL/database-availability message. Local `npm run dev` behavior is unchanged.

The hosted API always enforces usage limits. Guest mode bypasses sign-in, not quotas. Current anonymous allowances: 10 uploads/day, two utility runs/day, two AI runs per tool/day. Reviewers may share an IP quota. AI is off and incurs no provider calls by default.

## Optional AI

In `toolkit-api > Environment`, set `AI_ENABLED=1`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_INPUT_USD_PER_MILLION`, and `AI_OUTPUT_USD_PER_MILLION` using your provider's values; both prices must be positive. Set a provider-side spend cap. In `toolkit-web > Environment`, set `NEXT_PUBLIC_AI_ENABLED=true` and rebuild. These are optional additional values, not part of initial setup. App quotas are not a global provider spending cap.

## Protected cleanup fallback

A trusted administrator can POST to the public API's `/internal/cleanup` with **both** `X-Toolkit-Proxy-Secret` and `X-Toolkit-Cleanup-Token`. Missing/wrong secrets return 401; a missing cleanup token disables this endpoint. It is not exposed through Next's `/api/*` rewrite. Read generated values privately in Render only if this fallback is needed; never paste them into source or chat.

```powershell
$headers = @{
  'X-Toolkit-Proxy-Secret' = $env:TOOLKIT_PROXY_SECRET
  'X-Toolkit-Cleanup-Token' = $env:CLEANUP_TRIGGER_TOKEN
}
Invoke-RestMethod -Method Post -Uri "$env:API_INTERNAL_URL/internal/cleanup" -Headers $headers
```

Success returns `{"deleted": N}` (expired metadata rows; orphan blobs are also removed). A sleeping service may need time to wake.

## Optional object storage

S3-compatible storage remains available with `STORAGE_BACKEND=s3`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION` and SDK credentials `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (optional `AWS_SESSION_TOKEN`). AWS S3 may omit the endpoint. R2 uses its account S3 endpoint and `S3_REGION=auto`; B2 uses its region/endpoint. Do not switch a populated store expecting existing files to migrate automatically.

Render can keep `NEXT_PUBLIC_DIRECT_UPLOADS=false` with S3 too. If opting into browser-direct signed uploads, set it to true and allow the exact web HTTPS origin in the bucket's CORS for PUT/GET/HEAD with Content-Type (and S3 encryption headers if the provider requires them). This optional path and real provider behavior remain unverified here. They are not required for database staging.

## Verification limits

See [fresh command output](RENDER_ONLY_VERIFICATION_2026-11-27.md). Local PostgreSQL and Docker were unavailable. SQLite storage/migration tests and PostgreSQL offline SQL generation are not live PostgreSQL verification. Render account eligibility/no-card onboarding, Blueprint validation/provisioning, deployed 10 MiB boundaries, Free memory/CPU/cold starts, HTTPS cookies, generated secrets/URL wiring, hosted cleanup and Docker DOCX smoke remain **UNVERIFIED**. Nothing was deployed or pushed.
