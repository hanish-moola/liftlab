import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { viewport } from "../app/layout";
import { APP_NAME } from "../config/app";
import { AppShell } from "./AppShell";
import { Button } from "./Button";
import { SAFETY_NOTICE } from "./copy";
import { FlipNumber } from "./FlipNumber";
import { SampleBadge } from "./SampleBadge";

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

test("every chalk and board combination meets text contrast, including inverted buttons", () => {
  const globals = css("../app/globals.css");
  const colors = new Map<string, number>();
  for (const match of globals.matchAll(/(--(?:chalk|board)-[\w-]+):\s*([^;]+);/g)) {
    const [, name = "", hex = ""] = match;
    expect(hex, name).toMatch(/^#[0-9a-f]{6}$/i);
    colors.set(name, luminance(hex));
  }
  const chalk = [...colors].filter(([name]) => name.startsWith("--chalk-"));
  const board = [...colors].filter(([name]) => name.startsWith("--board-"));
  expect(chalk.length).toBeGreaterThan(0);
  expect(board.length).toBeGreaterThan(0);
  const sheets = [
    globals,
    css("./AppShell.module.css"),
    css("./Button.module.css"),
    css("./FlipNumber.module.css"),
  ];
  for (const sheet of sheets) {
    for (const [, token = ""] of sheet.matchAll(/var\((--(?:chalk|board)-[\w-]+)\)/g)) {
      expect(colors.has(token), token).toBe(true);
    }
  }
  for (const [ink, foreground] of chalk) {
    for (const [surface, background] of board) {
      const ratio = (foreground + 0.05) / (background + 0.05);
      expect(ratio, `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  }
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
      { badge: createElement(SampleBadge), actions: createElement(Button, { disabled: true }, "Next") },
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
