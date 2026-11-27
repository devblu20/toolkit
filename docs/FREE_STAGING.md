# Private staging on Render — beginner guide

Prepared 27 November 2026. Nothing has been deployed. Batch 3 has not started.

**Before starting:** this version of Toolkit must be pushed to a repository your Render account can access. Use the branch containing these changes; the local branch is `codex/phase2`. This guide does not push or deploy it for you. Start with a fresh Blueprint, not the earlier API-only recipe.

The Blueprint creates **toolkit-web, toolkit-api and toolkit-db, all Free**. The only application value you supply is **STAGING_GATE_PASSWORD** (at least 16 characters). Render generates the three internal secrets and connects the URLs/database automatically. The dashboard also asks for a Blueprint name and branch; these are labels/selections, not secrets.

1. Choose **New > Blueprint** in the [Render Dashboard](https://dashboard.render.com).
   **What you should see:** a repository selection screen.
2. Click **Connect** beside your Toolkit repository.
   **What you should see:** the Blueprint setup form, with **Blueprint Path** set to `render.yaml`.
3. Enter `toolkit-staging` in **Blueprint Name**.
   **What you should see:** that name on the setup form.
4. Select the branch containing these changes in **Branch**.
   **What you should see:** two web services and one PostgreSQL database, each on **Free**, plus the generated environment groups.
5. Fill **STAGING_GATE_PASSWORD** with your private reviewer password.
   **What you should see:** no other required application values to enter; AI is off.
6. Click **Deploy Blueprint**.
   **What you should see:** builds starting, then both services marked **Live** and the database **Available**; wait for completion.
7. Open the `toolkit-web` **onrender.com** link shown for the web service.
   **What you should see:** your browser's username/password sign-in prompt.
8. Sign in with username **staging** and your staging password.
   **What you should see:** Toolkit with guest testing, usage limits enabled, and Website Audit unavailable. PDF/file tools work without a Toolkit account; AI features need optional provider configuration.

## Three likely problems

- **Site is waking up or initially times out:** free services sleep after inactivity. Wait about a minute and reload; open the API's `/health` URL to wake it too. It should return `{"status":"ok"}`. Do not change the plan.
- **A build/start fails:** open the failing service's **Logs**. A missing setting produces one sentence naming the variable and **Environment** page. A password needs at least 16 characters. Follow that message and use **Manual Deploy > Deploy latest commit**. If Render asks for a card or shows a paid plan, stop; do not enter billing details for this recipe.
- **An upload or tool hits a limit:** the free upload limit is 10 MiB; tool quotas remain on. Shared encrypted file storage is capped at 200 MiB. Delete expired files via cleanup, or wait for expiry and the next startup/hourly cleanup; retry when daily usage resets for quota errors.

Free PostgreSQL expires after **30 days**; the two web services share the workspace's free-hour allowance. Download results you need before expiry. Uploaded and generated files expire after 24 hours; physical deletion occurs on startup/hourly cleanup while the API is awake. This is a short private review setup, not permanent storage. [Render free limits](https://render.com/docs/free)

Render advertises free hosting without a card, but your account's eligibility and the actual Blueprint deployment are **UNVERIFIED**. [Render hosting](https://render.com/hosting/docker) · [Dashboard setup instructions](https://render.com/docs/infrastructure-as-code)

See [technical configuration and optional AI](RENDER_ONLY_TECHNICAL.md) and [actual local test output](RENDER_ONLY_VERIFICATION_2026-11-27.md). No Vercel, object-storage account, SMTP, Redis or separate worker is needed.
