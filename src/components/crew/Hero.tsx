import type { ReactNode } from "react";
import board from "../../app/board/board.module.css";

export function Hero({ title, children }: { title: string; children?: ReactNode }) {
  return <div className={board.hero}>
    <p className="eyebrow">Your circle</p>
    <h1>{title}</h1>
    {children && <p>{children}</p>}
  </div>;
}
