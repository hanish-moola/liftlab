import { APP_NAME } from "../../config/app";
import type { ReplayScore } from "../../core/replay/replay";
import { sampleLabel } from "./format";

function wrap(text: string, fits: (line: string) => boolean) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (line && !fits(line + char)) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  return [...lines, line];
}

export function scorecardImage(
  canvas: HTMLCanvasElement,
  score: ReplayScore,
  verdict: string,
  results: readonly boolean[],
  announcement: string,
  label = sampleLabel,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  const width = 960;
  const inset = 50;
  const inner = width - inset * 2;
  const theme = getComputedStyle(document.documentElement);
  const family = theme.getPropertyValue("--jost").trim() || "sans-serif";
  const quoteFont = `300 48px ${family}`;
  ctx.font = quoteFont;
  const lines = wrap(announcement, line => ctx.measureText(line).width <= inner);
  canvas.width = width;
  canvas.height = 700 + lines.length * 62;

  const color = (name: string) => theme.getPropertyValue("--light-" + name).trim();
  const ink = color("ink");
  const muted = color("muted");

  ctx.fillStyle = color("paper");
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = color("rule");
  ctx.fillRect(inset, 112, inner, 2);
  ctx.fillRect(inset, 590, inner, 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  ctx.font = `500 34px ${family}`;
  ctx.letterSpacing = "14px";
  ctx.fillText(APP_NAME.toUpperCase(), width / 2, 62, inner);

  for (const [label, points, x] of [
    ["YOU", score.player, 260],
    ["LINE-MAKER", score.lineMaker, 700],
  ] as const) {
    ctx.fillStyle = muted;
    ctx.font = `500 30px ${family}`;
    ctx.letterSpacing = "5px";
    ctx.fillText(label, x, 180);
    ctx.fillStyle = ink;
    ctx.font = `300 170px ${family}`;
    ctx.letterSpacing = "0px";
    ctx.fillText(String(points), x, 300);
  }

  ctx.font = `300 64px ${family}`;
  ctx.fillText(verdict, width / 2, 438, inner);
  ctx.font = `400 50px ${family}`;
  results.forEach((right, i) => {
    const x = width / 2 + (i - (results.length - 1) / 2) * inner / results.length;
    ctx.fillStyle = right ? ink : color("rust");
    ctx.fillText(right ? "✓" : "×", x, 530);
  });

  ctx.fillStyle = ink;
  ctx.font = quoteFont;
  lines.forEach((line, i) => ctx.fillText(line, width / 2, 650 + i * 62, inner));
  ctx.fillStyle = muted;
  ctx.font = `400 30px ${family}`;
  ctx.fillText(label, width / 2, canvas.height - 40, inner);

  const src = canvas.toDataURL("image/png");
  if (!src.startsWith("data:image/png;base64,")) throw new Error("PNG unavailable");
  const rounds = results.map((right, i) => `${i + 1} ${right ? "right" : "wrong"}`).join(", ");
  const alt = `${APP_NAME}. ${label}. ${verdict}. You ${score.player}, line-maker ${score.lineMaker}. Calls: ${rounds}. ${announcement}`;
  return { src, alt, width, height: canvas.height };
}
