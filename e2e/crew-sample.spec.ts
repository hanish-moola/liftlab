import { expect, test, type Page } from "@playwright/test";
import { ODDS, POINTS } from "../src/core/config";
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
  await expect(dialog).toContainText("Under wins with 8 reps or fewer");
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
    .toContainText((POINTS.start + POINTS.stakes[1] * (ODDS.even - 1) - POINTS.stakes[0] - stake).toLocaleString("en-US"));
  await expect(page.getByRole("row", { name: /Pixel Finch.*You/ })).toBeVisible();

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

if (process.env.LIFTLAB_BROWSER === "1") test("live crew owner and invited friend", async ({
  page, browser, context, baseURL, viewport, isMobile, hasTouch,
}, info) => {
  page.setDefaultTimeout(5000);
  const cookie = {
    name: "__Host-liftlab_session", value: process.env["CREW_TEST_" + info.project.name]!,
    url: baseURL!.replace("http:", "https:"), secure: true, httpOnly: true,
  };
  await context.addCookies([cookie]);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/crew");
  await page.getByRole("button", { name: "Create crew" }).press("Enter");
  await page.getByRole("button", { name: "Copy invite link" }).press("Enter");
  await expect(page.getByText("Invite link copied.")).toBeVisible();
  const invite = await page.evaluate(() => navigator.clipboard.readText());
  expect(invite).toMatch(/\/join#[\w-]+$/);
  const preview = page.getByRole("status", { name: "Sharing preview" });
  await expect(preview).toHaveText(/Nothing shared/);
  const lift = page.getByRole("checkbox", { name: "Lift" });
  await lift.press("Space");
  await expect(preview).toContainText("Orbit press at 45 kg");
  const own = page.getByRole("article", { name: /Orbit press/ });
  await expect(own.getByRole("button", { name: /^Under/ })).toHaveCount(0);
  await own.getByRole("button", { name: /^Over/ }).press("Enter");
  await page.getByRole("button", { name: "Lock it in" }).press("Enter");
  await expect(own).toContainText("You · Over");
  await checkWidth(page);

  const guest = await browser.newContext({ viewport, isMobile, hasTouch, reducedMotion: "reduce" });
  try {
    const friend = await guest.newPage();
    friend.setDefaultTimeout(5000);
    await friend.goto(baseURL + "/crew");
    await expect(friend.getByRole("banner")).toContainText("Sample data, not available yet");
    await friend.goto(invite);
    await expect(friend.getByText(/Friend access lasts/)).toBeVisible();
    await friend.getByRole("textbox", { name: "Display name" }).fill("Comet Puff");
    const join = friend.getByRole("button", { name: "Join crew" });
    await join.press("Enter");
    const line = friend.getByRole("article", { name: /Orbit press/ });
    await expect(line).toContainText("left");
    expect(friend.url()).not.toContain("#");
    await expect(line).not.toContainText("Orbit Lark · Over");
    await expect(friend.getByRole("checkbox")).toHaveCount(0);
    await line.getByRole("button", { name: /^Under/ }).press("Enter");
    const dialog = friend.getByRole("dialog");
    await expect(dialog).toContainText("Under wins with 7 reps or fewer");
    await checkWidth(friend);
    await dialog.getByRole("button", { name: "Lock it in" }).press("Enter");
    await expect(line.getByRole("group", { name: "Calls in" })).toBeFocused();
    await expect(line).toContainText("Orbit Lark · Over");
    await expect(friend.getByRole("row", { name: /Comet Puff.*You/ })).toContainText(
      (POINTS.start - POINTS.stakes[0]).toLocaleString("en-US"));
    await line.getByRole("button", { name: /React to/ }).press("Enter");
    await dialog.getByRole("button", { name: reactions.replay }).press("Enter");
    await expect(line).toContainText(reactions.replay);
    await checkWidth(friend);
    const refresh = page.getByRole("button", { name: "Refresh crew" });
    await refresh.press("Enter");
    await expect(own).toContainText(reactions.replay);
    await lift.press("Space");
    await expect(preview).toContainText("Nothing shared");
    await expect(own).toHaveCount(0);
    await friend.reload();
    await expect(friend.getByText(/Nothing shared yet/)).toBeVisible();
    await expect(line).toHaveCount(0);

    await guest.addCookies([cookie]);
    await friend.goto(invite);
    await friend.getByRole("combobox", { name: "Join as" }).selectOption("friend");
    await join.press("Enter");
    const play = friend.getByRole("combobox", { name: "Play as" });
    await expect(play).toHaveValue("friend");
    await play.selectOption("hevy");
    await expect(friend.getByRole("checkbox", { name: "Lift" })).toBeVisible();
    await play.selectOption("friend");
    await expect(friend.getByRole("row", { name: /Comet Puff.*You/ })).toBeVisible();
    await friend.getByRole("button", { name: "Leave crew" }).press("Enter");
    await dialog.getByRole("button", { name: "Confirm leave" }).press("Enter");
    await expect(friend.getByText(/Start an invite-only crew/)).toBeVisible();
    await friend.goto(invite);
    await friend.getByRole("combobox", { name: "Join as" }).selectOption("friend");
    await join.press("Enter");
    await expect(friend.getByRole("row", { name: /Comet Puff.*You/ })).toBeVisible();
    await refresh.press("Enter");
    const remove = page.getByRole("button", { name: /Remove Comet Puff/ });
    await expect(remove).toBeEnabled();
    await remove.press("Enter");
    await page.getByRole("button", { name: "Confirm removal" }).press("Enter");
    await expect(page.getByRole("row", { name: /Comet Puff/ })).toHaveCount(0);
    await expect(page.getByLabel("Invite link", { exact: true })).toHaveCount(0);
    await friend.goto(invite);
    await friend.getByRole("combobox", { name: "Join as" }).selectOption("friend");
    await join.press("Enter");
    await expect(friend.getByRole("main").getByRole("alert")).toContainText("no longer available");
    await friend.goto(baseURL + "/privacy");
    await friend.getByRole("button", { name: "Delete friend account" }).press("Enter");
    const deleted = friend.waitForResponse(response => response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === "/api/auth/friend");
    await friend.getByRole("button", { name: "Confirm friend deletion" }).press("Enter");
    expect((await deleted).status()).toBe(200);
    await expect(friend.getByRole("region", { name: "Friend account" })).toHaveCount(0);
    await expect(friend.getByRole("button", { name: "Delete friend account" })).toHaveCount(0);
    await friend.goto(baseURL + "/crew");
    await expect(friend.getByRole("row", { name: /Orbit Lark.*You/ })).toBeVisible();
    await expect(friend.getByRole("combobox", { name: "Play as" })).toHaveCount(0);

    // Per-crew grants stay isolated across crew switches and reloads.
    await lift.press("Space");
    await expect(preview).toContainText("Orbit press");
    const firstId = new URL(page.url()).searchParams.get("crewId")!;
    await page.getByRole("button", { name: "Create crew" }).press("Enter");
    const crews = page.getByRole("combobox", { name: "Your crews" });
    await expect(crews).toBeEnabled();
    await expect(lift).not.toBeChecked();
    await expect(preview).toContainText("Nothing shared");
    await crews.selectOption(firstId);
    await expect(lift).toBeChecked();
    await expect(preview).toContainText("Orbit press");
    await checkWidth(page);
  } finally {
    await guest.close();
  }
});
