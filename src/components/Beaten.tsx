"use client";

import { useEffect, useRef, useState } from "react";
import { formatNumber } from "./replay/format";
import { Plate } from "./Plate";
import { useDialogReturn } from "./useDialogReturn";
import s from "./energy.module.css";

export type Win = {
  id: string;
  title: string;
  result: number;
  unit: string;
  mark: string;
  points?: number;
};

export function BigNumber({ value }: { value: number }) {
  const digits = formatNumber(value);
  const size = digits.length > 6 ? s.wide : digits.length > 4 ? s.long : "";
  return <span className={s.value + " " + size}>{digits}</span>;
}

export function Beaten({ win, practice, dismiss }: {
  win: Win; practice?: string; dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    title.current?.focus({ preventScroll: true });
  }, []);

  return <dialog ref={dialog} className={s.win} aria-labelledby="beaten-title"
    aria-describedby="beaten-result beaten-copy beaten-points" onClose={dismiss}>
    <div className={s.content}>
      <div className={s.moment}>
        <div id="beaten-result">
          <span className="eyebrow">{win.title}</span>
          <div className={s.result}><Plate /><BigNumber value={win.result} /></div>
          <span className="eyebrow">{win.unit}</span>
        </div>
        <h2 id="beaten-title" ref={title} tabIndex={-1}>Beaten.</h2>
        <p id="beaten-copy">The mark was {win.mark}.<br />It would like a taller chair.</p>
      </div>
      <div id="beaten-points" className={s.return}>
        {win.points !== undefined && <span className="eyebrow">+{formatNumber(win.points)} points</span>}
        <span className="eyebrow">{practice ?? "Live"}</span>
      </div>
      <button onClick={() => dialog.current?.close()}>Done</button>
    </div>
  </dialog>;
}

// Live marks have globally unique IDs. Store no workout or account details.
// If browser storage is blocked, still suppress repeats during this page visit.
const seen = new Set<string>();
const storageKey = (id: string) => "next-set:beaten:" + id;

export function forgetWins(lines: readonly { id: string }[]) {
  for (const { id } of lines) {
    seen.delete(id);
    try { localStorage.removeItem(storageKey(id)); } catch { /* Storage unavailable. */ }
  }
}

export function claimWin(id: string) {
  if (seen.has(id)) return false;
  seen.add(id);
  try {
    const key = storageKey(id);
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch { /* Memory only. */ }
  return true;
}

export function LiveWins({ wins, fallbackId }: { wins: Win[]; fallbackId?: string }) {
  const [active, setActive] = useState<string>();
  useDialogReturn(active && (fallbackId ?? active));
  useEffect(() => {
    if (active) return;
    const frame = requestAnimationFrame(() => {
      const next = wins.find(win => claimWin(win.id));
      if (next) setActive(next.id);
    });
    return () => cancelAnimationFrame(frame);
  }, [active, wins]);
  const win = wins.find(item => item.id === active);
  return win ? <Beaten key={win.id} win={win} dismiss={() => setActive(undefined)} /> : null;
}
