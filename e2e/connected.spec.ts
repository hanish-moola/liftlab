import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

// The connected suite owns a fresh database. Check before reconnect or fixture cleanup.
function testDatabase() {
  const url = process.env.LIFTLAB_TEST_URL;
  if (!url) throw new Error("Missing isolated database URL");
  return postgres(url, { max: 1 });
}

async function expectErased() {
  const sql = testDatabase();
  try {
    const tables = await sql`select tablename from pg_tables where schemaname = 'public'`;
    expect(tables.map(t => t.tablename)).toContain("users");
    for (const { tablename } of tables) {
      if (tablename === "rate_windows") {
        expect(await sql`select key from rate_windows`).toEqual([{ key: "hevy" }]);
      } else {
        expect(await sql`select 1 from ${sql(tablename)} limit 1`, tablename).toHaveLength(0);
      }
    }
  } finally {
    await sql.end();
  }
}

// The fixture spaces workouts in 24-hour days. Use a zone without DST and
// keep the browser's local midnight well outside the run, even at UTC midnight.
const hour = new Date().getUTCHours();
test.use({ timezoneId: hour >= 22 || hour < 2 ? "Asia/Tokyo" : "UTC" });

// The DB test fixture starts fake Hevy and configures the Playwright web server.
if (process.env.LIFTLAB_BROWSER === "1") test("connect, replay, call, settle and erase", async ({ page }) => {
  test.setTimeout(45_000);
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const dismiss = async (name: string) => {
    await dialog.getByRole("button", { name, exact: true }).press("Enter");
    // Hidden precedes the native close event. Wait for React to finish dismissal.
    await expect(page.locator("dialog")).toHaveCount(0);
  };
  const width = async () => expect(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto("/");
  await expect(button(/^You, .*10 open marks/)).toBeVisible();
  await page.getByRole("link", { name: "Connect Hevy" }).click();
  await expect(page.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByText(/can't see your form/)).toBeVisible();
  await page.getByLabel(/16 or older/).check();
  await page.getByLabel(/I consent/).check();
  const callback = page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/callback");
  await button("Continue to Hevy").click();
  const redirect = await callback;
  expect(redirect.status()).toBe(307);
  expect(redirect.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(button("My marks")).toBeVisible({ timeout: 10000 });
  await button(/^You,/).click();
  await expect(page.getByRole("article").first()).toContainText("Moon press");
  await button(/^Fewer /).first().press("Enter");
  await button("Lock it in").press("Enter");
  await expect(dialog).toContainText("Working sets");
  await dismiss("Back to board");
  const firstCard = page.getByRole("article").first();
  await expect(firstCard).toContainText("lb");
  const original = await firstCard.innerText();
  await button("Friends").click();
  await page.getByRole("link", { name: "You", exact: true }).click();
  await expect(page.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await button("kg").click();
  await expect(page.getByRole("heading", { name: "Units · kg" })).toBeVisible();
  await page.getByRole("link", { name: "Today" }).click();
  await button(/^You, .*9 open marks/).click();
  expect(await firstCard.innerText()).toBe(original);
  await firstCard.getByRole("button", { name: /^Settled/ }).press("Enter");
  await expect(dialog).toContainText("lb");
  await dismiss("Back to board");
  await button("Friends").click();
  await expect(page.getByRole("banner")).toContainText("1,000 points");
  await page.getByRole("link", { name: "Journal" }).click();
  await page.getByRole("button", { name: /Moon press/ }).first().click();
  await expect(page.getByText("50 kg × 8", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: /Moon press/ }).click();
  await expect(page.getByRole("table", { name: "Session log" })).toContainText("50 kg × 8");
  await expect(page.getByRole("img", { name: /Estimated max in kg/ })).toBeVisible();
  await width();
  await page.getByRole("link", { name: "← Lifts" }).click();
  await page.getByLabel("New lift").selectOption("lift");
  await button("Add lift").click();
  await expect(page.getByRole("list", { name: "Weekly projection" })).toContainText("Moon press");
  await width();
  await page.getByRole("link", { name: /home$/ }).click();
  await page.getByRole("link", { name: "You", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Units · kg" })).toBeVisible();
  await page.getByText("How marks work").click();
  await expect(page.getByRole("table")).toContainText("0/11", { timeout: 10000 });
  await width();
  await button("My marks").click();
  await button("3").click();
  await button("Set weekly goal").click();
  await expect(page.getByText("Weekly goal · 3 workouts")).toBeVisible();
  await button("5").click();
  await button("Set for Monday").click();
  await expect(page.getByText(/Next week · 5 workouts/)).toBeVisible();
  await button("3").click();
  await button("Set weekly goal and cancel raise").click();
  await expect(page.getByText(/Next week · 5 workouts/)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Exercise" }).selectOption("new");
  await expect(page.getByText(/Needs 3 more sessions/)).toBeVisible();
  await page.getByRole("combobox", { name: "Exercise" }).selectOption("lift");
  await page.getByLabel("Called weight (kg)").fill("50");
  await button("Open Lift mark").click();
  await expect(button(/^Fewer/)).toHaveCount(0);
  await button(/More 8\.5 reps, Lift · Moon press at 50 kg, 2×/).press("Enter");
  await button("50 points").press("Enter");
  await expect(dialog.locator("strong[aria-live]")).toHaveText("100 points");
  await button("Lock it in").press("Enter");
  await expect(page.getByRole("banner")).toContainText("950 points");
  const receipt = page.getByText("More · 50 points", { exact: true });
  await expect(receipt).toBeVisible();
  await expect(receipt).toBeFocused();
  // The fixture's most recent workout was yesterday in the browser's zone.
  const monday = await page.evaluate(() => new Date().getDay() === 1);
  for (const market of ["Session", "Week", "Volume", "Step-up"]) {
    await button(market).click();
    if (market === "Week" && !monday) {
      await expect(button("Open Week mark")).toBeDisabled();
      await expect(page.getByText(/Week calls are locked until next Monday/)).toBeVisible();
      continue;
    }
    if (market === "Volume") await page.getByRole("combobox", { name: "Exercise" }).selectOption("lift");
    if (market === "Step-up") await page.getByRole("combobox", { name: "Exercise" }).selectOption("step");
    await button("Open " + market + " mark").click();
    await expect(page.getByRole("article").filter({ hasText: market }).first()).toBeVisible();
  }
  await expect(page.getByText("Open marks · " + (monday ? 5 : 4))).toBeVisible();
  await width();
  await button(/More .*Session · Total volume/).press("Enter");
  const training = await page.request.post(process.env.HEVY_FAKE_ORIGIN + "/train");
  expect(training.status()).toBe(200);
  const data = await training.text();
  const signature = createHmac("sha256", "fake-secret").update(data).digest("hex");
  // Reading /api/live can itself sync. Observe only what the webhook worker does.
  const sql = testDatabase();
  try {
    const lift = () => sql`select status, result from lines join calls on lines.id = calls.line_id where market = 'lift'`;
    expect(await lift()).toEqual([{ status: "open", result: null }]);
    expect((await page.request.post("/api/hevy/webhook", {
      data, headers: { "Hevy-Signature": "sha256=" + signature },
    })).status()).toBe(200);
    await expect.poll(lift).toEqual([{ status: "settled", result: "win" }]);
  } finally {
    await sql.end();
  }
  await button("Lock it in").press("Enter");
  await expect(dialog).toHaveAccessibleName("Result");
  await expect(dialog.getByRole("alert")).toHaveText("Mark is not open for calls");
  await dismiss("Back to My marks");
  const sessionResult = button(/Result .*Session · Total volume/);
  await expect(sessionResult).toBeVisible();
  await expect(sessionResult).toBeFocused();
  await page.reload();
  await expect(dialog).toHaveAccessibleName("Beaten.");
  await expect(dialog).toContainText("Moon press");
  await expect(dialog).toContainText("+50 points");
  await width();
  await dismiss("Done");
  await expect(button("My marks")).toBeFocused();
  await page.reload();
  await button("My marks").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("banner")).toContainText("1,050 points");
  const step = button(/Result · Fewer, Step-up · Star squat/);
  // Reproduce moving focus after native dismissal but before React handles close.
  await step.evaluate(target => {
    document.addEventListener("close", () => target.focus(), { capture: true, once: true });
  });
  await page.getByRole("article").filter({ hasText: "Lift · Moon press" }).getByRole("button").press("Enter");
  await expect(dialog).toContainText("50 kg × 9 reps");
  await expect(dialog).toContainText("Won · 100 returned");
  await dismiss("Back to My marks");
  await expect(step).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("Step-up · Star squat");
  await expect(dialog).toContainText("No 5-rep set");
  await expect(dialog).toContainText("50 kg × 4 reps");
  await dismiss("Back to My marks");
  await expect(step).toBeFocused();
  await page.getByRole("link", { name: "You", exact: true }).click();
  await expect(page.getByText(/closes open marks and refunds open calls/)).toBeVisible();
  await button("Pause").click();
  await button("Resume").click();
  await button("Disconnect and delete").click();
  await dismiss("Cancel");
  await button("Disconnect and delete").click();
  await button("Confirm deletion").press("Enter");
  await expect(page.getByRole("link", { name: "Connect Hevy" })).toBeVisible();
  expect((await page.request.get("/api/live")).status()).toBe(401);
  await expectErased();
  // A fresh connection with only two sessions should never borrow the sample "You".
  await page.getByRole("link", { name: "Connect Hevy" }).click();
  await page.getByLabel(/16 or older/).check();
  await page.getByLabel(/I consent/).check();
  await button("Continue to Hevy").click();
  await button(/^You, .*0 open marks/).click();
  await expect(page.getByText(/2 more sessions/)).toBeVisible();
  await expect(button(/^Fewer /)).toHaveCount(0);
  await button("Friends").click();
  await button(/^Chalk Fox,/).click();
  await expect(button(/^Fewer /).first()).toBeVisible();
  await button("Friends").click();
  await page.getByRole("link", { name: "You", exact: true }).click();
  // Simulate a stale tab submitting a different account ID.
  await page.route("**/api/live", route => route.continue({
    postData: JSON.stringify({ ...route.request().postDataJSON(), lifterId: "stale" }),
  }), { times: 1 });
  await button("Pause").click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("You’re signed in as a different account. Nothing was changed.");
  // The cookie can outlive the session between the conflict and the reload.
  await page.route("**/api/live", route => route.fulfill({ status: 401 }), { times: 1 });
  await page.goto("/?account=changed");
  await expect(page.getByRole("link", { name: "Connect Hevy" })).toBeVisible();
  await expect(page.getByText(/signed in as a different account/)).toHaveCount(0);
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(button("My marks")).toBeVisible();
  await page.getByRole("link", { name: "You", exact: true }).click();
  await expect(button("Pause")).toBeVisible();
  await button("Disconnect and delete").click();
  await button("Confirm deletion").press("Enter");
  await expect(page.getByRole("link", { name: "Connect Hevy" })).toBeVisible();
  await expectErased();
  expect(errors).toEqual([]);
});
