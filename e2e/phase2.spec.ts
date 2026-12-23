import { expect, test as base, type Locator, type Page } from "@playwright/test";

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
    expect(errors).toEqual([]);
  },
});

async function checkScreen(page: Page) {
  await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow, "horizontal overflow in pixels").toBeLessThanOrEqual(0);
}

async function press(button: Locator) {
  if (test.info().project.use.hasTouch) await button.tap();
  else await button.click();
}

async function replayPress(button: Locator) {
  await press(button);
  // Replay ignores pointer activations within 400 ms, including across games.
  await button.page().waitForTimeout(410);
}

async function playTen(page: Page, input: "pointer" | "keyboard") {
  async function activate(button: Locator) {
    if (input === "keyboard") {
      await expect(button).toBeFocused();
      await page.keyboard.press("Enter");
    } else {
      await replayPress(button);
    }
  }

  // The steady sample has one workout per training date.
  const dates: string[] = [];
  for (let round = 1; round <= 10; round++) {
    await expect(page.getByText(`Round ${round} of 10`, { exact: true })).toBeVisible();
    dates.push(await page.getByText(/^Replay · /).innerText());
    await checkScreen(page);
    const under = round % 2 === 0;
    if (under && input === "keyboard") await page.keyboard.press("Tab");
    await activate(page.getByRole("button", { name: under ? /^Under/i : /^Over/i }));
    await expect(page.getByText(under ? "You called under" : "You called over")).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Working sets/i })).toBeVisible();
    await checkScreen(page);
    await activate(page.getByRole("button", { name: round === 10 ? "See scorecard" : "Next round" }));
  }
  await expect(page.getByRole("heading", { name: "Replay scorecard" })).toBeVisible();
  await expect(page.getByRole("article").getByRole("listitem")).toHaveCount(10);
  await checkScreen(page);
  return dates;
}

test("sample Replay, another ten and Rust Ring comeback", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const start = page.getByRole("link", { name: "Try with sample data" });
  await expect(start).toBeVisible();
  await expect(start).toBeInViewport({ ratio: 1 });
  await checkScreen(page);
  await start.click();
  await expect(page).toHaveURL("/replay");
  const first = await playTen(page, "pointer");
  await replayPress(page.getByRole("button", { name: "Another 10" }));
  const second = await playTen(page, "pointer");
  expect(second.filter(date => first.includes(date)), "repeated workout dates").toEqual([]);
  await page.getByRole("link", { name: "See Rust Ring" }).click();
  await expect(page).toHaveURL("/ring");
  await expect(page.getByRole("table", { name: "Weekly projection" })).toBeVisible();
  await checkScreen(page);
  await page.reload(); // Also exercise hydration of the server-rendered ring.
  const preview = page.getByRole("button", { name: "Preview a comeback", exact: true });
  const previewText = /Preview · .+ value \d+ → 10/;
  await preview.click();
  await expect(page.getByRole("status")).toHaveText(previewText);
  await checkScreen(page);
  await page.getByRole("button", { name: "End preview" }).click();
  await expect(page.getByText(previewText)).toBeHidden();
  await expect(preview).toBeVisible();
});

test("ten rounds by keyboard alone", async ({ page }) => {
  await page.goto("/replay");
  await page.keyboard.press("Tab"); // Home link
  await page.keyboard.press("Tab"); // First call
  await playTen(page, "keyboard");
});

test("reduced motion reveals immediately and a fast second press cannot skip it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/replay");
  await press(page.getByRole("button", { name: /^Over/i }));
  await press(page.getByRole("button", { name: "Next round" }));
  expect(await page.getByText("You called over").isVisible()).toBe(true);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(page.getByText("Round 1 of 10", { exact: true })).toBeVisible();
  await checkScreen(page);
});
