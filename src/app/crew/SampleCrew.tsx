"use client";

import { Hero } from "../../components/crew/Hero";
import { AppShell } from "../../components/AppShell";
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
const options = sharingOptions.map(item => item.key === "ring" ? { ...item, label: "Rotation" } : item);
const viewer = "Pixel Finch";

export function SampleCrew() {
  const [slip, setSlip] = useState<{ line: NewLine; side: Side } | null>(null);
  const [pick, setPick] = useState<{ side: Side; stake: Stake } | null>(null);
  const [replies, setReplies] = useState<Record<string, ReactionId>>({});
  const [enabled, setEnabled] = useState<ShareKey[]>([]);
  const shared = options.filter(option => enabled.includes(option.key));
  const crew = sampleCrew(pick);

  return <AppShell active="Circle" badge={label}>
    <div className={s.crew}>
      <Hero title="Rack Pack" />
      <nav className={s.nav} aria-label="Circle">
        <a href="#feed">Feed</a>
        <a href="#standings">Standings</a>
        <a href="#sharing">Sharing</a>
      </nav>
      <div className={s.layout}>
        <Standings rows={crew.standings} viewer={viewer} />
        <section id="feed" aria-label="Feed" className={s.stack}>
          <h2 className="eyebrow">Now</h2>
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
          <p className={board.note}>Made-up friends and points. Reload to reset.</p>
          <CrewStatus paused={crew.paused} voided={crew.voided} />
        </section>
        <div className={s.stack}>
          <Sharing options={options} shared={enabled} onToggle={key =>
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
    </div>
  </AppShell>;
}
