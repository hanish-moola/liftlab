import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import RootLayout, { viewport } from "../app/layout";
import { APP_NAME } from "../config/app";
import { AppShell } from "./AppShell";
import { Button } from "./Button";
import { SAFETY_NOTICE } from "./copy";
import { FlipNumber } from "./FlipNumber";
import { initializeAppearance, setTheme, storageKey } from "./theme";
import { SampleBadge } from "./SampleBadge";

vi.mock("next/font/local", () => ({ default: () => ({ variable: "jost" }) }));

function css(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function luminance(hex: string) {
  const linear = (start: number) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

test.each(["light", "dark"])("%s text and inverted controls meet AA contrast", theme => {
  const globals = css("../app/globals.css");
  function luminanceOf(token: string) {
    const hex = globals.match(new RegExp(`--${theme}-${token}: (#[0-9a-f]{6});`))?.[1];
    expect(hex).toBeDefined();
    return luminance(hex!);
  }
  const paper = luminanceOf("paper");
  for (const token of ["ink", "muted", "rust"]) {
    const foreground = luminanceOf(token);
    const ratio = (Math.max(foreground, paper) + .05) / (Math.min(foreground, paper) + .05);
    expect(ratio, token).toBeGreaterThanOrEqual(4.5);
  }
});

test.each(["Today", "Journal", "Circle", "You"] as const)("the shell marks only %s as current", active => {
  const html = renderToStaticMarkup(createElement(AppShell, { active }));
  const nav = html.slice(html.indexOf("<nav"));
  expect(nav.match(/aria-current="page"/g)).toHaveLength(1);
  expect(nav).toMatch(new RegExp(`aria-current="page"[^>]*><span>${active}</span>`));
  expect(nav.match(/<a /g)).toHaveLength(4);
});

test("buttons have a minimum target height of 48 CSS pixels", () => {
  const target = css("../app/globals.css").match(/--target-size:\s*([\d.]+)px;/);
  expect(Number(target?.[1])).toBeGreaterThanOrEqual(48);
  expect(css("./Button.module.css")).toMatch(/min-height:\s*var\(--target-size\)/);
});

test("the mobile viewport leaves zoom available", () => {
  expect(viewport.width).toBe("device-width");
  expect(viewport.initialScale).toBe(1);
  expect(viewport.maximumScale).toBeUndefined();
  expect(viewport.userScalable).not.toBe(false);
});

test("the shell links home, labels sample data and puts actions after the content", () => {
  const html = renderToStaticMarkup(
    createElement(
      AppShell,
      { active: "Today", badge: createElement(SampleBadge), actions: createElement(Button, { disabled: true }, "Next") },
      "Round",
    ),
  );
  expect(html).toContain('href="/"');
  expect(html).toContain(APP_NAME);
  expect(html).toContain("Sample data");
  expect(html).toMatch(/<main[^>]*>Round<\/main>.*<button[^>]*disabled[^>]*>Next<\/button>/);
});

test("buttons default to non-submitting controls and support navigation", () => {
  const button = renderToStaticMarkup(createElement(Button, {}, "Call"));
  expect(button).toMatch(/<button[^>]*type="button"[^>]*>Call<\/button>/);
  const link = renderToStaticMarkup(createElement(Button, { href: "/ring" }, "Rust Ring"));
  expect(link).toMatch(/<a[^>]*href="\/ring"[^>]*>Rust Ring<\/a>/);
});

test.each([0, "07.5"])("flip digits expose %s as one accessible value", (value) => {
  const html = renderToStaticMarkup(createElement(FlipNumber, { value }));
  expect(html.match(/aria-live="polite"[^>]*>([^<]*)<\/span>/)?.[1]).toBe(String(value));
  const digits = html.split('aria-hidden="true"')[1] ?? "";
  const visible = Array.from(digits.matchAll(/>([^<]+)<\/span>/g), (match) => match[1]);
  expect(visible).toEqual(Array.from(String(value)));
  expect(html).toContain('aria-atomic="true"');
});

test("the safety notice matches PRD section 3", () => {
  expect(SAFETY_NOTICE).toBe(
    `${APP_NAME} can't see your form or how you feel. Skip any lift that hurts, and follow your clinician's advice after an injury or illness.`,
  );
});

test("the theme script runs in the head before content, even on a direct visit", () => {
  const html = renderToStaticMarkup(createElement(RootLayout, null, "Hello"));
  expect(html).toContain(`<script>${initializeAppearance}</script></head>`);
  for (const saved of [null, "light", "dark", "system", "invalid"]) {
    const dataset: DOMStringMap = {};
    const localStorage = { getItem: (key: string) => key === storageKey ? saved : null };
    runInNewContext(initializeAppearance, { document: { documentElement: { dataset } }, localStorage });
    expect(dataset.theme).toBe(saved === "light" || saved === "dark" ? saved : undefined);
  }
  expect(() => runInNewContext(initializeAppearance, {})).not.toThrow();
});

test("choosing System clears the override and a blocked store still allows changes", () => {
  const dataset: DOMStringMap = {};
  const storage = { setItem: vi.fn(), removeItem: vi.fn() };
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", storage);
  try {
    setTheme("dark");
    expect(dataset.theme).toBe("dark");
    expect(storage.setItem).toHaveBeenCalledWith(storageKey, "dark");
    setTheme("system");
    expect(dataset.theme).toBeUndefined();
    expect(storage.removeItem).toHaveBeenCalledWith(storageKey);
    storage.setItem.mockImplementation(() => { throw new Error("Storage unavailable"); });
    setTheme("light");
    expect(dataset.theme).toBe("light");
  } finally {
    vi.unstubAllGlobals();
  }
});
