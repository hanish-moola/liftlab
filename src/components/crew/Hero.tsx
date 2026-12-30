import type { ReactNode } from "react";
import board from "../../app/board/board.module.css";

export function Hero({ title, children }: { title: string; children: ReactNode }) {
  return <div className={board.hero}>
    <svg viewBox="0 0 280 160" aria-hidden="true">
      <path fill="#7754ed" opacity=".45" d="M0 160 167 0h55L55 160zm80 0L247 0h20L100 160z" />
      <g transform="translate(70 34) rotate(-12)" strokeLinejoin="round">
        <path fill="#332198" stroke="#b9a6ff" strokeWidth="3" d="M0 0h94v76H36L12 94V76H0z" />
        <path stroke="#f2edff" strokeWidth="10" fill="none" d="M46 62V16L24 38m22-22 22 22" />
      </g>
      <g transform="translate(148 48) rotate(9)" strokeLinejoin="round">
        <path fill="#c3ff52" stroke="#201842" strokeWidth="5" d="M0 0h88v70H76v18L52 70H0z" />
        <path stroke="#201842" strokeWidth="10" fill="none" d="M44 13v43L23 35m21 21 21-21" />
      </g>
    </svg>
    <h1>{title}</h1>
    <p>{children}</p>
  </div>;
}
