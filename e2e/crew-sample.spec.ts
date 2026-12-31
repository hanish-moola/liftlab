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
  const link = page.getByRole("link", { name: "Circle", exact: true });
  await expect(link).toBeInViewport();
  await link.press("Enter");
  await expect(page).toHaveURL("/crew");
  await expect(page.getByRole("banner")).toContainText("Sample data, not available yet");
  const feed = page.getByRole("region", { name: "Feed" });
  const line = feed.getByRole("article", { name: /Chalk Fox/ });
  await expect(line).toContainText("New mark");
  await expect(line).toContainText("left");
  await expect(line).not.toContainText(/Bench Owl|Rep Bot/);
  await expect(feed.getByRole("article", { name: /Bench Owl/ })).toContainText("You · More");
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
  const over = line.getByRole("button", { name: /^More / });
  await expect(over).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Call slip");
  await expect(dialog).not.toContainText(/Bench Owl|Rep Bot/);
  await page.keyboard.press("Escape");
  await expect(over).toBeFocused();
  await expect(line).not.toContainText(/Bench Owl|Rep Bot/);
  await page.keyboard.press("Tab");
  await expect(line.getByRole("button", { name: /^Fewer / })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("Fewer wins with 8 reps or fewer");
  const stake = POINTS.stakes[1];
  await dialog.getByRole("button", { name: `${stake} points` }).press("Enter");
  await checkWidth(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await dialog.getByRole("button", { name: "Lock it in" }).press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(line).toContainText("Calls in");
  await expect(line.getByRole("group", { name: "Calls in" })).toBeFocused();
  await expect(line).toContainText(`Rep Bot · ${reactions.math}`);
  for (const call of ["You · Fewer", "Bench Owl · More", "Rep Bot · Fewer"]) {
    await expect(line.getByText(call)).toBeVisible();
  }
  await expect(line.getByRole("button", { name: /^(Fewer|More) / })).toHaveCount(0);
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

test("Circle slips reopen with a fresh stake independently of queued close events", async ({ page }) => {
  await page.goto("/crew");
  // Reproduce the window before the browser delivers close, regardless of frame timing.
  await page.evaluate(() => document.addEventListener("close", event => event.stopImmediatePropagation(), true));
  const card = page.getByRole("article", { name: /Chalk Fox/ });
  const more = card.getByRole("button", { name: /^More / });
  const dialog = page.getByRole("dialog");
  await more.press("Enter");
  for (const action of ["Escape", "Dismiss", "Backdrop"]) {
    await dialog.getByRole("button", { name: POINTS.stakes[1] + " points" }).press("Enter");
    if (action === "Escape") await page.keyboard.press("Escape");
    else if (action === "Dismiss") await dialog.getByRole("button", { name: "Dismiss" }).press("Enter");
    else await dialog.dispatchEvent("click");
    await expect(more).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveAccessibleName("Call slip");
    await expect(dialog.getByRole("button", { name: POINTS.stakes[0] + " points" })).toHaveAttribute("aria-pressed", "true");
  }
});

test("app shell opens Crew and only opted-in items appear in preview and feed", async ({ page }) => {
  await page.goto("/ring");
  await page.getByRole("link", { name: "Circle", exact: true }).click();
  await expect(page).toHaveURL("/crew");
  await page.getByRole("link", { name: "Sharing" }).click();
  const preview = page.getByRole("status", { name: "Sharing preview" });
  const shared = page.getByRole("article", { name: "Your shared items" });
  await expect(preview).toContainText("Nothing shared.");
  await expect(shared).toHaveCount(0);
  for (const option of sharingOptions) {
    const toggle = page.getByRole("checkbox", { name: option.key === "ring" ? "Rotation" : option.label, exact: true });
    await expect(toggle).not.toBeChecked();
    await toggle.press("Space");
    await expect(preview).toContainText(option.detail);
    await expect(shared).toContainText(option.detail);
  }
  await checkWidth(page);
  for (const option of sharingOptions) {
    await page.getByRole("checkbox", { name: option.key === "ring" ? "Rotation" : option.label, exact: true }).click();
    await expect(preview).not.toContainText(option.detail);
    await expect(shared.getByText(option.detail, { exact: false })).toHaveCount(0);
  }
  await expect(shared).toHaveCount(0);
  await expect(preview).toContainText("Nothing shared.");
  await page.getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL("/");
});

test("the privacy notice says what an empty crew leaves behind", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByText(/^After the last member leaves or deletes their account/))
    .toContainText("replace the invite hash with a random, invalidated invite value");
  await expect(page.getByRole("article")).not.toContainText(/hash of an invite stay|invite hashes remain/);
  await expect(page.getByRole("article")).toContainText("Signed-out joins share one counter.");
  await expect(page.getByRole("article")).toContainText("Deleting either account removes its Circle request counters.");
  await expect(page.getByRole("article")).toContainText("We keep your sharing history, points and calls until account deletion.");
  await checkWidth(page);
});

if (process.env.LIFTLAB_BROWSER === "1") test("live crew owner and invited friend", async ({
  page, browser, context, baseURL, viewport, isMobile, hasTouch,
}, info) => {
  test.setTimeout(60_000);
  page.setDefaultTimeout(5000);
  const cookie = {
    name: "__Host-liftlab_session", value: process.env["CREW_TEST_" + info.project.name]!,
    url: baseURL!.replace("http:", "https:"), secure: true, httpOnly: true,
  };
  await context.addCookies([cookie]);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const crewPage = await page.goto("/crew");
  await page.getByRole("button", { name: "Create circle" }).press("Enter");
  const members = page.getByRole("region", { name: /^Members/ });
  const announced = page.getByText("New invite link ready.");
  await expect(members).toBeFocused();
  await expect(announced).toHaveRole("status");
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
  await expect(own.getByRole("button", { name: /^Fewer/ })).toHaveCount(0);
  await own.getByRole("button", { name: /^I’ll beat it · More/ }).press("Enter");
  await page.getByRole("button", { name: "Lock it in" }).press("Enter");
  await expect(own).toContainText("You · More");
  await checkWidth(page);

  const guest = await browser.newContext({ viewport, isMobile, hasTouch, reducedMotion: "reduce" });
  try {
    const friend = await guest.newPage();
    friend.setDefaultTimeout(5000);
    await friend.goto(baseURL + "/crew");
    await expect(friend.getByRole("banner")).toContainText("Sample data, not available yet");
    const joinPage = await friend.goto(invite);
    expect(joinPage!.request().url()).not.toContain(new URL(invite).hash.slice(1));
    await expect(friend.getByText(/Friend access lasts/)).toBeVisible();
    await friend.getByRole("textbox", { name: "Display name" }).fill("Comet Puff");
    const join = friend.getByRole("button", { name: "Join circle" });
    // Hevy connects in another tab after this one loaded signed out.
    await guest.addCookies([cookie]);
    const conflict = friend.waitForResponse(response => response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/crew");
    await join.press("Enter");
    const refused = await conflict;
    expect(refused.request().postDataJSON()).toMatchObject({ action: "join", newFriend: true, displayName: "Comet Puff" });
    expect(refused.status()).toBe(409);
    expect(refused.headers()["set-cookie"]).toBeUndefined();
    const alert = friend.getByRole("main").getByRole("alert");
    await expect(alert).toHaveText("Your sign-in changed. Reload to check who will join.");
    await expect(join).toBeFocused();
    await expect(friend).toHaveURL(invite);
    await friend.reload();
    const account = friend.getByRole("combobox", { name: "Join as" });
    await expect(account.getByRole("option")).toHaveCount(1);
    await expect(account).toHaveValue("hevy");
    await expect(account).toHaveText("Hevy · Orbit Lark");
    await checkWidth(friend);

    // Both viewport fixtures have the same display name but separate Hevy accounts.
    const other = process.env[info.project.name === "phone" ? "CREW_TEST_desktop" : "CREW_TEST_phone"]!;
    await guest.addCookies([{ ...cookie, value: other }]);
    const swap = friend.waitForResponse(response => response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/crew");
    await join.press("Enter");
    const stale = await swap;
    expect(stale.status()).toBe(409);
    expect(stale.request().postData()).not.toContain(cookie.value);
    expect(stale.headers()["set-cookie"]).toBeUndefined();
    await expect(alert).toHaveText("Your sign-in changed. Reload to check who will join.");
    await expect(friend).toHaveURL(invite);
    await expect(join).toBeFocused();
    for (const response of [crewPage!, joinPage!, refused, stale]) {
      const headers = response.headers();
      expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["referrer-policy"]).toBe("same-origin");
      expect(headers["permissions-policy"]).toContain("camera=()");
      expect(headers["x-powered-by"]).toBeUndefined();
      expect(headers["cache-control"]).toContain("no-store");
    }
    await guest.clearCookies();
    await friend.reload();
    await friend.getByRole("textbox", { name: "Display name" }).fill("Comet Puff");
    await join.press("Enter");
    const line = friend.getByRole("article", { name: /Orbit press/ });
    await expect(line).toContainText("left");
    expect(friend.url()).not.toContain("#");
    await expect(line).not.toContainText("Orbit Lark · More");
    await expect(friend.getByRole("checkbox")).toHaveCount(0);
    await line.getByRole("button", { name: /^Fewer/ }).press("Enter");
    const dialog = friend.getByRole("dialog");
    await expect(dialog).toContainText("Fewer wins with 7 reps or fewer");
    await checkWidth(friend);
    await dialog.getByRole("button", { name: "Lock it in" }).press("Enter");
    await expect(line.getByRole("group", { name: "Calls in" })).toBeFocused();
    await expect(line).toContainText("Orbit Lark · More");
    await expect(friend.getByRole("row", { name: /Comet Puff.*You/ })).toContainText(
      (POINTS.start - POINTS.stakes[0]).toLocaleString("en-US"));
    await line.getByRole("button", { name: /React to/ }).press("Enter");
    await dialog.getByRole("button", { name: reactions.replay }).press("Enter");
    await expect(line).toContainText(reactions.replay);
    await checkWidth(friend);
    const refresh = page.getByRole("button", { name: "Refresh circle" });
    await refresh.press("Enter");
    await expect(own).toContainText(reactions.replay);
    await expect(refresh).toBeFocused();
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
    await friend.getByRole("button", { name: "Leave circle" }).press("Enter");
    await dialog.getByRole("button", { name: "Confirm leave" }).press("Enter");
    await expect(friend.getByText(/Start an invite-only circle/)).toBeVisible();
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
    await expect(members).toBeFocused();
    const link = page.getByLabel("Invite link", { exact: true });
    await expect(link).toHaveCount(0);
    await expect(announced).toHaveCount(0);
    const generate = page.getByRole("button", { name: "Generate new invite link" });
    await generate.press("Enter");
    await expect(announced).toBeAttached();
    await expect(link).not.toHaveValue(invite);
    await expect(generate).toBeFocused();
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
    // Start with A in the router. Creating B must not leave it there.
    await page.reload();
    await expect(lift).toBeChecked();
    await page.getByRole("button", { name: "Create circle" }).press("Enter");
    const crews = page.getByRole("combobox", { name: "Your circles" });
    await expect(link).toBeVisible();
    await expect(members).toBeFocused();
    await expect(crews).not.toHaveValue(firstId);
    const secondId = await crews.inputValue();
    await expect(page).toHaveURL(url => url.searchParams.get("crewId") === secondId);
    await expect(lift).not.toBeChecked();
    await expect(preview).toContainText("Nothing shared");

    async function expectFirst() {
      await expect(page).toHaveURL(url => url.searchParams.get("crewId") === firstId);
      await expect(crews).toHaveValue(firstId);
      await expect(lift).toBeChecked();
      await expect(preview).toContainText("Orbit press");
    }
    await crews.selectOption(firstId);
    await expectFirst();
    await checkWidth(page);

    // Back must agree with the URL too, including to a section link.
    await page.getByRole("link", { name: "Members" }).press("Enter");
    await page.getByRole("link", { name: "Standings" }).press("Enter");
    await crews.selectOption(secondId);
    await expect(lift).not.toBeChecked();
    await page.goBack();
    await expectFirst();

    // Sharing acts on A and leaves B alone.
    const shared = page.waitForRequest(request => request.method() === "POST");
    await lift.press("Space");
    expect((await shared).postDataJSON()).toMatchObject({ action: "share", enabled: false, crewId: firstId });
    await expect(preview).toContainText("Nothing shared");
    await page.reload();
    await expect(crews).toHaveValue(firstId);
    await expect(lift).not.toBeChecked();
  } finally {
    await guest.close();
  }
});
