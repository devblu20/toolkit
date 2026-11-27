# Private staging deployment

Prepared 27 November 2026. Not deployed. Docker/Compose and hosted service verification remain UNVERIFIED on this workstation.

For the current Render-only free guest-testing setup, use [FREE_STAGING.md](FREE_STAGING.md). That setup stores encrypted files in PostgreSQL, runs jobs/cleanup in-process, and needs no external object storage, Redis or SMTP. This older Compose recipe remains available for a separate worker deployment. All hosted configurations require `TOOLKIT_PROXY_SECRET` on both web and API; the Render-only Blueprint shares it automatically.

## Services

| Service | Required configuration / purpose |
|---|---|
| Web | Next production server; `APP_ENV=staging`, `API_INTERNAL_URL`, `NEXT_PUBLIC_SITE_URL`, `STAGING_GATE_PASSWORD`. Basic Auth username is `staging`. Only this service receives external traffic, through HTTPS. |
| API | Flask under Gunicorn; `DATABASE_URL`, `SECRET_KEY`, `PUBLIC_WEB_URL`, `STORAGE_BACKEND=s3`, `S3_BUCKET`, `SMTP_HOST`, `SMTP_FROM`. Uses the flags below. No public port. |
| Worker | Same API environment, `QUEUE_ENABLED=1`, `REDIS_URL`; processes RQ jobs. |
| Cleanup | Same API environment; runs expiry deletion on startup and hourly. |
| PostgreSQL | External managed/private service, reached through `DATABASE_URL`; configure backups and test a restore. |
| Redis | External managed/private service, reached through `REDIS_URL`; configure authentication and network isolation. |
| S3-compatible storage | External private bucket; `S3_BUCKET`, `S3_REGION`, optional `S3_ENDPOINT`; use an IAM workload role or `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` and optional session token. Bucket must support AES256 SSE. Configure browser CORS for signed uploads and allowed headers, plus lifecycle cleanup. |
| SMTP | External mail service; host/from required, port defaults 587; username/password if provider requires them. Email-link sign-in needs a successful delivery test. |
| HTTPS proxy | Host/platform TLS termination forwards only to web. The Compose web port binds loopback. Do not expose API, Redis, or PostgreSQL directly. |

The staging Compose file defines web/API/worker/cleanup and uses externally provisioned Postgres, Redis, S3 and SMTP. It does not provision those accounts/services.

## Environment and safety

Copy `infra/.env.staging.example` to a secret-managed environment or ignored `infra/.env.staging`. The file lists every setting needed by the supplied Compose deployment. The application-level inventories are `apps/web/.env.example` and `apps/api/.env.example`.

Required user-supplied values: `NEXT_PUBLIC_SITE_URL`, `STAGING_GATE_PASSWORD`, `SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `S3_BUCKET`, `SMTP_HOST`, `SMTP_FROM`. Supply `S3_ENDPOINT`/`S3_REGION` and AWS credentials according to your storage provider; supply SMTP credentials when required. The access gate uses a server-only credential, mounted as a BuildKit secret during the web build and supplied at runtime. Do not put it in a `NEXT_PUBLIC_*` variable.

The staging Compose file fixes `APP_ENV=staging`, `TOOLKIT_GUEST_TESTING=0`, `ALLOW_HOSTED_GUEST_TESTING=0`, `NEXT_PUBLIC_GUEST_TESTING=false`, `ENFORCE_USAGE_LIMITS=1`, `NEXT_PUBLIC_ENFORCE_USAGE_LIMITS=1`, `WEBSITE_AUDIT_ENABLED=0`, `NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED=false`, `STAGING_GATE_ENABLED=1`, `QUEUE_ENABLED=1`, and `STORAGE_BACKEND=s3`.

Enforcement is in `apps/api/app/config.py` and `apps/web/lib/staging-config.ts` (called by `next.config.ts`). Hosted guest mode fails startup unless `ALLOW_HOSTED_GUEST_TESTING=1` is explicitly set. Hosted API quotas remain on even if `ENFORCE_USAGE_LIMITS=0` is supplied. `apps/web/proxy.ts` applies the gate to pages, assets, redirects and API rewrites. Direct API access must remain private to avoid bypassing that web gate.

Website Audit defaults off in hosted environments and its run endpoint and queued execution are blocked when off. D-02 IP pinning is still OPEN; do not enable the tool in staging yet. Local development retains the existing default of Website Audit on.

AI is off by default in the staging file. To enable it, set `AI_ENABLED=1`, `NEXT_PUBLIC_AI_ENABLED=true`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, and positive `AI_INPUT_USD_PER_MILLION` / `AI_OUTPUT_USD_PER_MILLION`. Rebuild the web image after changing public flags or site URL. Existing per-account credits/run limits are enforced; these are not a global provider spending cap. Set a hard project budget/rate limit with the AI provider before enabling calls. D-09 output limits and D-10 crash/credit recovery remain open.

## Build and verify

Use the standalone staging file, not an override of the local file:

```sh
docker compose --env-file infra/.env.staging -f infra/docker-compose.staging.yml config --quiet
docker compose --env-file infra/.env.staging -f infra/docker-compose.staging.yml build
docker compose --env-file infra/.env.staging -f infra/docker-compose.staging.yml up -d
```

`config --quiet` validates without printing resolved secrets. The existing `infra/docker-compose.yml` is for local development: it uses guest mode, local storage, exposed development ports, and development servers. Its build context was adjusted to package the manifests required by the API; local runtime settings remain unchanged.

The API image copies migrations, worker, cleanup and the web tool manifests so it can run without host source mounts. LibreOffice Writer is hosted-only and its build runs `docker_smoke_word.py`, which creates a DOCX, converts it, and checks the resulting PDF text. Gunicorn 27.0.1 is the one added hosted dependency, used as the WSGI server rather than the Flask development server. Version source: [Gunicorn on PyPI](https://pypi.org/project/gunicorn/27.0.1/). Neither package was installed on the local workstation in this task.

## Health and outstanding verification

`GET /health` on the internal API preserves the status-only JSON shape. HTTP 200 with `{"status":"ok"}` means `SELECT 1` succeeded and storage was reachable. Local storage performs an encrypted write/read/delete; S3 uses `HeadBucket`. HTTP 503 with `{"status":"error"}` means a dependency failed; server logs name only database or storage. It does not prove S3 write permissions, signed browser uploads, queue health, SMTP delivery, or AI availability. Verify those separately after deployment.

Docker is unavailable here. Compose validation, image builds (including the DOCX smoke test), hosted PostgreSQL migrations, real S3 uploads/deletion, SMTP/OAuth, HTTPS, backups/restore and worker crash handling remain UNVERIFIED. The browser oversized-upload interaction passed on 27 November: a 10 MiB + 1 byte fixture displayed “Files must be 10 MB or smaller for this plan.” No deployment has occurred, and Batch 3 has not started.
