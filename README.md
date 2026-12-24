# liftlab

Call over or under on past workouts. Play points only. The default board uses invented data and needs no account, secrets or database. Open **You** for ten practice calls, or try **Rust Ring**. The [privacy notice](src/app/privacy/page.tsx) is served at `/privacy`.

Use Node 22 or newer. For the full checks, put PostgreSQL 15 tools on PATH, install Playwright Chromium and leave port 3100 free. Run locally with app credentials unset.

```bash
npm ci
npm run dev       # http://localhost:3000
npx playwright install chromium
npm run verify    # lint, typecheck, unit and database tests, build
npm run e2e       # sample board and fake Hevy in Chromium
```

Local database checks start and remove their own temporary Postgres cluster. Stop the dev server before running builds or tests.

See the [judge guide and submission draft](docs/JUDGE_GUIDE.md), [deployment checklist](docs/DEPLOY.md) and [release audit](docs/prs/T-043-audit.md). Real Hevy, a real lift, per-account fairness, deployment and watching someone play unaided are untested. Real friend sharing is unavailable.

`src/core/` is pure game logic. Lint blocks outside imports, network, clock and randomness there; `scripts/check-core-boundary.sh` proves it.

What to build: [docs/PRD.md](docs/PRD.md). In what order: [docs/ROADMAP.md](docs/ROADMAP.md). How agents work: [AGENTS.md](AGENTS.md).
