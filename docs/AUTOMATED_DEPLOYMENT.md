# Automatic deployment setup

Hostinger's connected Node.js deployment is the only publisher for the frontend
at `https://linawletra.com/`. It builds `main` from `letra4107-web/linaw-web` and
synchronizes the generated output to `public_html`.

GitHub Actions runs lint, tests, and the production build on pushes and pull
requests. It does not upload files. Hostinger and GitHub CI run independently;
a green CI result alone does not confirm that Hostinger published the release.
Require successful CI checks before merging changes to `main`.

## Hostinger settings

Keep these settings in the connected Hostinger deployment:

| Setting | Value |
| --- | --- |
| Repository | `letra4107-web/linaw-web` |
| Branch | `main` |
| Project root | Repository root |
| Node.js | 22 |
| Build command | `npm run build` |
| Output directory | `dist` |

Configure the production build environment in Hostinger. Never commit secret
values or paste them into logs, tickets, screenshots, or chat.

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Production Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable/anon key, never a service-role key |
| `VITE_API_URL` | `https://linawletra-production-409e.up.railway.app/api` |
| `VITE_APP_VERSION` | `0.1.0` |
| `VITE_API_COMPATIBILITY_VERSION` | `3` |

Vite embeds `VITE_*` values in browser code. Keep backend credentials and
Supabase service-role keys exclusively in Railway's server environment.

## Source assets and published files

Commit imported application assets under `src/assets/`; Vite copies them into
the build with content hashes. Keep files that need stable public names under
`public/`, including `.htaccess`. They are copied into `dist/` during the build.

Treat `public_html` as generated output. Do not upload independent files there
through FTP: Hostinger can remove them during synchronization. Store persistent
uploads in the application's configured storage service outside the deployment
output. Do not run a second publisher against the same directory.

Different build environments can generate different JavaScript filenames from
the same source. Verify the assets referenced by the published `index.html`,
rather than expecting the filenames from a separate local or GitHub build.

## Railway setup

In Railway, confirm the service is linked to `letra4107-web/linaw-web`, branch `main`, and automatic deployments are enabled. Keep Railway backend secrets in Railway Variables only. Railway does not need Hostinger or frontend secrets.

## Release verification

1. Commit the source changes and push `main`.
2. Confirm the GitHub **CI / verify** job succeeds.
3. In Hostinger, confirm the connected deployment for that commit completes.
4. Load `https://linawletra.com/` and a deep route in a fresh browser session.
5. Confirm entry and lazy-loaded JavaScript/CSS return their actual contents
   with the correct MIME types, rather than an HTML fallback with HTTP 200.
6. Check the updated student headers, sidebar, mobile layout and feedback audio.

The retired GitHub FTP publishing job and its script have been removed. Its
`HOSTINGER_FTP_*` GitHub secrets are no longer used by this workflow.

## Rollback

Revert the relevant source commit and push `main`, then confirm CI and the
Hostinger deployment both succeed. In Railway, redeploy the prior successful
deployment only if a backend change itself needs rollback. Database migrations
require their separate reviewed rollback plan.
