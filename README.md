# liftlab

Over/under calls on real workouts, settled by Hevy. Play points only.

Needs Node 22 or newer.

```bash
npm ci
npm run dev       # http://localhost:3000
npm run verify    # lint, typecheck, tests, build
```

`src/core/` is pure game logic. Lint blocks outside imports, network, clock and randomness there; `scripts/check-core-boundary.sh` proves it.

What to build: [docs/PRD.md](docs/PRD.md). In what order: [docs/ROADMAP.md](docs/ROADMAP.md). How agents work: [AGENTS.md](AGENTS.md).
