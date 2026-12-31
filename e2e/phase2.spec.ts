import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { APP_NAME } from "../src/config/app";
import { APP_TAGLINE } from "../src/components/copy";
import { makeFriends } from "../src/app/board/data";

const test = base.extend({
  page: async ({ page }, runTest) => {
    const errors: string[] = [];
    page.on("console", message => {
      if (message.type() === "error" || (message.type() === "warning" && /hydrat/i.test(message.text()))) {
        errors.push(message.text());
      }
    });
    page.on("pageerror", error => errors.push(error.message));
    await runTest(page);
    expect(errors, "console errors, hydration warnings and page errors").toEqual([]);
  },
});

async function checkScreen(page: Page) {
  const dialog = page.getByRole("dialog");
  const surface = await dialog.count() ? dialog : page.getByRole("main");
  await expect(surface.getByText("Sample data · Made-up friends and workouts", { exact: true }).filter({ visible: true })).toBeVisible();
  await checkWidth(page);
}

async function checkWidth(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const dialog = document.querySelector("dialog[open]");
    return Math.max(root.scrollWidth - root.clientWidth, dialog ? dialog.scrollWidth - dialog.clientWidth : 0);
  });
  expect(overflow, "horizontal overflow in pixels").toBeLessThanOrEqual(0);
}

type Input = "pointer" | "keyboard" | "reduced";

async function press(button: Locator, input: Input) {
  const page = button.page();
  await expect(button).toBeVisible();
  if (input === "keyboard") {
    // Follow the real tab order, including focus restoration after closing a slip.
    for (let i = 0; i < 32 && !await button.evaluate(el => el === document.activeElement); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
  } else if (test.info().project.use.hasTouch) {
    await button.tap();
  } else {
    await button.click();
  }
}

async function playTen(page: Page, input: Input, solo = false) {
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  const friends = page.getByRole("group", { name: "Practice rounds" }).getByRole("button");
  const dialog = page.getByRole("dialog");
  await checkScreen(page);
  await expect(friends.first()).toHaveAccessibleName(/^You, .*10 open marks/);
  await press(friends.nth(solo ? 0 : 1), input);
  await checkScreen(page);
  let correct = 0;
  for (let i = 0; i < 10; i++) {
    if (!solo && i === 7) {
      await press(button("Friends"), input);
      await checkScreen(page);
      await expect(friends.nth(1)).toHaveAccessibleName(/0 open marks/);
      await press(friends.nth(2), input);
    }
    const side = i % 2 ? /^Fewer / : /^More /;
    await press(button(side).first(), input);
    await expect(dialog).toHaveAccessibleName("Call slip");
    if (input !== "keyboard") {
      if (i === 0) {
        // Simulate a second tap landing on the newly opened slip.
        await page.clock.fastForward(100);
        await press(button("Lock it in"), input);
        await expect(dialog).toHaveAccessibleName("Call slip");
        await page.clock.fastForward(400);
      } else {
        await page.clock.fastForward(400);
      }
    }
    const points = dialog.getByRole("group", { name: "Points to call" });
    await expect(points.getByRole("button")).toHaveCount(3);
    if (i === 0) {
      await press(points.getByRole("button", { name: "50 points" }), input);
      await expect(dialog.locator("strong[aria-live]")).toHaveText("100 points");
    }
    await checkScreen(page);
    await press(button("Lock it in"), input);
    await expect(dialog).toHaveAccessibleName(/^(Beaten\.|You (won|lost))$/);
    const celebrated = await page.getByRole("dialog", { name: "Beaten.", exact: true }).isVisible();
    if (celebrated) {
      await expect(dialog.getByRole("heading", { name: "Beaten." })).toBeFocused();
      await expect(dialog).toContainText("Sample practice");
      await checkWidth(page);
      if (input !== "keyboard") {
        // A second tap after locking must not dismiss the win.
        await page.clock.fastForward(100);
        await press(button("Done"), input);
        await expect(dialog).toHaveAccessibleName("Beaten.");
        await page.clock.fastForward(400);
      }
      await press(button("Done"), input);
    }
    await expect(dialog).toHaveAccessibleName(/^You (won|lost)$/);
    await expect(dialog.getByRole("heading", { name: "Working sets" })).toBeVisible();
    const won = await dialog.getByRole("heading", { name: "You won" }).isVisible();
    expect(celebrated).toBe(solo && i % 2 === 0 && won);
    if (won) correct++;
    if (i === 0) {
      await expect(dialog.getByText(won ? "+50 points" : "-50 points", { exact: true })).toBeVisible();
    }
    if (input === "reduced") {
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      if (!i) {
        await press(button("Back to board"), input);
        await expect(dialog.getByText("Actual")).toBeVisible();
      }
    }
    await checkScreen(page);
    if (input !== "keyboard") await page.clock.fastForward(400);
    await press(button(i === 9 ? "See scorecard" : "Back to board"), input);
    if (i !== 9) {
      await expect(page.locator("dialog")).toHaveCount(0);
      if (i === 0 && !solo) {
        await expect(page.getByRole("banner")).toContainText(won ? "1,050 points" : "950 points");
        // Only this call counts. Our win is the sample friend's loss.
        await expect(page.getByRole("main")).toContainText(won ? "0W – 1L vs you" : "1W – 0L vs you");
      }
      await checkScreen(page);
    }
  }
  await expect(dialog).toHaveAccessibleName("Scorecard");
  await expect(dialog.getByRole("listitem")).toHaveCount(10);
  await expect(dialog.getByText("You " + correct, { exact: true })).toBeVisible();
  await expect(dialog.getByText("Mark-maker " + (10 - correct), { exact: true })).toBeVisible();
  await checkScreen(page);
}

for (const input of ["pointer", "keyboard", "reduced"] as const) {
  test("ten friend calls and scorecard by " + input, async ({ page }) => {
    test.setTimeout(90_000);
    if (input === "reduced") await page.emulateMedia({ reducedMotion: "reduce" });
    if (input !== "keyboard") {
      await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
    }
    await page.goto("/");
    if (input !== "keyboard") await page.clock.pauseAt(new Date("2026-01-01T13:00:00Z"));
    await playTen(page, input);
    const dialog = page.getByRole("dialog");
    const button = (name: string) => dialog.getByRole("button", { name, exact: true });
    await expect(button("Save image")).toHaveCount(0);
    await press(button("Preview scorecard image"), input);
    await expect(dialog).toHaveAccessibleName("Scorecard preview");
    await expect(dialog.getByRole("img")).toHaveJSProperty("naturalWidth", 960);
    expect(await dialog.getByRole("img").getAttribute("alt")).toContain(APP_NAME);
    await checkScreen(page);
    const download = page.waitForEvent("download");
    await press(button("Save image"), input);
    expect((await download).suggestedFilename()).toBe("scorecard.png");
    if (input === "keyboard") await page.keyboard.press("Escape");
    else await press(button("Back to scorecard"), input);
    await expect(dialog).toHaveAccessibleName("Scorecard");
    await press(button("Back to board"), input);
    await expect(dialog).toHaveCount(0);
    if (input === "pointer") {
      await press(page.getByRole("button", { name: "Friends" }), input);
      await playTen(page, input, true);
      await expect(dialog.getByRole("listitem").filter({ hasText: /You ·/ })).toHaveCount(10);
      await page.reload();
      await expect(page.getByRole("banner")).toContainText("1,000 points");
      await expect(page.getByRole("button", { name: /^You, .*10 open marks/ })).toBeVisible();
    }
  });
}

test("a practice win is announced once at 320px, and a miss stays quiet", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await checkScreen(page);
  await expect(page.getByRole("heading", { name: /^This week · Sample/i })).toBeVisible();
  await expect(page.getByText(/beats it\. More pays the same\./)).toBeVisible();
  const lines = makeFriends()[0]!.lines;
  const cards = page.getByRole("article");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "I’ll beat it", exact: true }).press("Enter");
  await expect(dialog).toHaveAccessibleName("Call slip");
  await expect(dialog).toContainText("Return if you win");
  await page.keyboard.press("Escape");
  const firstLift = cards.nth(lines.findIndex(line => line.unit === "reps"));
  await expect(firstLift.getByRole("button", { name: /^More / })).toBeFocused();

  for (const winner of ["over", "under"] as const) {
    const index = lines.findIndex(line => line.winner === winner);
    expect(index).toBeGreaterThanOrEqual(0);
    const card = cards.nth(index);
    await card.getByRole("button", { name: /^More / }).press("Enter");
    await dialog.getByRole("button", { name: "Lock it in" }).press("Enter");
    if (winner === "over") {
      await expect(dialog).toHaveAccessibleName("Beaten.");
      await expect(dialog.getByRole("heading")).toBeFocused();
      await expect(dialog).toContainText(lines[index]!.actual.toLocaleString("en-US"));
      await checkWidth(page);
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await checkWidth(page);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      await page.keyboard.press("Escape");
    }
    const result = winner === "over" ? "You won" : "You lost";
    await expect(dialog).toHaveAccessibleName(result);
    await dialog.getByRole("button", { name: "Back to board" }).press("Enter");
    const receipt = card.getByRole("button", { name: /^Settled/ });
    await expect(receipt).toBeFocused();
    await receipt.press("Enter");
    await expect(dialog).toHaveAccessibleName(result);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).toHaveCount(0);
    await expect(receipt).toBeFocused();
  }
});

test("legacy routes, filters and Journal rotation comeback", async ({ page }) => {
  for (const route of ["/board", "/replay"]) {
    await page.goto(route);
    await expect(page).toHaveURL("/");
    await checkScreen(page);
  }
  await press(page.getByRole("button", { name: /^You,/ }), "pointer");
  await press(page.getByRole("button", { name: "Squat", exact: true }), "pointer");
  await expect(page.getByRole("article").first()).toContainText("Squat volume");
  await expect(page.getByRole("article").filter({ hasNotText: /Squat/ })).toHaveCount(0);
  await press(page.getByRole("button", { name: "Friends" }), "pointer");
  const ring = page.getByRole("link", { name: "Journal" });
  await expect(ring).toBeInViewport({ ratio: 1 });
  await press(ring, "pointer");
  await expect(page).toHaveURL("/ring");
  await page.getByRole("link", { name: "Lifts", exact: true }).click();
  await expect(page.getByRole("list", { name: "Weekly projection" })).toBeVisible();
  await checkWidth(page);
  await page.reload();
  const preview = page.getByRole("button", { name: "Preview a comeback", exact: true });
  const previewText = /Preview · .+ value \d+ → 10/;
  await preview.click();
  await expect(page.getByRole("status")).toHaveText(previewText);
  await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
  await checkWidth(page);
  await page.getByRole("button", { name: "End preview" }).click();
  await expect(page.getByText(previewText)).toBeHidden();
  await expect(preview).toBeVisible();
});

test("sample journal drills into sessions, lift stats and a local swap", async ({ page }) => {
  await page.goto("/ring");
  await expect(page.getByRole("heading", { name: /^Week of/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Bench press/ }).first().press("Enter");
  await expect(page.getByText("Warm-up", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Bench press/ }).press("Enter");
  await expect(page).toHaveTitle(`Bench press · ${APP_NAME}`);
  await expect(page.getByRole("banner")).toContainText("Sample data");
  await expect(page.getByRole("heading", { name: "Bench press" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Estimated max in lb/ })).toBeVisible();
  await checkWidth(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("21–40 of 108")).toBeVisible();
  await page.getByRole("link", { name: "← Lifts" }).click();
  await expect(page).toHaveTitle(`Journal · ${APP_NAME}`);
  await page.getByLabel("Replace").selectOption("sample-bench");
  await page.getByRole("button", { name: "Swap lift" }).click();
  const rotation = page.getByRole("list", { name: "Weekly projection" });
  await expect(rotation).toContainText("Cable row");
  await page.getByLabel("Replace").selectOption("sample-row");
  await page.getByRole("button", { name: "Swap lift" }).click();
  await expect(page.getByText(/Reload to reset the sample/)).toBeVisible();
  await rotation.getByRole("link", { name: "Cable row" }).click();
  await expect(page.getByText("In your rotation")).toBeVisible();
  await checkWidth(page);
});

test("sample play needs neither configuration nor a live read", async ({ page }) => {
  const live: string[] = [];
  page.on("request", r => { if (r.url().includes("/api/live")) live.push(r.url()); });
  await page.goto("/");
  await expect(page).toHaveTitle(`Today · ${APP_NAME}`);
  await expect(page.getByRole("banner")).toContainText(APP_NAME);
  await expect(page.getByText(APP_TAGLINE, { exact: true })).toBeVisible();
  expect(await page.locator('meta[name="description"]').getAttribute("content")).toContain(APP_TAGLINE);
  await expect(page.locator('link[rel="icon"][href^="/icon.svg"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Connect Hevy · Unavailable" })).toBeDisabled();
  await page.getByRole("button", { name: /^You,/ }).click();
  const card = page.getByRole("article").first();
  const context = `${await card.getByRole("heading").innerText()}, ${await card.locator("span").first().innerText()}`;
  for (const side of ["More", "Fewer"]) {
    await expect(card.getByRole("button", { name: new RegExp("^" + side) })).toHaveAccessibleName(
      new RegExp(context + ", 2×$"));
  }
  await card.getByRole("button", { name: /^Fewer / }).press("Enter");
  await page.getByRole("button", { name: "Lock it in" }).press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Working sets");
  await page.getByRole("button", { name: "Back to board" }).press("Enter");
  await expect(card.getByRole("button")).toHaveAccessibleName(new RegExp("^Settled .*" + context + "$"));
  expect(live).toEqual([]);
});

// Chromium logs the intentional HTTP 400 as a console error.
base("a rejected OAuth callback keeps its query out of the return request", async ({ page }) => {
  const callback = await page.goto("/api/auth/callback?code=unused&state=expired");
  expect(callback!.status()).toBe(400);
  expect(callback!.headers()["referrer-policy"]).toBe("no-referrer");
  const home = page.waitForRequest(request => request.isNavigationRequest() && new URL(request.url()).pathname === "/");
  await page.getByRole("link", { name: "Back home" }).click();
  expect((await home).headers().referer).toBeUndefined();
});

test("privacy is public and the board and notice have protective headers", async ({ page }) => {
  const home = await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).press("Enter");
  await expect(page).toHaveURL("/privacy");
  await expect(page.getByRole("heading", { name: "Privacy", exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Confirm deletion");
  await expect(page.getByRole("main")).toContainText("keyed digest");
  await expect(page.getByRole("main")).toContainText("shared Hevy request counter");
  await expect(page.getByRole("main")).toContainText("expired for at least 72 hours");
  await expect(page.getByRole("main")).toContainText("at least seven days after the first");
  await expect(page.getByRole("main")).toContainText("operator can access the database");
  await expect(page.getByRole("main")).toContainText("logs or backups");
  await checkWidth(page);
  for (const headers of [home!.headers(), (await page.request.get("/privacy")).headers()]) {
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("same-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["x-powered-by"]).toBeUndefined();
  }
});

test("four tabs and device appearance work before connecting at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  const current = nav.locator('[aria-current="page"]');
  const tab = (name: string) => nav.getByRole("link", { name });
  const appearance = page.getByRole("group", { name: "Appearance" });
  const choose = (name: string) => appearance.getByRole("button", { name });
  const root = page.locator("html");
  const dark = "rgb(15, 15, 14)";
  const light = "rgb(246, 243, 238)";
  await expect(root).toHaveCSS("background-color", dark);
  await expect(current).toHaveText("Today");
  await tab("You").click();
  await expect(page).toHaveTitle(`You · ${APP_NAME}`);
  await expect(choose("System")).toHaveAttribute("aria-pressed", "true");
  await choose("Light").click();
  await expect(root).toHaveCSS("background-color", light);
  await page.reload();
  await expect(choose("Light")).toHaveAttribute("aria-pressed", "true");
  await expect(root).toHaveCSS("background-color", light);
  await choose("Dark").click();
  await page.emulateMedia({ colorScheme: "light" });
  for (const name of ["Journal", "Circle", "Today", "You"]) {
    await tab(name).click();
    await expect(current).toHaveText(name);
    await expect(root).toHaveCSS("background-color", dark);
    await checkWidth(page);
    const small = await page.locator("a, button, summary, select, input").evaluateAll(controls =>
      controls.filter(el => {
        const target = el.closest("label") ?? el;
        const { width, height } = target.getBoundingClientRect();
        return width && height && (width < 44 || height < 44);
      }).map(el => el.textContent));
    expect(small).toEqual([]);
  }
  await choose("System").click();
  await expect(root).toHaveCSS("background-color", light);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveCSS("background-color", dark);
  for (const [url, tab] of [["/privacy", "You"], ["/join", "Circle"], ["/connect", "You"]] as const) {
    await page.goto(url);
    await expect(current).toHaveText(tab);
    await checkWidth(page);
  }
  await expect(page.getByRole("status")).toContainText("Unavailable");
  await expect(page.getByRole("button", { name: "Continue to Hevy" })).toHaveCount(0);
});
