# Next Set deployment checklist

These are operator instructions. **Untested on real Supabase, Vercel and Hevy**, including registration, TLS, cron, webhooks and a real lift. Start with the sample board. Anyone who can reach the configured connect flow can try to authorize. An unpublished URL provides no access control.

## Before connecting anyone

1. Replace the bracketed operator and privacy contact in `src/app/privacy/page.tsx` with a monitored contact. Review the [Developer Terms, especially clauses 7–9](https://developers.hevy.com/terms) and [project API notes](HEVY_API.md). Confirm lawful bases, any health-data conditions, consent evidence, provider retention and the handling of weekly receipts and revocation with the owner before enabling access. The app checks age and consent before OAuth but keeps no separate consent log.
2. Plan for erasure requests and end of approval. Stop further access, verify the request privately, use the same deletion routine as **Settings → Disconnect and delete** (`src/server/live/disconnect.ts`) and verify deletion. There is no admin erasure UI or automatic approval-end hook. Address outstanding receipts, backups and provider logs separately. Never log credentials, callback queries, session cookies or workouts. Notify Hevy promptly of relevant incidents.
3. Run `npm ci`, `npm run verify` and `npm run e2e` locally as described in the [README](../README.md). Keep credentials out of this shell. Test only on invented data.

## 1. Reserve the HTTPS origin on Vercel

Import the [Next Set repository](https://github.com/hanish-moola/next-set) as a Next.js project from its root. Use Node 22.x, npm, the lockfile and `npm run build`, with the default Next.js output. Deploy the sample build with no app variables. Choose one stable production domain. In this guide, replace `https://APP_HOST` with its HTTPS origin, without a trailing slash. Check `/` and `/privacy`. Keep preview builds isolated from production secrets and data.

## 2. Prepare a new Supabase project

1. Create a dedicated empty project near the Vercel functions. Save its database password securely. In the [Data API settings](https://supabase.com/docs/guides/database/hardening-data-api), turn off **Enable Data API**. Keep row-level security enabled and add no public policies. The server uses Postgres directly.
2. In **Database Settings → SSL Configuration**, enable **Enforce SSL on incoming connections**, save and confirm it is enabled. Do this before connecting clients because changing enforcement closes shared pooler connections. Download the **CA certificate** there. Save the PEM file outside the checkout on the migration host. The [Supabase SSL guide](https://supabase.com/docs/guides/platform/ssl-enforcement) explains why `sslmode=require` alone skips identity checks. The [same CA works for the shared pooler](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/database-token-access-for-trusted-partners#step-4-connect).
3. In **Connect**, choose each [connection method](https://supabase.com/docs/guides/database/connecting-to-postgres) below and copy its URI. Keep the exact DNS host, port and username shown. Substitute the percent-encoded database password. Start with the URI through `/postgres`, without query parameters.
   - **Direct connection** on port 5432 is for migrations. If the migration host only has IPv4 and the direct endpoint needs IPv6, choose **Session pooler** on 5432 instead and use its project-qualified username. Append `?sslmode=verify-full&sslrootcert=/absolute/path/to/prod-ca-2021.crt` to form `DIRECT_URL`. Substitute the actual absolute path, encoding spaces as `%20`. For example, `postgresql://postgres:PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres?sslmode=verify-full&sslrootcert=/secure/supabase.crt`. The locked Postgres.js driver reads the file on the migration host and verifies the certificate and hostname.
   - **Transaction pooler** on 6543 is for Vercel. Append `?sslmode=verify-full` to form `DATABASE_URL`, shaped like `postgresql://postgres.PROJECT_REF:PASSWORD@POOLER_HOST:6543/postgres?sslmode=verify-full`. Supply the CA **contents** separately in [section 4](#4-configure-production-and-redeploy). The [runtime](../src/server/db/index.ts) passes the CA to Postgres.js with certificate and hostname checks enabled and prepared statements disabled. It refuses to open the pool without the CA when `VERCEL` or `VERCEL_ENV` is set.
4. From a trusted shell at the repository root after `npm ci`, inject the complete `DIRECT_URL` through a secret manager. Verify the target project, run `npm run db:migrate`, then `unset DIRECT_URL`. Drizzle Kit should report the `postgres` driver. On TLS errors, check the DNS host, CA file and URL encoding before retrying. Never disable verification. Repeat for new migrations before deploying code that needs them. The Vercel build does not run migrations.
5. In the new project’s SQL editor, verify 21 app tables including `ring_receipts` and `reactions`, all with row-level security. Both checks below should return no rows on that project.

```sql
select tablename from pg_tables where schemaname = 'public' and not rowsecurity;
select tablename, policyname from pg_policies where schemaname = 'public';
```

## 3. Register the independent app

With the owner’s Pro account, create an OAuth app in [Hevy Developers](https://developers.hevy.com/). Enter **Next Set** as the app name, along with the operator contact, homepage `https://APP_HOST/` and notice `https://APP_HOST/privacy`. Describe the private game and its data recipients. Select **only** `read-workout`, `read-exercise` and `read-profile`. Use these [OAuth and webhook settings](https://developers.hevy.com/authentication).

| Setting | Exact value |
| --- | --- |
| Redirect URI | `https://APP_HOST/api/auth/callback` |
| New workout webhook, after step 4 | `https://APP_HOST/api/hevy/webhook` |

Save the issued client ID and client secret securely. Scopes are selected at registration. Under [D31](DECISIONS.md), judges can connect their own Hevy accounts without a tester allowlist and do not count toward the ten test accounts. Track the other test accounts separately and obtain approval before wider access.

## 4. Configure Production and redeploy

Keep **Automatically expose System Environment Variables** enabled in the Vercel project settings. The missing-CA and fake-Hevy guards rely on [Vercel’s system variables](https://vercel.com/docs/environment-variables/system-environment-variables) to detect a deployment. If both `VERCEL` and `VERCEL_ENV` are absent, those checks cannot identify Vercel. Keep `sslmode=verify-full` in the URL and SSL enforcement on in Supabase.

In Vercel **Settings → Environment Variables**, add the seven required server-only values for **Production**. The eighth setting is optional. Use sensitive storage for secrets. Never use a `NEXT_PUBLIC_` prefix.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase transaction pooler URL from step 2 |
| `DATABASE_CA_CERT` | Paste the entire downloaded PEM including the BEGIN and END CERTIFICATE lines. Preserve line breaks or use literal `\n` between lines. Omit surrounding quotes. |
| `HEVY_CLIENT_ID` | Registered app’s client ID |
| `HEVY_CLIENT_SECRET` | Registered app’s secret, also used to sign OAuth state and verify webhook signatures |
| `HEVY_REDIRECT_URI` | Exact redirect URI above, same origin as the board |
| `HEVY_TOKEN_KEY` | Generate once with `openssl rand -base64 32`. Save the single line securely. Changing it breaks token decryption and weekly receipt matching. |
| `CRON_SECRET` | Independent random value from `openssl rand -hex 32` |
| `CREW_ENABLED` | Optional. Only the exact string `true` enables invite-only Crew. Unset or any other value keeps it off. |

Check the sharing approval record with the owner before enabling Crew ([D32](DECISIONS.md)). With Crew off, expect the sample feed at `/crew`, unavailable invites at `/join` and HTTP 404 from `/api/crew`. Friend account deletion remains available through Privacy. To disable Crew again, remove the flag, redeploy and repeat these checks with an existing member session. Treat stored memberships and sharing choices as persistent.

Crew uses one-minute Postgres windows. Each account gets ten invite attempts (creation and renewal combined) and 60 join attempts. Signed-out joins share 60 attempts across the deployment. Invalid friend names and missing tokens return 400. Unknown or replaced links return 404. These checks happen before charging a join slot. Each attempt with a current link can count even if the crew is full.

A burst using a current invite can still delay other signed-out joins for the rest of the window. HTTP 429 asks the client to wait 60 seconds. Check edge rate limits before public traffic because unknown links still trigger a database lookup. Account deletion clears its Crew counters. The anonymous count and window start remain.

Leave `DIRECT_URL` off Vercel. Leave `HEVY_FAKE_ORIGIN`, `LIFTLAB_TEST_URL`, `TEST_POSTGRES_PORT` and `LIFTLAB_BROWSER` unset. See [the empty template](../.env.example). [Redeploy after variable changes](https://vercel.com/docs/environment-variables/managing-environment-variables). With either Vercel marker set, a missing or blank `DATABASE_CA_CERT` keeps the board in sample mode and blocks database connections. A nonempty but invalid certificate can still cause a connection failure.

Set the webhook URL now. Its POST route must be publicly reachable without redirects or a hosting login. Hevy signs the raw body with the client secret. Check for HTTP 200 within five seconds on a valid event and verify the job runs. Recheck registration after delivery failures or secret changes.

## 5. Verify after deployment

- Check the production [cron job](https://vercel.com/docs/cron-jobs/manage-cron-jobs) from `vercel.json`. It schedules `GET /api/cron/daily` at `0 5 * * *` (05:00 UTC). Vercel supplies `Authorization: Bearer <CRON_SECRET>`. Monitor HTTP 500 responses and pending retries. Maintenance removes expired sessions and award receipts, checks connections, processes overdue lines and drains queued workout jobs.
- Check unauthenticated `GET /api/live`, `GET /api/auth/session`, `GET /api/cron/daily` and unsigned `POST /api/hevy/webhook` return 401. Check the notice, HTTPS, response headers and callback privacy in the deployed environment.
- With authorized test access, check consent, callback, import, private Replay, a real lift and signed delivery, edit handling and deletion. Review fairness separately for each account. Never pool results. **Settings → How lines work** shows live results and a backtest using up to the latest 50 workouts.
- If Crew is enabled, follow the [two-account walkthrough](JUDGE_GUIDE.md#try-crew). Verify sharing starts off, each call affects only the intended crew balance, and switching off a market hides its items on the other member’s next refresh.
- Verify disconnect removes the account, sessions, encrypted credentials, workouts, exercise templates, lines, results, solo ledger and per-user sync records. A weekly ring or goal award leaves a keyed digest plus expiry through local week end, then maintenance removes it. The shared `hevy` counter and timing fields in `rate_windows` remain.
- **Revocation in Hevy** gives no immediate signal. Reads and workout jobs can refresh sooner. Daily maintenance attempts a token refresh once the access token has been expired for 72 hours, even without a session. It also retries rejected grants when backoff allows. All use the shared 800 requests per five minutes. The first rejection blocks new lines and starts the clock. Successful refresh or reconnect clears it. Only another rejection during maintenance at least 168 hours after the first deletes the account.
- Count every token refresh HTTP 400/401 as a rejection, including free text and empty bodies, except when the `error` field equals `invalid_client`, `unauthorized_client`, `invalid_request`, `unsupported_grant_type`, `invalid_scope`, `temporarily_unavailable` or `server_error`. These exceptions, network failures, 5xx, throttling and local configuration errors leave the clock unchanged. Failed jobs stay queued. Persistent failures or missed runs can delay deletion indefinitely.
- Confirm the actual revocation response before release. A refusal alone cannot prove revocation. If a refresh times out or the process crashes after Hevy rotates a single-use token but before the app saves it, even an idle account with access still granted can be deleted after repeated rejections. Reconnecting before deletion restores the connection. Check the [audit](prs/T-043-audit.md) for outstanding release gates.
