# Phase 2 gate

**Pending.** Four of six Chromium cases passed on the first run. Both viewport sizes failed at the assertion for the hidden, empty preview status. The updated test checks that the preview text disappears and the original button returns. The orchestrator’s rerun and the [roadmap’s unaided phone check](../ROADMAP.md#phase-2-replay-by-december-31) are still outstanding.

## Known gaps

- The ring’s preview status region is hidden while empty, so some screen readers may miss the announcement. Carried to T-032.

## Automated checks

`npm run e2e` builds the production app and starts it at `http://127.0.0.1:3100`. Playwright runs [three tests](../../e2e/phase2.spec.ts) at both 390 × 844 with touch and 1440 × 900 with a mouse.

- Check the landing action before scrolling, play two ten-round games, inspect both scorecards, then open Rust Ring and start and end a comeback preview.
- Finish ten rounds with Tab and Enter alone.
- With reduced motion, check that a fast second press leaves the first result visible without animation.

The suite also checks sample labels, horizontal overflow, console errors, uncaught exceptions and hydration warnings.

## Unaided phone check

Connect the computer and phone to the same trusted Wi-Fi network. From the checkout with dependencies installed, run

```sh
npm run build
npm run start -- --hostname 0.0.0.0 --port 3000
```

Open `http://<computer-LAN-IP>:3000/` on the phone using the computer’s Wi-Fi IPv4 address. Watch one person try the sample and finish ten rounds without help. Record where they hesitate and whether they choose another ten. Stop the server with Ctrl+C.
