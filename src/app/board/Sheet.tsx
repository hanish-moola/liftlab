import { useLayoutEffect, useRef, type ReactNode } from "react";
import { formatNumber as number } from "../../components/replay/format";
import { Dialog } from "../../components/Dialog";
import { useTapGuard } from "../../components/useTapGuard";
import { POINTS } from "../../core/config";
import type { Stake } from "../../core/types";
import s from "./board.module.css";

export function Sheet({ title, dismiss, children }: {
  title: string; dismiss: () => void; children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const guardTap = useTapGuard(title);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [title]);

  return (
    <Dialog className={s.sheet} aria-labelledby="slip-title" dismiss={dismiss}
      onClickCapture={guardTap}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <div>
        <div className={s.row}>
          <h2 id="slip-title" ref={heading} tabIndex={-1}>{title}</h2>
          <button className={s.close} aria-label="Dismiss" onClick={dismiss}>×</button>
        </div>
        {children}
      </div>
    </Dialog>
  );
}

export function Stakes({ stake, setStake, balance, odds }: {
  stake: Stake; setStake: (value: Stake) => void; balance: number; odds: number;
}) {
  return (
    <>
      <div className={s.row}>
        <h3 id="stake-label">Points to call</h3>
        <span className={s.note}>{number(balance)} points available</span>
      </div>
      <div className={s.chips} role="group" aria-labelledby="stake-label">
        {POINTS.stakes.map(value => (
          <button key={value} disabled={value > balance} aria-pressed={stake === value}
            onClick={() => setStake(value)}>{stake === value && "✓ "}{value} points</button>
        ))}
      </div>
      <div className={s.row}>
        <span>Return if you win ({odds}×)</span>
        <strong aria-live="polite">{Math.round(stake * odds)} points</strong>
      </div>
    </>
  );
}
