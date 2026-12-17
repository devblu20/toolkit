# Deploy Toolkit to Vercel, Render, and Neon

Use this guide after approving the code changes, hosting costs, and storage provider. The production configuration uses the existing Toolkit applications. Local development still uses `infra/docker-compose.yml`, and the original `render.yaml` still describes private Render staging.

## 1. Confirm plans and any existing data

| Service | Plan in this configuration | Cost and limits |
| --- | --- | --- |
| Render web and worker | Two 0.5 CPU, 512 MB services | $7/month each at the published rate. Test representative PDF and LibreOffice jobs for memory usage before opening to users. The Free web plan sleeps and blocks common SMTP ports. |
| Render Key Value | 256 MB, private, journal and snapshot persistence, `noeviction` | $10/month at the published rate. The Free queue is memory-only, so a restart can discard jobs. At capacity the configured policy rejects writes. |
| Vercel | Hobby for eligible personal use, Pro for commercial use | Hobby is free and has usage caps. Pro starts at $20/month before additional usage and taxes. |
| Neon PostgreSQL | Free where the workload fits | Check the project dashboard for compute, storage, egress, and restore limits. Cold connections can take longer after the compute suspends. |
| Cloudflare R2 | Standard storage, private bucket | Published monthly allowance includes 10 GB-month, 1 million Class A requests, and 10 million Class B requests. Usage beyond the allowance can be billed. |
| GitHub Actions | Standard Ubuntu runner | Standard hosted runners are free for public repositories. The workflow runs 24 times daily, subject to GitHub scheduling delays. |

The proposed Render baseline is approximately **$24/month**, or **$44/month with Vercel Pro**, before taxes, overages, SMTP, and AI usage. Confirm current prices in [Render pricing](https://render.com/pricing), [Render Key Value](https://render.com/docs/key-value), [Vercel pricing](https://vercel.com/pricing), [Neon pricing](https://neon.com/pricing), and [R2 pricing](https://developers.cloudflare.com/r2/pricing/).

If there is an existing live installation, identify its PostgreSQL database, storage mode, and queue before cutover. Back up the database and test restoring it to an isolated target. Drain the old queue before moving traffic. Carry over the Alembic revision table and check it against the new target. If old file metadata points to local files or encrypted PostgreSQL blobs, copying the database alone leaves those files unavailable in R2. A separate migration must copy readable, unexpired file bytes to the same object keys and verify downloads. If the old installation already uses S3, verify object keys and ownership before changing buckets. Keep the old deployment and data available until the new one is verified. Leave cleanup disabled during cutover.

## 2. Create and check Neon PostgreSQL

1. Open the Neon dashboard and create a project near the intended Render region. The Blueprint sets Oregon. Open **Connect** and select the intended branch, database, and role.
2. Copy the **pooled** connection string into Render's `DATABASE_URL` on both services. Copy the **direct** connection string into the API's `MIGRATION_DATABASE_URL`. Keep the TLS parameters Neon supplies. Both must point to the same branch and database. Use a role with schema privileges for migrations.
3. Start with a fresh database or a verified restore. If an existing database has application tables and no Alembic revision, stop and compare its schema before running migrations. Do not use `stamp`, a downgrade, or a database reset to bypass a migration error.
4. On a machine with Python 3.12 and dependencies, set the URLs in the process environment via your secret manager. Run these commands from the repository root against a disposable Neon branch first.

```sh
cd apps/api
python -m pip install .
python -m alembic heads
python -m alembic current
python -m alembic upgrade head
python -m alembic current
```

The expected head is `f27112026db1`. An empty database initially reports no current revision. Repeating the upgrade after reaching the head should apply no revisions. The Render API start script runs the same upgrade before Gunicorn starts. The worker does not run migrations. See [Neon connection pooling](https://neon.com/docs/connect/connection-pooling).

## 3. Create persistent file storage

1. In Cloudflare, open **R2 Object Storage** and create a new **Standard** bucket for Toolkit. Keep public access disabled.
2. Create bucket-scoped **Object Read & Write** credentials for Render and a separate credential for GitHub Actions. Keep the generated access key ID and secret access key in the corresponding dashboards.
3. Copy the bucket's S3 API endpoint and bucket name. Use `auto` for the region. The application signs short-lived browser uploads and downloads with the existing S3 adapter. File metadata and expiration timestamps remain in Neon.
4. Under the bucket's **Settings → CORS Policy**, start from `infra/r2-cors.example.json`. Replace its example origin with the exact production Vercel HTTPS origin. Use the origin with no trailing slash. Preview environments with state-changing features need their own matching API origin and bucket CORS entry.
5. Use **GitHub Actions** for the application's hourly expiry cleanup. Keep the production API's in-process cleanup disabled, and leave the API cleanup-trigger token unset.

See [R2 authentication](https://developers.cloudflare.com/r2/api/tokens/) and [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/).

## 4. Set up Render

1. Decide which stable Vercel production domain will be used. Obtain the domain from an approved Vercel project or use a custom domain you control.
2. In Render, choose **New → Blueprint**, select the approved repository and branch, and set **Blueprint File Path** to `infra/render-production.yaml`. Confirm the list includes one Docker web service, one Docker background worker, and one private Key Value service. Validate the Blueprint in Render before applying it.
3. Enter the same shared values on the API and worker when prompted. `REDIS_URL` is wired by the Blueprint. For an existing service, add missing inputs in **Environment** and check that both services are in the same region and private network. The queue name is `toolkit`.
4. With Docker root/context at the repository root, Render builds `apps/api/Dockerfile`. It installs the Python package, Gunicorn, LibreOffice and other document tools, and runs the existing Word-conversion smoke check. The web command is `python start_render.py`, and the worker command is `python worker.py`. Set the web health-check path to `/health`. Apply Neon migrations successfully before sending any traffic to the worker. Copy the actual API HTTPS origin from Render when it becomes healthy.
5. In the service logs, check for the migration success message, Gunicorn startup, and RQ listening on `toolkit`. In the Key Value settings, verify private access, journal/snapshot persistence, and `noeviction`.

See [Render Blueprint file paths](https://render.com/changelog/blueprints-now-support-custom-filenames-and-paths) and [Render SMTP port rules](https://render.com/articles/can-i-send-email-over-smtp-from-render).

### Render environment

| Variable | Where | Secret | Purpose and source |
| --- | --- | --- | --- |
| `APP_ENV` | API and worker | No | `production`, set by Blueprint. |
| `DATABASE_URL` | API and worker | Yes | Neon pooled connection string. |
| `MIGRATION_DATABASE_URL` | API | Yes | Neon direct connection string for Alembic. |
| `SECRET_KEY` | API and worker | Yes | Shared Flask signing key. Blueprint generates it. Keep stable across releases. |
| `TOOLKIT_PROXY_SECRET` | API and worker | Yes | Blueprint-generated shared proxy credential. Copy exactly to Vercel. |
| `PUBLIC_WEB_URL` | API and worker | No | Canonical Vercel HTTPS origin. Used for browser origin checks, account links, and short links. |
| `STORAGE_BACKEND` | API and worker | No | `s3`, set by Blueprint. |
| `S3_BUCKET`, `S3_ENDPOINT` | API and worker | No | Bucket name and S3 endpoint copied from R2. |
| `S3_REGION` | API and worker | No | `auto`, set by Blueprint. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | API and worker | Yes | Bucket-scoped R2 credentials, read by boto3. |
| `REDIS_URL` | API and worker | Yes | Private Render Key Value URL, wired by Blueprint. |
| `QUEUE_ENABLED`, `IN_PROCESS_JOBS`, `IN_PROCESS_CLEANUP` | API and worker | No | Blueprint sets `1`, `0`, `0`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | API and worker | No | Email sign-in transport from your verified SMTP provider. The code uses STARTTLS. Blueprint uses port `587`. |
| `SMTP_USER`, `SMTP_PASSWORD` | API and worker | Yes | SMTP credentials from the provider, if it requires authentication. |
| `AI_ENABLED` | API and worker | No | `1` when using the existing AI tools. Configure the provider values below on both services before opening the service. Use `0` only for an intentional preview without live AI. |
| `AI_BASE_URL`, `AI_MODEL` | API and worker if AI enabled | No | Copy the endpoint and model ID from your existing compatible AI provider. |
| `AI_API_KEY` | API and worker if AI enabled | Yes | Provider's API credential. |
| `AI_INPUT_USD_PER_MILLION`, `AI_OUTPUT_USD_PER_MILLION` | API and worker if AI enabled | No | Positive per-million-token rates for the configured model. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | API if Google sign-in enabled | ID no, secret yes | Google OAuth web app settings. Register the Vercel origin plus `/api/auth/google/callback` as the redirect URI. |
| `WEBSITE_AUDIT_ENABLED` | API and worker | No | Set `1` on both to enable the existing audit in production. Hosted default is off. |
| `PORT` | API | No | Render assigns the listening port automatically. |

Hosted quotas are always enforced by the API. Guest-test flags are for private review and the production recipe leaves them unset. `STORAGE_DIR`, `STORAGE_KEY`, and `DATABASE_STORAGE_MAX_MB` belong to the existing local or database storage modes. Keep `CLEANUP_TRIGGER_TOKEN` unset for this deployment.

## 5. Deploy the Next.js frontend on Vercel

1. In Vercel, select **Add New → Project**, import the approved repository, and choose **Next.js**.
2. Set **Root Directory** to `apps/web`. The repository root holds the npm workspace and `package-lock.json`. Turn on **Include source files outside of the Root Directory**. Select **Node.js 26.x** and use the workspace-aware default install, `npm install`. The existing `apps/web/vercel.json` sets the Build Command to `npm run build`, which runs `next build --webpack`. Leave Output Directory on its Next.js default. Locally the equivalent reproducible commands from the repository root are `npm ci --include=dev` and `npm run build`.
3. Add these under **Settings → Environment Variables** for **Production**, then deploy. When changing a `NEXT_PUBLIC_*` value, redeploy so Next.js compiles it into the frontend.

| Variable | Secret | Value source |
| --- | --- | --- |
| `APP_ENV` | No | `production` |
| `API_INTERNAL_URL` | No | Render API HTTPS origin with no path or trailing slash. |
| `NEXT_PUBLIC_SITE_URL` | No | Canonical Vercel HTTPS origin. Match Render's `PUBLIC_WEB_URL`. |
| `TOOLKIT_PROXY_SECRET` | Yes | Same value as the Render API, configured as a server-only variable. |
| `NEXT_PUBLIC_API_ENABLED`, `NEXT_PUBLIC_DIRECT_UPLOADS` | No | `true`, required for the connected production tools and direct R2 uploads. |
| `NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE` | No | `true` once the Render image builds with LibreOffice. |
| `NEXT_PUBLIC_AI_ENABLED` | No | `true` when the Render AI provider is configured. |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | No | `true` when the backend OAuth credentials and redirect are ready. |
| `NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED` | No | `true` with Render `WEBSITE_AUDIT_ENABLED=1`; otherwise explicitly set `false` or leave the hosted default. |
| `STAGING_GATE_ENABLED`, `STAGING_GATE_PASSWORD` | Flag no, password yes | Only for a deliberate private review. Set the flag to `1` and generate a password of at least 16 characters. |

Browser API requests stay same-origin through Next.js rewrites. Flask accepts writes from the configured frontend origin and checks the server-only proxy credential. Large upload bytes go directly to the private bucket with a signed URL and the bucket's CORS rules. Leave direct access to the Flask API restricted to its proxy credential, with a public status-only `/health` for Render.

See [Vercel monorepos](https://vercel.com/docs/monorepos) and [Vercel external rewrites](https://vercel.com/docs/routing/rewrites).

## 6. Turn on the GitHub Actions cleanup

1. After the change is on the repository's default branch, open **Settings → Secrets and variables → Actions**. Under **Secrets**, add `DATABASE_URL` (Neon pooled URL with permission to select and delete expired files), `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY` (the bucket-scoped cleanup credential).
2. Under **Variables**, add `S3_BUCKET` and `S3_ENDPOINT` from R2. `S3_REGION=auto` and `STORAGE_BACKEND=s3` are defined in the workflow. Set `TOOLKIT_CLEANUP_ENABLED=true` once you are ready to test with an isolated database and bucket. No Flask signing, SMTP, AI, or proxy secrets are required.
3. With disposable resources, create one expired stored-file record and object and one unexpired pair. Open **Actions → Cleanup expired Toolkit files → Run workflow** on the default branch. The command is `python cleanup.py --hosted` from `apps/api`. Confirm the expired pair disappeared and the unexpired pair still downloads. Run it again and check that it reports zero deletions.
4. Disable the variable, replace the temporary database and bucket settings with the verified production targets, and enable it again. The schedule is `0 * * * *`, every hour in UTC, which is at 30 minutes past the hour in India. Check the Actions run history for scheduled runs. GitHub may delay executions at the top of the hour.

GitHub prevents concurrent workflow runs, and PostgreSQL also serializes cleanup transactions for the same database. The S3 delete operation can be retried after a partial run. The existing cleanup removes expired file records and tracked objects, including unfinished uploads once expired. It skips unexpired rows and leaves user accounts and job history intact. An object with no database record is outside this scan. See [GitHub scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## 7. Verify the release end to end

1. Open the actual Render origin plus `/health`. Expect HTTP 200 and `{"status":"ok"}`. Check that direct requests to `/api/tools` without the proxy credential return 401.
2. Open the Vercel site. In the browser's Network panel, confirm `/api/tools` succeeds through Vercel. Sign in by email, test Google if configured, and check that both return to the Vercel domain. Verify a request with a different browser origin is rejected and that R2's `PUT` succeeds only from an allowed origin.
3. Upload a valid PDF below and then above 4.5 MB, within the account's allowed size. Look for `/api/files/sign`, a bucket `PUT`, and `/api/files/<id>/complete`. Run PDF conversion and Word-to-PDF, and check that RQ processes the job and the polling UI finishes. Try an upload exceeding the plan limit and check that it displays a useful error.
4. Download a generated file, restart the API, and download it again before expiry using the same browser session. An unrelated browser session must be denied. Test a short link, a spreadsheet, and any enabled AI and website-audit tools. Use representative large documents to check memory, processing duration, and timeouts.
5. With isolated data, queue multiple jobs and restart the worker. Verify waiting jobs complete and check how interrupted jobs appear in the RQ failed registry and Toolkit UI before using production traffic. RQ persistence protects queue data across restarts. It does not guarantee exactly-once application execution, and the existing PostgreSQL-to-Redis handoff is not a transactional outbox.
6. Verify the GitHub Actions cleanup manually and then observe a scheduled run. Keep the production variable disabled until the storage and expiry checks pass.

For the unchanged local stack, from the repository root run `docker compose -f infra/docker-compose.yml up --build`. Use a disposable database for tests that create or expire data.

## Preparation checks

- Passed with the checkout's installed dependencies and Node.js 26.14.0. TypeScript, the production Next.js build (27 pages), and 15 focused automated tests covering configuration, signed uploads, startup, cleanup scheduling, and converter readiness.
- Passed with a local mock HTTPS upstream. The production Next.js build served the home page and forwarded an API POST, replacing an incoming proxy header with the server credential. The credential stayed out of the response headers. The Vercel routing platform and real Flask origin checks still need the hosted smoke test.
- The unchanged local Compose file resolved. The two new YAML files parsed, and the configured hourly schedule, manual trigger, concurrency setting, and three Render services were checked locally. Render and GitHub still need to validate and run their respective configurations.
- A clean npm install was blocked by Windows workspace symlink permissions. Python was unavailable, the existing checkout's virtual environment points to a different computer, and the Docker engine was not running. The database-origin test could not start its Python migration. Flask startup, PostgreSQL and Alembic, RQ, R2 persistence and expiry, and the live workflow remain unverified.
