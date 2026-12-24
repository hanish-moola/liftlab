import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

// The DB test fixture starts fake Hevy and configures the Playwright web server.
if (process.env.LIFTLAB_BROWSER === "1") test("connect, replay, call, settle and erase", async ({ page }) => {
  test.setTimeout(45_000);
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const width = async () => expect(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto("/");
  await expect(button(/^You, .*10 open lines/)).toBeVisible();
  await page.getByRole("link", { name: "Connect Hevy" }).click();
  await expect(page.getByText(/can't see your form/)).toBeVisible();
  await page.getByRole("checkbox").check();
  await button("Continue to Hevy").click();
  await expect(button("My lines")).toBeVisible({ timeout: 10000 });
  await button(/^You,/).click();
  await expect(page.getByRole("article").first()).toContainText("Moon press");
  await button(/^Under /).first().press("Enter");
  await button("Lock it in").press("Enter");
  await expect(dialog).toContainText("Working sets");
  await button("Back to board").press("Enter");
  await button("Friends").click();
  await expect(page.getByRole("banner")).toContainText("1,000 points");
  await page.getByRole("link", { name: "Rust Ring" }).click();
  await page.getByLabel("New lift").selectOption("lift");
  await button("Add lift").click();
  await expect(page.getByRole("table")).toContainText("Moon press");
  await width();
  await page.getByRole("link", { name: /home$/ }).click();
  await button("Settings").click();
  await button("kg").click();
  await expect(page.getByRole("heading", { name: "Units · kg" })).toBeVisible();
  await page.getByText("How lines work").click();
  await expect(page.getByRole("table")).toContainText("0/11", { timeout: 10000 });
  await width();
  await button("My lines").click();
  await button("3").click();
  await button("Set weekly goal").click();
  await expect(page.getByText("Weekly goal · 3 workouts")).toBeVisible();
  await page.getByRole("combobox", { name: "Exercise" }).selectOption("new");
  await expect(page.getByText(/Needs 3 more sessions/)).toBeVisible();
  await page.getByRole("combobox", { name: "Exercise" }).selectOption("lift");
  await page.getByLabel("Called weight (kg)").fill("50");
  await button("Open Lift line").click();
  await expect(button(/^Under/)).toHaveCount(0);
  await button(/Over.*2×/).press("Enter");
  await button("50 points").press("Enter");
  await button("Lock it in").press("Enter");
  await expect(page.getByRole("banner")).toContainText("950 points");
  await expect(page.getByText("Over · 50 points")).toBeVisible();
  for (const market of ["Session", "Week", "Volume", "Step-up"]) {
    await button(market).click();
    if (market === "Step-up" || market === "Volume") await page.getByRole("combobox", { name: "Exercise" }).selectOption("lift");
    await button("Open " + market + " line").click();
    await expect(page.getByRole("article").filter({ hasText: market }).first()).toBeVisible();
  }
  await expect(page.getByText("Open lines · 5")).toBeVisible();
  await width();
  const data = JSON.stringify({ type: "workout.created", workoutId: "finish", userId: "browser" });
  const signature = createHmac("sha256", "fake-secret").update(data).digest("hex");
  expect((await page.request.post("/api/hevy/webhook", {
    data, headers: { "Hevy-Signature": "sha256=" + signature },
  })).ok()).toBe(true);
  await expect.poll(async () => (await (await page.request.get("/api/live")).json()).calls[0].result).toBe("win");
  await page.reload();
  await button("My lines").click();
  await page.getByRole("article").filter({ hasText: "Lift · Moon press" }).getByRole("button").press("Enter");
  await expect(dialog).toContainText("50 kg × 9 reps");
  await expect(dialog).toContainText("Won · 100 returned");
  await button("Back to My lines").press("Enter");
  await button("Settings").click();
  await button("Pause").click();
  await button("Resume").click();
  await button("Disconnect and delete").click();
  await button("Cancel").press("Enter");
  await button("Disconnect and delete").click();
  await button("Confirm deletion").press("Enter");
  await expect(page.getByRole("link", { name: "Connect Hevy" })).toBeVisible();
  expect((await page.request.get("/api/live")).status()).toBe(401);
  // A fresh connection with only two sessions should never borrow the sample "You".
  await page.getByRole("link", { name: "Connect Hevy" }).click();
  await page.getByRole("checkbox").check();
  await button("Continue to Hevy").click();
  await button(/^You, .*0 open lines/).click();
  await expect(page.getByText(/2 more sessions/)).toBeVisible();
  await expect(button(/^Under /)).toHaveCount(0);
  await button("Friends").click();
  await button(/^Maya Chen,/).click();
  await expect(button(/^Under /).first()).toBeVisible();
  await button("Friends").click();
  await button("Settings").click();
  await button("Disconnect and delete").click();
  await button("Confirm deletion").press("Enter");
  await expect(page.getByRole("link", { name: "Connect Hevy" })).toBeVisible();
  expect(errors).toEqual([]);
});
