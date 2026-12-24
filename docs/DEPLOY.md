# Deployment checklist

These are operator instructions. No account setup, deployment, real Hevy interaction or real lift has been tested here. Start with the sample board. Keep the connected deployment private to permitted testers until approval. There is no in-app tester allowlist or Crew sharing.

## Before connecting anyone

1. Replace the bracketed operator and privacy contact in `src/app/privacy/page.tsx` with a monitored contact. Confirm the final name in `src/config/app.ts`. Review the [Developer Terms, especially clauses 7–9](https://developers.hevy.com/terms) and [project API notes](HEVY_API.md). Confirm lawful bases, any health-data conditions, consent evidence, provider retention and the handling of weekly receipts and revocation with the owner before enabling access. The app checks age and consent before OAuth but keeps no separate consent log.
2. Plan for erasure requests and end of approval. Stop further access, verify the request privately, use the same deletion routine as **Settings → Disconnect and delete** (`src/server/live/disconnect.ts`) and verify deletion. There is no admin erasure UI or automatic approval-end hook. Address outstanding receipts, backups and provider logs separately. Never log credentials, callback queries, session cookies or workouts. Notify Hevy promptly of relevant incidents.
3. Run `npm ci`, `npm run verify` and `npm run e2e` locally as described in the [README](../README.md). Keep credentials out of this shell. Test only on invented data.

## 1. Reserve the HTTPS origin on Vercel

Import the repository as a Next.js project from its root. Use Node 22.x, npm, the lockfile and `npm run build`, with the default Next.js output. Deploy the sample build with no app variables. Choose one stable production domain. In this guide, replace `https://APP_HOST` with its HTTPS origin, without a trailing slash. Check `/` and `/privacy`. Keep preview builds isolated from production secrets and data.

## 2. Prepare a new Supabase project

1. Create a dedicated empty project near the Vercel functions. Save its database password securely. In the [Data API settings](https://supabase.com/docs/guides/database/hardening-data-api), turn off **Enable Data API**. Keep row-level security enabled and add no public policies. The server uses Postgres directly.
2. Open **Connect** and copy both [connection strings](https://supabase.com/docs/guides/database/connecting-to-postgres). Substitute the URL-encoded database password and use TLS with certificate verification. Use the exact host and username shown for each mode.
   - **Direct** at `db.PROJECT_REF.supabase.co:5432/postgres` as `postgres` goes in `DIRECT_URL`. For IPv4-only migration hosts use the session pooler on 5432 with its project-qualified username.
   - **Transaction pooler** at the supplied pooler host on port 6543, database `postgres`, user `postgres.PROJECT_REF`, goes in `DATABASE_URL`. The runtime disables prepared statements in `src/server/db/index.ts`.
3. From a trusted shell at the repository root, inject **only** `DIRECT_URL` through a secret manager. Verify the target project and run `npm run db:migrate`. Drizzle reads the exported variable and applies the committed migrations. Clear it with `unset DIRECT_URL`. Repeat for new migrations before deploying code that needs them. The Vercel build does not run migrations.
4. In the new project’s SQL editor, verify 20 app tables including `ring_receipts`, all with row-level security. Both checks below should return no rows on that project.

```sql
select tablename from pg_tables where schemaname = 'public' and not rowsecurity;
select tablename, policyname from pg_policies where schemaname = 'public';
```

## 3. Register the independent app

With the owner’s Pro account, create an OAuth app in [Hevy Developers](https://developers.hevy.com/). Enter the approved name, operator contact, homepage `https://APP_HOST/` and notice `https://APP_HOST/privacy`. Describe the private game and its data recipients. Select **only** `read-workout`, `read-exercise` and `read-profile`. Use these [OAuth and webhook settings](https://developers.hevy.com/authentication).

| Setting | Exact value |
| --- | --- |
| Redirect URI | `https://APP_HOST/api/auth/callback` |
| New workout webhook, after step 4 | `https://APP_HOST/api/hevy/webhook` |

Save the issued client ID and client secret securely. Scopes are selected at registration. Keep within the [permitted testing limit](https://developers.hevy.com/labs) of ten connected accounts, reserve room for judges and confirm eligibility before inviting anyone. Obtain approval before wider access.

## 4. Configure Production and redeploy

In Vercel **Settings → Environment Variables**, add these six server-only values for **Production**. Use sensitive storage for secrets. Never use a `NEXT_PUBLIC_` prefix.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase transaction pooler URL from step 2 |
| `HEVY_CLIENT_ID` | Registered app’s client ID |
| `HEVY_CLIENT_SECRET` | Registered app’s secret, also used to sign OAuth state and verify webhook signatures |
| `HEVY_REDIRECT_URI` | Exact redirect URI above, same origin as the board |
| `HEVY_TOKEN_KEY` | Generate once with `openssl rand -base64 32`. Save the single line securely. Changing it breaks token decryption and weekly receipt matching. |
| `CRON_SECRET` | Independent random value from `openssl rand -hex 32` |

Leave `DIRECT_URL` off Vercel. Leave `HEVY_FAKE_ORIGIN`, `LIFTLAB_TEST_URL`, `TEST_POSTGRES_PORT` and `LIFTLAB_BROWSER` unset. See [the empty template](../.env.example). [Redeploy after variable changes](https://vercel.com/docs/environment-variables/managing-environment-variables). An incomplete configuration can leave the board in sample mode.

Set the webhook URL now. Its POST route must be publicly reachable without redirects or a hosting login. Restrict access to the connected game separately. Hevy signs the raw body with the client secret. Check for HTTP 200 within five seconds on a valid event and verify the job runs. Recheck registration after delivery failures or secret changes.

## 5. Verify after deployment

- Check the production [cron job](https://vercel.com/docs/cron-jobs/manage-cron-jobs) from `vercel.json`. It schedules `GET /api/cron/daily` at `0 5 * * *` (05:00 UTC). Vercel supplies `Authorization: Bearer <CRON_SECRET>`. Check successful runs and retries. Maintenance removes expired sessions and award receipts, retries failed refreshes, processes overdue lines and drains queued workout jobs. Missing cron runs can delay cleanup.
- Check unauthenticated `GET /api/live`, `GET /api/auth/session`, `GET /api/cron/daily` and unsigned `POST /api/hevy/webhook` return 401. Check the notice, HTTPS, response headers and callback privacy in the deployed environment.
- With authorized test access, check consent, callback, import, private Replay, a real lift and signed delivery, edit handling and deletion. Review fairness separately for each account. Never pool results. **Settings → How lines work** shows live results and a backtest using up to the latest 50 workouts.
- Verify disconnect removes the account, sessions, encrypted credentials, workouts, exercise templates, lines, results, solo ledger and per-user sync records. A weekly ring or goal award leaves a keyed digest plus expiry through local week end, then maintenance removes it. The shared `hevy` counter and timing fields in `rate_windows` remain. Hevy-side revocation alone has no immediate deletion signal here. Maintenance deletes after a further failed refresh at least seven days after the first unresolved failure. Check the [audit](prs/T-043-audit.md) for outstanding release gates.
