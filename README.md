
# Toolkit platform

Toolkit is an all-in-one business tools platform. The repository contains a Next.js front end and a Python API. All 12 listed tools have working local processing flows, including PDFs, invoices, document and spreadsheet analysis, writing, images, meeting notes, QR links, reports, and website audits. Billing and ads are still outside this phase.

## Quick start

Requires Node.js 20.9+, Python 3.12+, and Docker with Compose for the full local stack. From the repository root:

```sh
docker compose -f infra/docker-compose.yml up --build
```

Open `http://localhost:3000`. The Compose stack starts Next.js, Flask, a worker, hourly cleanup, PostgreSQL, and Redis. Copy `infra/.env.example` to `infra/.env` and set a local secret before using shared development environments. Docker Compose could not be run in the authoring environment, so its first start still needs verification.

For local testing without Docker, set up the Python virtual environment once. On Windows, from the repository root:

```powershell
python -m venv apps/api/.venv
./apps/api/.venv/Scripts/python.exe -m pip install -e "./apps/api[dev]"
npm install
npm run dev
```

On macOS or Linux, use `./apps/api/.venv/bin/python` for the install command. Open `http://localhost:3000`. The root dev command applies migrations and starts both services, using a persistent local database and encrypted file storage. Guest testing is on by default. To test account flows, set `TOOLKIT_GUEST_TESTING=0` before startup. Run `npm run dev:web` for the web-only preview. The launcher enables live AI tools when `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` are set in its environment.

Local testing pauses daily run quotas, daily upload counts, and Toolkit AI credit charges by default. To test quota enforcement, set `ENFORCE_USAGE_LIMITS=1` in the Compose environment, or set it for Flask and set `NEXT_PUBLIC_ENFORCE_USAGE_LIMITS=1` for Next.js when running separately. Restart the services after changing the flags. Production always enforces API quotas. Set the public web flag for the production build so the interface shows those allowances.

## API development without Docker

From `apps/api`, create a Python virtual environment, install `pip install -e ".[dev]"`, run `alembic upgrade head`, then `flask --app app run --port 5000`. By default, the API uses a local SQLite database, encrypted local file storage, and inline jobs. Set `NEXT_PUBLIC_API_ENABLED=true` and `API_INTERNAL_URL=http://localhost:5000` for the Next.js process to connect the UI. The `NEXT_PUBLIC_*` values are compiled into the client and require a web restart after changes.

In development without SMTP, the sign-in form returns a one-time local link. Production requires SMTP, PostgreSQL, private S3 storage, and a strong `SECRET_KEY`. Google sign-in needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` on the web process.

## Private staging

For hosted staging, put the Next.js site behind the host's private access controls and set `PUBLIC_WEB_URL` to its HTTPS origin. Build Next.js with `NEXT_PUBLIC_API_ENABLED=true` and point `API_INTERNAL_URL` at Flask on the host's private network. Run Flask with `APP_ENV=staging`, isolated PostgreSQL, a private S3 bucket, and SMTP. Apply `alembic upgrade head`, set `QUEUE_ENABLED=1` with a shared Redis URL, run `worker.py`, and schedule `cleanup.py`. Keep the API, Redis, and database on the private network. Configure AI credentials and costs in the host's secret settings and set `NEXT_PUBLIC_AI_ENABLED=true` for the web build when ready to verify live models.

Staging uses secure cookies and pauses quotas by default. To check quota enforcement, enable `ENFORCE_USAGE_LIMITS=1` on the API and rebuild Next.js with `NEXT_PUBLIC_ENFORCE_USAGE_LIMITS=1`.

For a private review on this computer, use the no-Docker setup above. Set Flask's `PUBLIC_WEB_URL=http://127.0.0.1:3011`, use an isolated SQLite database and storage directory, and bind Flask to `127.0.0.1:5011`. From the repository root, start Next.js with `TOOLKIT_STAGING=1`, `NEXT_PUBLIC_API_ENABLED=true`, and `API_INTERNAL_URL=http://127.0.0.1:5011` using `npm run dev -w apps/web -- --hostname 127.0.0.1 --port 3011`. Open `http://127.0.0.1:3011` on the same computer.

## Current capabilities

- Manifest driven directory and server-rendered pages from `apps/web/sample-data/manifests/*.json`.
- Real PDF merge, split, reorder, compression, PDF to Word, Word to PDF, and PDF to image archives through the API. Word to PDF needs LibreOffice, and PDF image export needs Poppler. Both are included in the API image. PDF compression offers lossless optimization and two image quality settings, and keeps the original when the result would be larger. PDF to Word rebuilds editable text and tables and keeps supported images and formatting. Complex layouts can reflow, and scanned PDFs need a text layer first.
- PDF page thumbnails, page selection, upload, run progress, and private result download in connected mode.
- Invoice and quote PDF export with separate database counters. A number is assigned when a valid request is accepted. A failed render can leave a gap so an assigned number is never reused.
- Email link accounts, optional Google OAuth, Free and Pro limits, monthly AI credit ledger, private run history, and favourites API.
- Encrypted local development storage, private S3 signed upload/download support, owner checks, 24-hour file expiry, and hourly cleanup in Compose.
- Optional AI gateway for email drafting, document questions, spreadsheet custom questions, and rewriting, proofreading, and translation. Configure `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, and model cost settings; then set `NEXT_PUBLIC_AI_ENABLED=true` for the web process. The local launcher reads `apps/api/.env.local` when present; keep credentials out of source control.
- Image Toolkit compresses, resizes, and converts still PNG, JPEG, and WebP images with private downloads. Resize preserves aspect ratio, and conversion to JPEG places transparent areas on white.
- Meeting Notes turns pasted transcripts into a summary, decisions, action items, and open questions using the configured AI provider. It leaves missing owners and dates unassigned rather than inventing them.
- QR code and short link stores a redirect in the database and gives a private PNG download. Local short links work while this computer's Toolkit server is reachable; hosted links use the configured public site URL.
- Report Writer turns source notes into a business brief, project update, or analysis report. It removes calendar years absent from the source notes and labels generated next steps as suggestions.
- Website Audit checks a public HTML page's title, description, H1, image alt attributes, initial server response, and up to five internal links. Its AI recommendations use those measured facts. It is not a full crawl or Core Web Vitals test.

## Validation

```sh
npm run typecheck
npm run build
cd apps/api
python -m pytest -q
```

The Python suite covers file ownership, PDF processing, anonymous limits, one-time sign-in, and AI credit refunds on failure. The repository includes Alembic migrations in `apps/api/migrations/versions`.

## Repository map

- `apps/web/`: Next.js interface and tool manifests.
- `apps/api/`: Flask API, processing, jobs, storage, migrations, tests.
- `packages/shared/`: manifest schema.
- `infra/`: development Compose stack and environment example.
- `docs/design/`: approved design direction and visual board.

To add a tool page, add a manifest that follows `packages/shared/manifest.schema.json`. Set `listed: false` for a PDF sub-job shown only in the PDF switcher. A processing handler and UI are required before changing a tool from Planned to interactive.

# toolkit
