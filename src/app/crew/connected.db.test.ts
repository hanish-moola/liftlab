import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { eq, inArray, like } from "drizzle-orm";
import { test } from "vitest";
import { DAY_MS, HALF_LINE, ODDS, RULE_VERSION } from "../../core/config";
import { issueSession } from "../../server/auth/connection";
import { connections, crews, exercises, ledger, lines, rateWindows, users } from "../../server/db/schema";
import { db } from "../../server/db/test";

// Same isolated Postgres lifetime and advisory lock as the connected board.
// Give each viewport its own synthetic owner and line, with no external login.
test.runIf(process.env.LIFTLAB_BROWSER === "1")("crew screens in Chromium", async () => {
  const sessions: Record<string, string> = {};
  const owners: string[] = [];
  try {
    for (const project of ["phone", "desktop"]) {
      const [owner] = await db.insert(users).values({
        displayName: "Orbit Lark", unit: "kg", timeZone: "UTC",
      }).returning();
      const lifterId = owner!.id;
      owners.push(lifterId);
      await db.insert(connections).values({
        userId: lifterId, hevyUserId: randomUUID(), accessTokenEncrypted: "unused",
        refreshTokenEncrypted: "unused", expiresAt: new Date(Date.now() + DAY_MS),
      });
      await db.insert(exercises).values({ lifterId, templateId: "orbit", title: "Orbit press", type: "weight_reps" });
      await db.insert(lines).values({
        lifterId, market: "lift", templateId: "orbit", calledKg: 45, line: 7 + HALF_LINE, ruleVersion: RULE_VERSION,
        unit: "kg", timeZone: "UTC", openedAt: new Date(), expiresAt: new Date(Date.now() + DAY_MS),
        odds: { over: ODDS.even, under: ODDS.even },
      });
      sessions["CREW_TEST_" + project] = await db.transaction(tx => issueSession(tx, lifterId));
    }
    await promisify(execFile)("node_modules/.bin/playwright", ["test", "crew-sample.spec.ts", "--grep", "live crew",
      "--workers=1", "--max-failures=1"], {
      env: { ...process.env, ...sessions, NODE_ENV: "production", DATABASE_URL: process.env.LIFTLAB_TEST_URL,
        CREW_ENABLED: "true", HEVY_REDIRECT_URI: "http://127.0.0.1:3100/api/auth/callback" },
    }).catch(error => { throw new Error(error.stdout + error.stderr); });
  } finally {
    const balances = await db.select({ id: ledger.crewId }).from(ledger).where(inArray(ledger.userId, owners));
    const crewIds = balances.flatMap(row => row.id ? [row.id] : []);
    await db.delete(ledger).where(inArray(ledger.crewId, crewIds));
    await db.delete(users).where(inArray(users.id, owners));
    await db.delete(users).where(eq(users.displayName, "Comet Puff"));
    await db.delete(crews).where(inArray(crews.id, crewIds));
    await db.delete(rateWindows).where(like(rateWindows.key, "crew:%"));
  }
}, 150_000);
