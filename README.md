# Next Set

**Call the next set. More or fewer?**

Replay past workouts or call a friend’s next lift in your circle. The workout log settles each call. Play points only.

**Today** starts with a mark, your week and a call from your circle. Without an account you can play on invented data. Choose **I’ll beat it** for a sample lift or **Practice rounds → You** to try ten calls. Practice resets on reload or when you leave Today and You. **Journal → Sessions** at `/ring` groups workouts by local week. Open a workout for its sets, then select an exercise for its trend and session log. **Journal → Lifts** shows the five-lift rotation and the rest of your exercises. Sample swaps reset on reload.

**Circle** shows season standings, calls and sharing at `/crew`. Use the **You** tab for settings, connection and deletion. **Appearance** follows your device by default and saves a Light or Dark override in this browser. [Jost](src/app/OFL.txt) and [Cormorant Garamond Medium Italic](src/app/CormorantGaramond-OFL.txt) are bundled locally under the SIL Open Font License. The [privacy notice](src/app/privacy/page.tsx) is served at `/privacy`.

Use Node 22 or newer. For the full checks, put PostgreSQL 15 tools on PATH, install Playwright Chromium and leave port 3100 free. Run locally with app credentials unset.

```bash
npm ci
npm run dev       # http://localhost:3000
npx playwright install chromium
npm run verify    # lint, typecheck, unit and database tests, build
npm run e2e       # sample, solo and two-account Circle flows in Chromium
```

Local database checks start and remove their own temporary Postgres cluster. Stop the dev server before running builds or tests.

On a configured build, judges can connect their own Hevy accounts. Invite-only Circle requires the server variable `CREW_ENABLED=true`. Leave it unset for the sample circle. Each lifter chooses what to share in each circle.

See the [judge guide and submission draft](docs/JUDGE_GUIDE.md), [deployment checklist](docs/DEPLOY.md) and [release audit](docs/prs/T-043-audit.md). The browser suite uses fake Hevy and invented workouts. Real Hevy, a real lift, per-account fairness, deployment and watching someone play unaided are untested.

`src/core/` is pure game logic. Lint blocks outside imports, network, clock and randomness there; `scripts/check-core-boundary.sh` proves it.

What to build: [docs/PRD.md](docs/PRD.md). In what order: [docs/ROADMAP.md](docs/ROADMAP.md). How agents work: [AGENTS.md](AGENTS.md).
