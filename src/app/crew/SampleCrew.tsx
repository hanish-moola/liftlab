"use client";

import { Hero } from "../../components/crew/Hero";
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
      <Hero title="Crew">Rack Pack · Playing as {viewer}</Hero>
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
          <Standings rows={crew.standings} viewer={viewer} />
          <Sharing options={sharingOptions} shared={enabled} onToggle={key =>
            setEnabled(enabled.includes(key) ? enabled.filter(item => item !== key) : [...enabled, key])
          }>
            <SharedItems name={viewer} items={shared} />
          </Sharing>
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
