"use client";

import { useState } from "react";
import { RUST } from "../../core/config";
import { Button } from "../Button";
import { SAFETY_NOTICE } from "../copy";
import type { RingView } from "./view";
import styles from "./Ring.module.css";

export function Ring({ view }: { view: RingView }) {
  const { lifts, total, next } = view;
  const [preview, setPreview] = useState(false);
  const count = ["No lifts", "One lift", "Two lifts", "Three lifts", "Four lifts", "Five lifts"];
  return (
    <>
      <p className="eyebrow">Your rotation</p>
      <h1>{count[lifts.length] ?? `${lifts.length} lifts`}</h1>
      <div className={styles.total}>
        <h2 className="eyebrow">Projected this week</h2>
        <span>{total}<span className={styles.sr}> points</span></span>
      </div>
      <ul className={styles.lifts} aria-label="Weekly projection">
        {[...lifts].sort((a, b) => b.value - a.value || a.daysAway - b.daysAway).map(lift => {
          const show = preview && lift.templateId === next?.templateId;
          const value = show ? RUST.fresh : lift.value;
          return (
            <li key={lift.templateId} data-lift={lift.templateId}>
              <div className={styles.row}>
                <div>
                  <h3>{lift.title}</h3>
                  <p className={value < RUST.fresh ? styles.rust : undefined}>
                    {show && "Preview · "}{value}/{RUST.fresh} ·{" "}
                    {lift.trained ? `${lift.daysAway} ${lift.daysAway === 1 ? "day" : "days"} away` : "No sessions yet"}
                    {lift.paid && " · Paid this week"}
                    {lift.restart && ` · Restart weight ${lift.restart}`}
                  </p>
                </div>
                <span className={styles.points}>{lift.projected}<span className={styles.sr}> projected points</span></span>
              </div>
              <div className={styles.meter} aria-hidden="true">
                {Array.from({ length: RUST.fresh }, (_, i) => <i key={i}
                  className={i >= value ? undefined : value < RUST.fresh ? styles.rust : styles.fresh} />)}
              </div>
            </li>
          );
        })}
      </ul>
      {lifts.some(lift => lift.restart) && <p className={styles.notice}>{SAFETY_NOTICE}</p>}
      <p className={styles.note}>Rust is a game score, not a measure of strength.</p>
      {next && (
        <section className={styles.next}>
          <h2 className="eyebrow">Train next</h2>
          <h3>{next.title}</h3>
          <Button aria-pressed={preview} onClick={() => setPreview(!preview)}>
            {preview ? "End preview" : "Preview a comeback"}
          </Button>
          <p role="status">{preview && `Preview · ${next.title} value ${next.value} → ${RUST.fresh}`}</p>
        </section>
      )}
      <p className={styles.note}>The total uses unrounded projections. Each lift is rounded separately for display.</p>
    </>
  );
}
