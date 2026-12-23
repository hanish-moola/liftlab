# Hevy API facts

Read on **2026-12-22** from Hevy's live developer site, rendered in a browser. Re-read before writing the client (T-024); if Hevy's pages disagree with this file, they win.

| Page | Link |
|---|---|
| Authentication, scopes, webhooks | https://developers.hevy.com/authentication |
| Rate limits | https://developers.hevy.com/rate-limits |
| API reference | https://developers.hevy.com/docs (spec: https://developers.hevy.com/openapi.json) |
| Developer Terms | https://developers.hevy.com/terms |
| Hevy Labs | https://developers.hevy.com/labs |

**Not read:** the Hevy Labs competition rules. The Labs page mentions them, but they have not been opened. Pages on www.hevyapp.com refused the automated fetcher (HTTP 403).

## PRD section 8, row by row

| PRD fact | Status | What Hevy says (read 2026-12-22) |
|---|---|---|
| Scopes are chosen per app | Confirmed | "You choose your app's scopes when you create it, and people see them before they connect." Every app also gets username and profile picture. [auth](https://developers.hevy.com/authentication) |
| Request only read-workout, read-exercise, read-profile | Confirmed (all three exist) | [auth](https://developers.hevy.com/authentication) |
| Access tokens last 1 hour; refresh tokens work once | Confirmed | "It's valid for one hour." "Each refresh token works once … save it before you use the new access token. Don't refresh the same token from two places at once." [auth](https://developers.hevy.com/authentication) |
| Client secret server only | Confirmed | "Do this from your server, so the client secret never reaches a browser or app." Terms clause 3 adds: keep out of public repositories and logs. [terms](https://developers.hevy.com/terms) |
| 10 workouts per page | Confirmed | `pageSize` max 10. [spec](https://developers.hevy.com/openapi.json) |
| Newest first | Not found for `/v1/workouts` | Only `/v1/workouts/events` states "ordered from newest to oldest". Sort by `start_time` ourselves. [spec](https://developers.hevy.com/openapi.json) |
| 1,000 requests per 5 minutes per server address | Confirmed | Per IP address, fixed window starting at the first request. [rate limits](https://developers.hevy.com/rate-limits) |
| On a limit error, wait out the window | Confirmed | "HTTP 429 with an empty body and no Retry-After header." [rate limits](https://developers.hevy.com/rate-limits) |
| Webhook for new workouts; 200 within 5 seconds; duplicates | Confirmed | Details below. [auth](https://developers.hevy.com/authentication) |
| Edits and deletions via /v1/workouts/events | Confirmed | [spec](https://developers.hevy.com/openapi.json) |
| No combining data across users | Confirmed, and **stricter than the PRD** | Clause 6(d), quoted below. [terms](https://developers.hevy.com/terms) |
| Data on disconnect: delete promptly | Confirmed | Clause 9: delete "without undue delay when the connection ends". The PRD's "friends keep only their points total" was not addressed. [terms](https://developers.hevy.com/terms) |
| Up to 10 connected accounts before review | Confirmed on the Labs page; Terms allow permitted pre-approval testing | Labs: "Your app works for 10 Hevy accounts straight away, no review needed." Terms clause 4: "Before offering an OAuth Integration to other users, the Developer must obtain Approval. Pre-approval testing is limited to what Hevy permits." [labs](https://developers.hevy.com/labs) |

## OAuth

1. Send the user to `https://hevy.com/oauth/authorize?client_id=…&redirect_uri=…&state=…`. `redirect_uri` must match a registered one; `state` must be a random string; check it on return. PKCE is not mentioned.
2. Return is `?code=…&state=…`, or `error=access_denied`. A code works once and expires after 10 minutes.
3. `POST https://hevy.com/api/token` (form-encoded) with `grant_type=authorization_code`, `code`, `client_id`, `client_secret`.
4. Response: `access_token`, `token_type: Bearer`, `expires_in: 3600`, `refresh_token`, `user_id`, `username`, `profile_pic`. Store `user_id`: webhooks use it. Refreshes do not return `username` or `profile_pic`.
5. Refresh: same URL, `grant_type=refresh_token`, `refresh_token`, `client_id`, `client_secret`.
6. API calls go to `https://api.hevyapp.com` with `Authorization: Bearer …`.

Users can disconnect in Hevy under "Apps and AI plugins", which ends access immediately (clause 7). No disconnect webhook is documented, and a failed refresh does not prove revocation (a network error, a server error or a lost token race can cause one). On failure, keep the data, stop opening lines and ask the user to reconnect. Delete at once when revocation is confirmed. Hevy sets no period for an unconfirmed failure; ours is proposed in OPEN_QUESTIONS.md. T-026 must record what Hevy actually returns after a revocation.

## Scopes and endpoints we use

| Scope | Endpoints |
|---|---|
| read-workout | `GET /v1/workouts`, `/v1/workouts/count`, `/v1/workouts/events`, `/v1/workouts/{workoutId}`, `/v1/exercise_history/{exerciseTemplateId}` |
| read-exercise | `GET /v1/exercise_templates`, `/v1/exercise_templates/{exerciseTemplateId}`, `/v1/pinned_notes` (do not call) |
| read-profile | `GET /v1/user/info` |

Other scopes (write access, routines, body measurements) exist; do not request them.

| Endpoint | Paging |
|---|---|
| `/v1/workouts`, `/v1/workouts/events` | `page` (from 1), `pageSize` default 10, max 10. Events also take `since` (default 1970-01-01T00:00:00Z) |
| `/v1/exercise_templates` | `page`, `pageSize` default 100, max 100 |
| `/v1/exercise_history/{id}` | No paging; optional `start_date`, `end_date` |

## Rate limits

1,000 requests per 5 minutes per IP address, shared by all our users. Per-account limits apply to write endpoints only, which we do not use.

## Webhook

Set one URL on the app. It fires when a connected user saves a **new** workout (needs a workout scope; no Pro needed for the user).

```
POST <our URL>
Hevy-Signature: sha256=<hex>
{"type":"workout.created","workoutId":"…","userId":"…"}
```

- Signature: HMAC-SHA256 of the **raw** body, keyed with the client secret. Compare in constant time; reject mismatches.
- Reply **200** within 5 seconds. Anything else, including other 2xx codes, is retried after 1, 5 and 15 minutes.
- If the last retry fails, Hevy removes the webhook URL and emails the developer.
- Redirects are not followed; the URL must be public.
- Rotating the client secret changes the signing key.

## Events

`GET /v1/workouts/events` returns `{page, page_count, events}`; each event is one of:

- `{"type":"updated","workout":<Workout>}`
- `{"type":"deleted","id":"…","deleted_at":"…"}`

## Data shapes

- **Workout:** `id`, `title`, `routine_id`, `description`, `start_time`, `end_time`, `updated_at`, **`created_at`**, `media`, `exercises`. So a creation time exists as well as `start_time`.
- **Workout exercise:** `index`, `title`, `notes`, `pinned_notes`, `exercise_template_id`, `superset_id`, `sets`.
- **Set:** `index`, `type` (`normal`, `warmup`, `dropset`, `failure`), `weight_kg` (nullable), `reps` (nullable), `distance_meters`, `duration_seconds`, `rpe`, `custom_metric`.
- **Exercise template:** `id`, `title`, `type`, `primary_muscle_group`, `secondary_muscle_groups`, `equipment`, `is_custom`, `thumbnail_url`. Exercise types: `weight_reps`, `reps_only`, `bodyweight_reps`, `bodyweight_assisted_reps`, `duration`, `weight_duration`, `distance_duration`, `short_distance_weight`.
- The spec marks neither `created_at` nor `deleted_at` as required, so handle a missing value.
- **User info** (inside a `data` object): `id`, `username`, `name`, `url`, `weight_unit` (`kg`/`lbs`), `distance_unit`, `is_pro`. **No time zone**, so we must get it from the browser.

Per PRD section 9, do not store workout titles, descriptions, notes, media or `profile_pic`. Exercise template titles are stored.

## Terms that decide the sample crew and Crew

Clause 5: "The Developer must limit access and display to the user who authorises it, unless Hevy expressly approves another use and the user authorises the relevant sharing."

Clause 5: "To show workouts to a designated coach or share a score in a leaderboard, obtain Hevy's approval, tell the user what will be shared and with whom, and obtain the user's authorisation before sharing. Let the user stop ongoing sharing."

Clause 6 forbids: "(b) republish imported workouts to a social feed by default, disclose Hevy Data outside the authorised use …"

Clause 6 forbids: "(d) combine data across users for its own statistics, benchmarking or analytics, even if it later aggregates or anonymises the data"

**Sample data:** no clause about made-up or sample data was found. Clause 2 defines Hevy Data as data obtained through the API or received from Hevy, including copies or transformations that can identify, link to or reconstruct it. Derived results such as points totals may still link to the source (see open questions). Our reading: a crew built only from invented data is not Hevy Data, so clauses 5 and 6 do not block a labeled sample crew. Real Crew needs Approval.

## Other terms that affect the build

- Clause 4: "Hevy Pro is required to create an Integration." Material changes to features, data or recipients must be submitted to Hevy before activation.
- Clause 6(e): no using Hevy Data to train or improve AI models.
- Clause 7: before connecting, explain the purpose, permissions and recipients. Accounts are aged 16 or over.
- Clause 8: publish a privacy notice and identify a lawful basis.
- Clause 9: delete on disconnect, on end of Approval, and on erasure requests.
- Clause 10: notify Hevy without undue delay of incidents that affect, or could materially affect, the API, credentials or Hevy Data.
- Clause 11: the app name may include "Hevy" only if clearly independent; no Hevy logo in ours; do not suggest endorsement.

## Differences from the PRD

1. **Pooled fairness test.** PRD section 2 and the Phase 3 gate combine results "across all test accounts". Clause 6(d) forbids combining data across users for statistics, even aggregated.
2. **Test access.** Labs explicitly permits testing with 10 accounts before review, which fits clause 4's "pre-approval testing is limited to what Hevy permits". Offering the app to anyone beyond that testing needs Approval.
3. **Newest first** is not documented for `/v1/workouts`.
4. **Pro:** the Terms require Pro to create an app (PRD section 12 had this as open).
