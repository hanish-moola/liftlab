import type { ReactNode } from "react";
import board from "../../app/board/board.module.css";
import type { ShareKey, ShareOption, Standing } from "./model";
import { formatNumber as number } from "../replay/format";
import s from "./crew.module.css";

export function Standings({ rows, viewer }: { rows: Standing[]; viewer: string }) {
  return <section className={board.card} id="standings" aria-labelledby="standings-heading">
    <h2 id="standings-heading">Standings</h2>
    <p className={board.note}>This crew only · This season</p>
    <table className={s.ranking} aria-labelledby="standings-heading">
      <thead><tr><th>Rank</th><th>Member</th><th>Points</th></tr></thead>
      <tbody>{rows.map(({ name, points, self }, index) =>
        <tr key={index}><td>{index + 1}</td>
          <th scope="row">{self ? <>{viewer} <span className={board.win}>(You)</span></> : name}</th>
          <td>{number(points)}</td></tr>
      )}</tbody>
    </table>
  </section>;
}

export function SharedItems({ name, items }: { name: string; items: ShareOption[] }) {
  return <>
    <strong>{name}</strong>
    {items.map(({ key, label, detail }) =>
      <p key={key} className={board.note}>{label} · {detail}</p>
    )}
  </>;
}

export function Sharing({ options, shared, onToggle, children, busy }: {
  options: Pick<ShareOption, "key" | "label">[];
  shared: ShareKey[];
  busy?: boolean;
  children: ReactNode;
  onToggle: (key: ShareKey) => void;
}) {
  return <section className={board.card} id="sharing" aria-labelledby="sharing-heading">
    <h2 id="sharing-heading">Sharing</h2>
    <p className={board.note}>Choose what this crew sees. Switch it off to remove it from the feed.</p>
    <div className={s.options}>
      {options.map(({ key, label }) => (
        <label key={key}>
          <input type="checkbox" aria-disabled={busy} checked={shared.includes(key)} onChange={() => !busy && onToggle(key)} />
          {label}
        </label>
      ))}
    </div>
    <div className={s.preview} role="status" aria-label="Sharing preview">
      <h3>Preview</h3>
      {shared.length ? children : <p className={board.note}>Nothing shared.</p>}
    </div>
  </section>;
}
