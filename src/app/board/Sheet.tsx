import { useEffect, useRef, type ReactNode } from "react";
import { formatNumber as number } from "../../components/replay/format";
import { useTapGuard } from "../../components/useTapGuard";
import { POINTS } from "../../core/config";
import type { Stake } from "../../core/types";
import s from "./board.module.css";

export function closeSheet(button: HTMLButtonElement) {
  button.closest("dialog")?.close();
}

export function Sheet({ title, dismiss, children }: {
  title: string; dismiss: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const guardTap = useTapGuard(title);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
    heading.current?.focus();
  }, [title]);

  return (
    <dialog ref={dialog} className={s.sheet} aria-labelledby="slip-title" onClose={dismiss}
      onClickCapture={guardTap}
      onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className={s.row}>
          <h2 id="slip-title" ref={heading} tabIndex={-1}>{title}</h2>
          <button className={s.close} aria-label="Dismiss" onClick={() => dialog.current?.close()}>×</button>
        </div>
        {children}
      </div>
    </dialog>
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
