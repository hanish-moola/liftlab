# Phase 2 gate

**Pending.** The orchestrator will record results from `npm run e2e && npm run verify` here.

## Known gaps

- The ring’s preview status region is hidden while empty, so some screen readers may miss the announcement. Carried to T-032.

## Automated checks

`npm run e2e` builds the production app and starts it at `http://127.0.0.1:3100`. Playwright runs [three tests](../../e2e/phase2.spec.ts) at both 390 × 844 with touch and 1440 × 900 with a mouse.

- Check the landing action before scrolling, play two ten-round games and inspect both scorecards. Confirm that Another 10 uses different workout dates, then open Rust Ring and start and end a comeback preview.
- Finish ten rounds with Tab and Enter alone.
- With reduced motion, check that a fast second press leaves the first result visible without animation.

The suite checks sample labels and compares document width with the layout viewport for horizontal overflow. Listeners collect console errors, uncaught exceptions and hydration warnings from before the first navigation through the ring reload. CI rejects focused tests.

## Unaided phone check

**Pending.** This [roadmap requirement](../ROADMAP.md#phase-2-replay-by-december-31) needs a human observer.

Connect the computer and phone to the same trusted Wi-Fi network. From the checkout with dependencies installed, run

```sh
npm run build
npm run start -- --hostname 0.0.0.0 --port 3000
```

Open `http://<computer-LAN-IP>:3000/` on the phone using the computer’s Wi-Fi IPv4 address. Watch one person try the sample and finish ten rounds without help. Record where they hesitate and whether they choose another ten. Stop the server with Ctrl+C.
