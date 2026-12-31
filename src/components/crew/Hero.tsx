import type { ReactNode } from "react";
import board from "../../app/board/board.module.css";

export function Hero({ title, children }: { title: string; children: ReactNode }) {
  return <div className={board.hero}>
    <p className="eyebrow">Circle</p>
    <h1>{title}</h1>
    <p>{children}</p>
  </div>;
}
