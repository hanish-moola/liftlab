import { APP_NAME } from "../../config/app";
import type { ReplayScore } from "../../core/replay/replay";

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
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  const width = 960;
  const inset = 50;
  const inner = width - inset * 2;
  const quoteFont = "bold italic 48px Georgia, serif";
  ctx.font = quoteFont;
  const lines = wrap(announcement, line => ctx.measureText(line).width <= inner);
  canvas.width = width;
  canvas.height = 700 + lines.length * 62;

  const theme = getComputedStyle(document.documentElement);
  const color = (name: string) => theme.getPropertyValue("--" + name);
  const chalk = color("chalk-white");
  const gold = color("chalk-yellow");
  const dark = color("board-flap");

  ctx.fillStyle = color("board-field");
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = gold;
  ctx.font = "bold 44px monospace";
  ctx.fillText(APP_NAME, width / 2, 66, inner);
  ctx.fillRect(inset, 112, inner, 4);

  for (const [label, points, x, ink] of [
    ["YOU", score.player, 260, gold],
    ["LINE-MAKER", score.lineMaker, 700, chalk],
  ] as const) {
    ctx.fillStyle = dark;
    ctx.fillRect(x - 210, 146, 420, 240);
    ctx.fillStyle = ink;
    ctx.font = "bold 36px monospace";
    ctx.fillText(label, x, 192);
    ctx.font = "900 170px sans-serif";
    ctx.fillText(String(points), x, 300);
  }

  ctx.fillStyle = chalk;
  ctx.font = "bold 64px sans-serif";
  ctx.fillText(verdict, width / 2, 448, inner);
  ctx.font = "bold 56px sans-serif";
  results.forEach((right, i) => {
    const x = width / 2 + (i - (results.length - 1) / 2) * inner / results.length;
    ctx.fillStyle = right ? gold : chalk;
    ctx.fillText(right ? "✓" : "×", x, 534);
  });

  ctx.fillStyle = chalk;
  ctx.fillRect(0, 600, width, canvas.height - 600);
  ctx.fillStyle = dark;
  ctx.font = quoteFont;
  lines.forEach((line, i) => ctx.fillText(line, width / 2, 650 + i * 62, inner));
  ctx.font = "bold 34px monospace";
  ctx.fillText("Sample data", width / 2, canvas.height - 40);

  const src = canvas.toDataURL("image/png");
  if (!src.startsWith("data:image/png;base64,")) throw new Error("PNG unavailable");
  const rounds = results.map((right, i) => `${i + 1} ${right ? "right" : "wrong"}`).join(", ");
  const alt = `${APP_NAME}. Sample data. ${verdict}. You ${score.player}, line-maker ${score.lineMaker}. Rounds: ${rounds}. ${announcement}`;
  return { src, alt, width, height: canvas.height };
}
