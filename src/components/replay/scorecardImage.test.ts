import { afterEach, expect, test, vi } from "vitest";
import { APP_NAME } from "../../config/app";
import { scorecardImage } from "./scorecardImage";

const score = { player: 2, lineMaker: 1, verdict: "won" } as const;
const png = "data:image/png;base64,AAAA";

function fixture() {
  vi.stubGlobal("document", { documentElement: {} });
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (name: string) => name }));
  const drawn: { text: string; y: number; width: number; limit?: number }[] = [];
  const measureText = (text: string) => ({ width: text.length * 24 });
  const ctx = {
    measureText,
    fillStyle: "",
    fillRect() {
      expect(this.fillStyle).toMatch(/^--light-(paper|rule)$/);
    },
    fillText(text: string, x: number, y: number, limit?: number) {
      expect(this.fillStyle).toMatch(/^--light-(ink|rust|muted)$/);
      drawn.push({ text, y, width: measureText(text).width, limit });
    },
  };
  const canvas = { getContext: () => ctx, toDataURL: () => png } as unknown as HTMLCanvasElement;
  const render = (line: string) => scorecardImage(canvas, score, "You won", [true, false, true], line);
  return { canvas, drawn, render };
}

afterEach(() => vi.unstubAllGlobals());

test("the local PNG and alt text cover the same short Replay in round order", () => {
  const { drawn, render } = fixture();
  const image = render("Good call.");
  expect(image.src).toBe(png);
  expect(drawn[0]!.width).toBeLessThanOrEqual(drawn[0]!.limit!);
  expect(drawn.map(item => item.text)).toEqual([
    APP_NAME.toUpperCase(), "YOU", "2", "LINE-MAKER", "1", "You won", "✓", "×", "✓", "Good call.",
    "Sample data · Made-up friends, workouts and records",
  ]);
  expect(image.alt).toContain("1 right, 2 wrong, 3 right");
  expect(image.alt).toContain("Good call.");
});

test("the canvas grows for wrapped sentences and unbroken words without losing text", () => {
  const { drawn, render } = fixture();
  const line = "Good call. ".repeat(12) + "A".repeat(120);
  const image = render(line);
  const rows = drawn.slice(9, -1);
  expect(rows.length).toBeGreaterThan(2);
  expect(rows.map(row => row.text).join("").replaceAll(" ", "")).toBe(line.replaceAll(" ", ""));
  for (const row of rows) {
    expect(row.width).toBeLessThanOrEqual(row.limit!);
    expect(row.y).toBeLessThan(image.height - 60);
  }
});

test("unavailable canvas and empty exports surface a failure", () => {
  const { canvas, render } = fixture();
  canvas.toDataURL = () => "data:,";
  expect(() => render("Good call.")).toThrow("PNG unavailable");
  canvas.getContext = () => null;
  expect(() => render("Good call.")).toThrow("Canvas unavailable");
});
