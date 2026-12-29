import { expect, test, type Page } from "@playwright/test";
import { POINTS } from "../src/core/config";
import { reactions } from "../src/components/crew/reactions";
import { sharingOptions } from "../src/sample/crew";

async function checkWidth(page: Page) {
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll("dialog[open]")]
    .every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
}

test("home opens the sample crew and a keyboard call reveals only after confirmation", async ({ page }) => {
  const api: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/")) api.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const link = page.getByRole("link", { name: "Crew" });
  await expect(link).toBeInViewport();
  await link.press("Enter");
  await expect(page).toHaveURL("/crew");
  await expect(page.getByRole("banner")).toContainText("Sample data, not available yet");
  const feed = page.getByRole("region", { name: "Feed" });
  const line = feed.getByRole("article", { name: /Chalk Fox/ });
  await expect(line).toContainText("New line");
  await expect(line).toContainText("left");
  await expect(line).not.toContainText(/Bench Owl|Rep Bot/);
  await expect(feed.getByRole("article", { name: /Bench Owl/ })).toContainText("You · Over");
  const settled = feed.getByRole("article", { name: /Rep Bot/ });
  await expect(settled).toContainText("Settled");
  await expect(settled).toContainText("Winners · You, Bench Owl");
  await expect(settled).toContainText("We had to zoom in.");
  await expect(feed.getByRole("paragraph").filter({ hasText: "Gym Moth" })).toHaveText("Gym Moth Paused");
  await expect(feed.getByText(/Points refunded/)).toHaveText("Rack Cat Void · Points refunded");
  await expect(feed).not.toContainText(/days away|history|notes|absence|working sets|\b(bet|wager|cash|stake|odds|prize)s?\b/i);
  await checkWidth(page);

  await page.getByRole("link", { name: "Feed" }).press("Enter");
  await page.keyboard.press("Tab");
  const over = line.getByRole("button", { name: /^Over / });
  await expect(over).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Call slip");
  await expect(dialog).not.toContainText(/Bench Owl|Rep Bot/);
  await page.keyboard.press("Escape");
  await expect(over).toBeFocused();
  await expect(line).not.toContainText(/Bench Owl|Rep Bot/);
  await page.keyboard.press("Tab");
  await expect(line.getByRole("button", { name: /^Under / })).toBeFocused();
  await page.keyboard.press("Enter");
  const stake = POINTS.stakes[1];
  await dialog.getByRole("button", { name: `${stake} points` }).press("Enter");
  await checkWidth(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await dialog.getByRole("button", { name: "Lock it in" }).press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(line).toContainText("Calls in");
  await expect(line.getByRole("group", { name: "Calls in" })).toBeFocused();
  await expect(line).toContainText(`Rep Bot · ${reactions.math}`);
  for (const call of ["You · Under", "Bench Owl · Over", "Rep Bot · Under"]) {
    await expect(line.getByText(call)).toBeVisible();
  }
  await expect(line.getByRole("button", { name: /^(Under|Over) / })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Standings" }).getByRole("row").filter({ hasText: "You" }))
    .toContainText((POINTS.start - stake).toLocaleString("en-US"));

  await page.keyboard.press("Tab");
  const react = line.getByRole("button", { name: /React to/ });
  await expect(react).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveAccessibleName("React to the call");
  await expect(dialog.getByRole("button")).toHaveCount(Object.keys(reactions).length + 1);
  await expect(page.locator('textarea, input[type="text"], [contenteditable]')).toHaveCount(0);
  await checkWidth(page);
  await dialog.getByRole("button", { name: reactions.bold }).press("Enter");
  await expect(line.getByRole("status")).toHaveText(`You · ${reactions.bold}`);
  await expect(line.getByRole("button", { name: /Change reaction/ })).toBeFocused();
  await expect(settled).not.toContainText(reactions.bold);
  await checkWidth(page);
  expect(api).toEqual([]);
});

test("app shell opens Crew and only opted-in items appear in preview and feed", async ({ page }) => {
  await page.goto("/ring");
  await page.getByRole("link", { name: "Crew" }).click();
  await expect(page).toHaveURL("/crew");
  await page.getByRole("link", { name: "Sharing" }).click();
  const preview = page.getByRole("status", { name: "Sharing preview" });
  const shared = page.getByRole("article", { name: "Your shared items" });
  await expect(preview).toContainText("Nothing shared.");
  await expect(shared).toHaveCount(0);
  for (const option of sharingOptions) {
    const toggle = page.getByRole("checkbox", { name: option.label, exact: true });
    await expect(toggle).not.toBeChecked();
    await toggle.press("Space");
    await expect(preview).toContainText(option.detail);
    await expect(shared).toContainText(option.detail);
  }
  await checkWidth(page);
  for (const option of sharingOptions) {
    await page.getByRole("checkbox", { name: option.label, exact: true }).click();
    await expect(preview).not.toContainText(option.detail);
    await expect(shared.getByText(option.detail, { exact: false })).toHaveCount(0);
  }
  await expect(shared).toHaveCount(0);
  await expect(preview).toContainText("Nothing shared.");
  await page.getByRole("link", { name: "Friends" }).click();
  await expect(page).toHaveURL("/");
});
