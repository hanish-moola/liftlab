"use client";

import Link from "next/link";
import { useState } from "react";
import { CallSlip, CrewStatus, FeedCard } from "../../components/crew/Feed";
import { SharedItems, Sharing, Standings } from "../../components/crew/Sharing";
import type { NewLine, ShareKey } from "../../components/crew/model";
import type { ReactionId } from "../../components/crew/reactions";
import { sampleCrew, sharingOptions } from "../../sample/crew";
import type { Side, Stake } from "../../core/types";
import board from "../board/board.module.css";
import s from "../../components/crew/crew.module.css";

const label = "Sample data, not available yet";
const viewer = "Pixel Finch";

export function SampleCrew() {
  const [slip, setSlip] = useState<{ line: NewLine; side: Side } | null>(null);
  const [pick, setPick] = useState<{ side: Side; stake: Stake } | null>(null);
  const [replies, setReplies] = useState<Record<string, ReactionId>>({});
  const [enabled, setEnabled] = useState<ShareKey[]>([]);
  const shared = sharingOptions.filter(option => enabled.includes(option.key));
  const crew = sampleCrew(pick);

  return <div className={board.board}>
    <header className={board.header}>
      <div className={board.row}>
        <Link className={board.ring} href="/">← Friends</Link>
        <span className={board.sample}>{label}</span>
      </div>
    </header>
    <main className={board.main + " " + s.crew}>
      <div className={board.hero}>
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
        <h1>Crew</h1>
        <p>Rack Pack · Playing as {viewer}</p>
      </div>
      <nav className={s.nav} aria-label="Crew">
        <a href="#feed">Feed</a>
        <a href="#standings">Standings</a>
        <a href="#sharing">Sharing</a>
      </nav>
      <div className={s.layout}>
        <section id="feed" aria-label="Feed" className={s.stack}>
          <h2>Crew feed</h2>
          <p className={board.note}>Made-up friends and points. Reload to reset.</p>
          {shared.length > 0 && <article className={board.card} aria-label="Your shared items">
            <SharedItems name={viewer} items={shared} />
          </article>}
          <div className={s.stack}>
            {[crew.line, crew.called, crew.settled].map(line => (
              <FeedCard key={line.id} line={line} label={label} reaction={replies[line.id]}
                onPick={(line, side) => setSlip({ line, side })}
                onReact={id => setReplies({ ...replies, [line.id]: id })} />
            ))}
          </div>
          <CrewStatus paused={crew.paused} voided={crew.voided} />
        </section>
        <div className={s.stack}>
          <Standings rows={crew.standings} />
          <Sharing name={viewer} options={sharingOptions} shared={shared} onToggle={key =>
            setEnabled(enabled.includes(key) ? enabled.filter(item => item !== key) : [...enabled, key])
          } />
        </div>
      </div>
      {slip && <CallSlip {...slip} label={label} balance={crew.balance}
        onLock={stake => setPick({ side: slip.side, stake })}
        dismiss={() => {
          setSlip(null);
          if (pick) document.getElementById(slip.line.id)?.focus({ preventScroll: true });
        }} />}
    </main>
  </div>;
}
