"use client";

import { useState } from "react";
import { RUST } from "../../core/config";
import { Button } from "../Button";
import { SAFETY_NOTICE } from "../copy";
import { FlipNumber } from "../FlipNumber";
import type { RingView } from "./view";
import styles from "./Ring.module.css";

type Lift = RingView["lifts"][number];

// One annular sector centered at twelve o'clock. Round SVG coordinates so
// server and browser trig implementations produce identical path strings.
function sector(count: number) {
  const half = Math.PI / count - 0.016;
  const point = (radius: number, side: number) =>
    `${(side * radius * Math.sin(half)).toFixed(3)} ${(-radius * Math.cos(half)).toFixed(3)}`;
  const arc = (radius: number, reverse = false) => {
    const large = count === 1 ? 1 : 0;
    const side = reverse ? -1 : 1;
    return `${point(radius, -side)} A${radius} ${radius} 0 ${large} ${reverse ? 0 : 1} ${point(radius, side)}`;
  };
  return {
    face: `M${arc(193)} L${arc(105, true)} Z`,
    upper: `M${arc(164)}`,
    lower: `M${arc(175, true)}`,
  };
}

function SteelRing({ lifts, preview }: { lifts: Lift[]; preview?: Lift }) {
  const shape = sector(lifts.length);
  return (
    <svg aria-hidden="true" className={styles.steel} viewBox="-200 -200 400 400">
      <defs>
        <linearGradient id="steel" x2="100%" y2="35%">
          <stop stopColor="#a1b1b8" />
          <stop offset=".26" stopColor="#faffff" />
          <stop offset=".52" stopColor="#a3b4ba" />
          <stop offset=".67" stopColor="#c8d4d8" />
          <stop offset=".82" stopColor="#f5fbfc" />
          <stop offset="1" stopColor="#99abb3" />
        </linearGradient>
        <radialGradient id="bevel" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="193">
          <stop offset=".54" stopColor="#07171d" stopOpacity=".75" />
          <stop offset=".58" stopColor="white" stopOpacity=".55" />
          <stop offset=".6" stopColor="white" stopOpacity="0" />
          <stop offset=".95" stopColor="white" stopOpacity="0" />
          <stop offset=".98" stopColor="white" stopOpacity=".55" />
          <stop offset="1" stopColor="#07171d" stopOpacity=".65" />
        </radialGradient>
        <linearGradient id="glint">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".5" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <path id="upper" d={shape.upper} />
        <path id="lower" d={shape.lower} />
        <clipPath id="face"><path d={shape.face} /></clipPath>
        <filter id="brush">
          <feTurbulence type="fractalNoise" baseFrequency=".015 .7" numOctaves="2" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <circle r="198" fill="var(--board-shadow)" />
      <circle r="98" fill="var(--board-field)" stroke="var(--chalk-muted)" strokeWidth="3" strokeDasharray="1 6" />
      {lifts.map((lift, index) => {
        const angle = index * 360 / lifts.length;
        const rust = (RUST.fresh - lift.value) / (RUST.fresh - RUST.floor);
        const polish = preview?.templateId === lift.templateId;
        return (
          <g data-lift={lift.templateId} key={lift.templateId} transform={`rotate(${angle})`}>
            <path d={shape.face} fill="url(#steel)" />
            {rust > 0 && (
              <>
                {/* Lower the noise threshold as points fade, growing patches of oxide. */}
                <filter id={`rust-${index}`} colorInterpolationFilters="sRGB">
                  <feTurbulence type="fractalNoise" baseFrequency=".047" numOctaves="4" seed={index} />
                  <feColorMatrix values={`0 .22 0 0 .8
                                         0 .26 0 0 .41
                                         0 .25 0 0 .1
                                         9 0 0 0 ${-5.5 + rust * 2.6}`} />
                  <feComposite in2="SourceAlpha" operator="in" />
                </filter>
                <path d={shape.face} filter={`url(#rust-${index})`}
                  className={polish ? styles.polish : undefined} />
              </>
            )}
            <path d={shape.face} filter="url(#brush)" opacity=".22" clipPath="url(#face)" />
            <path d={shape.face} fill="url(#bevel)" stroke="#fff" strokeOpacity=".62" />
            {polish && (
              <g clipPath="url(#face)">
                <rect className={styles.shine} x="-38" y="-200" width="76" height="128" fill="url(#glint)" />
              </g>
            )}
            <text className={styles.name} textAnchor="middle">
              <textPath href={angle > 90 && angle < 270 ? "#lower" : "#upper"} startOffset="50%">
                {lift.title}
              </textPath>
            </text>
            <text className={styles.value} transform={`rotate(${-angle} 0 -134)`}
              y="-134" dy=".35em" textAnchor="middle">{polish ? RUST.fresh : lift.value}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Projection({ lifts, total }: RingView) {
  return (
    <table className={styles.table}>
      <caption>Weekly projection</caption>
      <thead>
        <tr><th scope="col">Lift</th><th scope="col">Value</th><th scope="col">Projected pts</th></tr>
      </thead>
      <tbody>
        {lifts.map(lift => (
          <tr key={lift.templateId}>
            <th scope="row">
              {lift.title}
              <span>
                {lift.trained ? `${lift.daysAway} ${lift.daysAway === 1 ? "day" : "days"} away` : "No sessions yet"}
                {lift.paid && " · Paid this week"}
              </span>
            </th>
            <td>{lift.value}</td>
            <td>{lift.projected}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr><th scope="row" colSpan={2}>Total projected points</th><td>{total}</td></tr>
      </tfoot>
    </table>
  );
}

export function Ring({ view }: { view: RingView }) {
  const { lifts, total, next } = view;
  const [preview, setPreview] = useState(false);
  return (
    <>
      <div className={styles.heading}>
        <h1>Rust Ring</h1>
        <p>Rust is a game score, not a measure of strength.</p>
      </div>
      <div className={styles.board}>
        <div className={styles.instrument}>
          <div className={styles.dial}>
            <SteelRing lifts={lifts} preview={preview ? next : undefined} />
            <div className={styles.score}>
              <span>This week</span>
              <FlipNumber value={total} />
              <span>Projected pts</span>
            </div>
          </div>
          {next && (
            <>
              <Button onClick={() => setPreview(!preview)}>
                {preview ? "End preview" : "Preview a comeback"}
              </Button>
              <p role="status" className={styles.status}>
                {preview && `Preview · ${next.title} value ${next.value} → ${RUST.fresh}`}
              </p>
            </>
          )}
        </div>
        <div className={styles.details}>
          {next && (
            <section className={styles.next}>
              <h2>Train next</h2>
              <div className={styles.pick}>
                <h3>{next.title}</h3>
                <span>{next.trained ? `${next.daysAway} days away` : "No sessions yet"}</span>
              </div>
              {next.restart && (
                <>
                  <p>Restart weight <strong>{next.restart}</strong></p>
                  <p className={styles.notice}>{SAFETY_NOTICE}</p>
                </>
              )}
            </section>
          )}
          <Projection {...view} />
          <p className={styles.note}>
            The total uses unrounded projections. Each lift is rounded separately for display.
          </p>
        </div>
      </div>
    </>
  );
}
