import { createHmac } from "node:crypto";
import { readdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { ODDS, POINTS } from "../src/core/config";

// The connected DB fixture runs this file twice with the same accounts and database.
const connected = process.env.LIFTLAB_BROWSER === "1";
const enabled = process.env.CREW_ENABLED === "true";
const origin = process.env.HEVY_FAKE_ORIGIN!;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function connect(page: Page, id: string) {
  await page.context().addCookies([{ name: "fake_user", value: id, url: origin + "/oauth/authorize" }]);
  await page.goto("/");
  await page.getByRole("link", { name: "Connect Hevy" }).click();
  await page.getByLabel(/16 or older/).check();
  await page.getByLabel(/I consent/).check();
  await button(page, "Continue to Hevy").click();
  await expect(button(page, "My marks")).toBeVisible({ timeout: 10_000 });
}

async function openLift(page: Page, exercise: string, line: string) {
  await button(page, "My marks").click();
  await expect(page.getByRole("combobox", { name: "Exercise" })).toHaveText(exercise);
  await page.getByLabel("Called weight (kg)").fill("50");
  await button(page, "Open Lift mark").click();
  await expect(page.getByRole("article").filter({ hasText: exercise })).toContainText(line);
  await button(page, "Today").click();
}

async function share(page: Page, title: string) {
  const preview = page.getByRole("status", { name: "Sharing preview" });
  await expect(preview).toContainText("Nothing shared.");
  const lift = page.getByRole("checkbox", { name: "Lift", exact: true });
  await expect(lift).not.toBeChecked();
  await lift.press("Space");
  await expect(preview).toContainText(title);
}

async function call(page: Page, name: RegExp, side: string, stake: number) {
  const card = page.getByRole("article", { name });
  await card.getByRole("button", { name: new RegExp("^" + side + " ") }).click();
  if (stake !== POINTS.stakes[0]) await button(page, stake + " points").press("Enter");
  await button(page, "Lock it in").press("Enter");
  await expect(card).toContainText("You · " + side);
  await expect(page.getByRole("banner")).toContainText((POINTS.start - stake) + " circle points");
}

async function train(page: Page, id: string) {
  const training = await page.request.post(origin + "/train?user=" + id);
  expect(training.status()).toBe(200);
  const data = await training.text();
  expect(JSON.parse(data)).toMatchObject({ userId: id, workoutId: id + "-finish" });
  const signature = createHmac("sha256", "fake-secret").update(data).digest("hex");
  const delivery = await page.request.post("/api/hevy/webhook", {
    data, headers: { "Hevy-Signature": "sha256=" + signature },
  });
  expect(delivery.status()).toBe(200);
}

if (connected && enabled) test("two connected lifters call each other and settle into separate crew balances", async ({
  page, browser, baseURL, viewport, isMobile, hasTouch,
}, info) => {
  test.setTimeout(60_000);
  const other = await browser.newContext({ baseURL, viewport, isMobile, hasTouch });
  const crater = info.project.name + "-crater";
  const nebula = info.project.name + "-nebula";
  try {
    const friend = await other.newPage();
    await Promise.all([connect(page, crater), connect(friend, nebula)]);
    await openLift(page, "Crater press", "8.5 reps");
    await openLift(friend, "Nebula row", "6.5 reps");
    await page.getByRole("link", { name: "Circle", exact: true }).click();
    await button(page, "Create circle").click();
    const invite = await page.getByLabel("Invite link", { exact: true }).inputValue();
    await friend.goto(invite);
    await expect(friend.getByRole("combobox", { name: "Join as" })).toHaveValue("hevy");
    await button(friend, "Join circle").click();
    await expect(friend.getByText(/Nothing shared yet/)).toBeVisible();
    await share(page, "Crater press");
    await share(friend, "Nebula row");
    await button(page, "Refresh circle").click();

    const [small, large] = POINTS.stakes;
    const row = /Nebula Bot · Lift · Nebula row/;
    const press = /Crater Bot · Lift · Crater press/;
    await call(page, row, "Fewer", small);
    await call(friend, press, "More", large);
    await train(page, crater);
    await train(friend, nebula);

    // Poll only the crew feed. A solo read could sync and mask failed webhook processing.
    const crewId = new URL(page.url()).searchParams.get("crewId");
    await expect.poll(async () => {
      const response = await page.request.get("/api/crew?account=hevy&crewId=" + crewId);
      const view = await response.json();
      return view.members.map((m: { lines: { status: string }[] }) => m.lines[0]?.status);
    }, { timeout: 10_000 }).toEqual(["settled", "settled"]);

    for (const viewer of [page, friend]) {
      await button(viewer, "Refresh circle").click();
      const table = viewer.getByRole("table", { name: "Standings" });
      for (const [name, stake] of [["Crater Bot", small], ["Nebula Bot", large]] as const) {
        const points = POINTS.start - stake + stake * ODDS.even;
        await expect(table.getByRole("row").filter({ hasText: name })).toContainText(points.toLocaleString("en-US"));
      }
    }
    const under = page.getByRole("article", { name: row });
    const over = friend.getByRole("article", { name: press });
    await expect(under).toContainText("5 reps · Fewer");
    await expect(over).toContainText("9 reps · More");
    for (const card of [under, over]) await expect(card).toContainText("Winners · You");
    for (const viewer of [page, friend]) {
      const solo = await viewer.request.get("/api/live");
      expect(await solo.json()).toMatchObject({ balance: POINTS.start, calls: [] });
    }
    // Sharing Lift marks never exposes the other lifter's session log.
    for (const [viewer, own, other, reps] of [
      [page, "Crater press", "Nebula row", 9], [friend, "Nebula row", "Crater press", 5],
    ] as const) {
      await viewer.goto("/ring?lift=lift");
      await expect(viewer.getByRole("heading", { name: own })).toBeVisible();
      await expect(viewer.getByRole("table", { name: "Session log" })).toContainText("50 kg × " + reps);
      // Only the other lifter called this mark.
      await expect(viewer.getByRole("table", { name: "Session log" })).not.toContainText(/Met|Missed/);
      await expect(viewer.getByRole("main")).not.toContainText(other);
    }
  } finally {
    await other.close();
  }
});

if (connected && !enabled) test("RT27: no page or API exposes another member with Crew off", async ({
  page, baseURL,
}, info) => {
  const viewer = info.project.name + "-crater";
  const other = info.project.name + "-nebula";
  if (!process.env.LIFTLAB_TEST_URL) throw new Error("Missing isolated database URL");
  const sql = postgres(process.env.LIFTLAB_TEST_URL, { max: 1 });
  try {
    // Require a shared result and caller in this viewer's crew before testing denial.
    const rows = await sql`
      select c.crew_id, l.id, l.lifter_id, l.workout_id, c.caller_id
      from calls c join lines l on c.line_id = l.id
      join connections a on a.user_id = c.caller_id
      join connections b on b.user_id = l.lifter_id
      join shares s on s.crew_id = c.crew_id and s.lifter_id = l.lifter_id and s.market = l.market
      where a.hevy_user_id = ${viewer} and b.hevy_user_id = ${other}
        and s.disabled_at is null and c.result = 'win'`;
    expect(rows).toHaveLength(1);
    const result = rows[0]!;
    await connect(page, viewer);
    const markers = [result.lifter_id, result.id, result.workout_id, other, "Nebula Bot", "Nebula row"];
    const tested = new Set<string>();
    async function check(path: string, status = 200, method = "GET", data?: object) {
      const response = await page.request.fetch(path, {
        method, maxRedirects: 0, headers: { Origin: baseURL! }, data,
      });
      const label = method + " " + path;
      expect(response.status(), label).toBe(status);
      const text = await response.text();
      for (const marker of markers) expect(text + JSON.stringify(response.headers()), label).not.toContain(marker);
      tested.add(path.split("?")[0]!);
      return text;
    }
    for (const path of ["/", "/privacy", "/ring"]) await check(path);
    // Both accounts use the same template ID. The journal must resolve it for the viewer only.
    await check("/ring?tab=lifts");
    await check("/ring?lift=lift");
    await page.goto("/ring?lift=lift&lifterId=" + result.lifter_id);
    await expect(page.getByRole("heading", { name: "Crater press" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Session log" })).toContainText("50 kg × 9");
    await expect(page.getByRole("main")).not.toContainText("Nebula row");
    await expect(page.getByRole("main")).not.toContainText("50 kg × 5");
    for (const path of ["/board", "/replay"]) await check(path, 307);
    expect(await check("/crew?account=hevy&crewId=" + result.crew_id)).toContain("Sample data, not available yet");
    expect(await check("/join")).toContain("Invites are unavailable");
    expect(await check("/connect")).toContain("Sharing is off");
    await check("/api/auth/connect", 307);
    await check("/api/auth/connect", 403, "POST");
    await check("/api/auth/callback", 400);
    expect(JSON.parse(await check("/api/auth/session"))).toMatchObject({ userId: result.caller_id });
    await check("/api/auth/friend", 403, "DELETE");
    await check("/api/cron/daily", 401);
    await check("/api/hevy/webhook", 401, "POST");
    expect(await check("/api/live?lifterId=" + result.lifter_id)).toContain("Crater press");
    await check("/api/live?record=1");
    await check("/api/live", 409, "POST", { action: "pause", lifterId: result.lifter_id });
    await check("/api/live", 200, "POST", { action: "unit", unit: "kg", lifterId: result.caller_id });
    await check("/api/crew", 404);
    for (const method of ["GET", "HEAD", "POST", "DELETE", "OPTIONS", "PATCH", "PUT"]) {
      const body = method === "POST" ? { action: "invite", crewId: result.crew_id } : undefined;
      const text = await check("/api/crew?account=hevy&crewId=" + result.crew_id, 404, method, body);
      expect(text).toBe(method === "HEAD" ? "" : "null");
    }
    // A new App Router entry point needs a privacy assertion here too.
    const routes = readdirSync("src/app", { recursive: true, encoding: "utf8" })
      .filter(file => /(^|\/)(page|route)\.tsx?$/.test(file))
      .map(file => "/" + file.replace(/(^|\/)(page|route)\.tsx?$/, ""));
    expect([...tested].sort()).toEqual(routes.sort());
  } finally {
    await sql.end();
  }
});
