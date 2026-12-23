import Image from "next/image";
import { useRef, useState } from "react";
import type { ReplayRound, ReplayScore } from "../../core/replay/replay";
import type { Side } from "../../core/types";
import { announceScorecard } from "../announcer/announcer";
import { Button } from "../Button";
import { scorecardImage } from "./scorecardImage";
import { formatDate, formatResult, formatValue, roundTitle } from "./format";
import { Announcer } from "./Reveal";
import styles from "./Replay.module.css";

export const verdictText = { won: "You won", lost: "You lost", draw: "Draw" };

interface ScorecardProps {
  rounds: readonly ReplayRound[];
  calls: readonly Side[];
  score: ReplayScore;
  index: number;
  exhausted: boolean;
}

export function Scorecard({ rounds, calls, score, index, exhausted }: ScorecardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [image, setImage] = useState<ReturnType<typeof scorecardImage>>();
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const announcement = announceScorecard({
    verdict: score.verdict, correct: score.player, total: rounds.length, index,
  });
  const results = rounds.map(({ reveal }, i) => calls[i] === reveal.winner);

  function preview() {
    setPreviewError(false);
    try {
      setImage(scorecardImage(document.createElement("canvas"), score, verdictText[score.verdict], results, announcement));
      dialog.current!.showModal();
    } catch {
      setPreviewError(true);
    }
  }

  function save() {
    try {
      const link = document.createElement("a");
      if (!image || !("download" in link)) throw new Error("Download unavailable");
      link.download = "replay-scorecard.png";
      link.href = image.src;
      link.click();
    } catch {
      setError("Couldn’t download the scorecard. Try saving the preview image directly.");
    }
  }

  return (
    <article className={styles.summary}>
      <div className={styles.board}>
        <h1 className={styles.date}>Replay scorecard</h1>
        <h2>{verdictText[score.verdict]}</h2>
        <p className={styles.finalScore}>{score.player} – {score.lineMaker}</p>
      </div>
      <Announcer>{announcement}</Announcer>
      <Button ref={trigger} variant="secondary" aria-haspopup="dialog" onClick={preview}>
        Preview scorecard image
      </Button>
      <dialog
        ref={dialog}
        className={styles.preview}
        aria-label="Scorecard preview"
        onClose={() => {
          setImage(undefined);
          setError("");
          trigger.current?.focus();
        }}
      >
        <h2 className={styles.date}>Scorecard preview</h2>
        {image && (
          <Image
            {...image}
            alt={image.alt}
            unoptimized
            loading="eager"
            onError={() => {
              setImage(undefined);
              setError("Couldn’t display the preview. Close and try again.");
            }}
          />
        )}
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => dialog.current?.close()}>Close</Button>
          <Button disabled={!image} onClick={save}>Save</Button>
        </div>
      </dialog>
      {previewError && <p role="alert">Couldn’t create the scorecard preview. Please try again.</p>}
      {exhausted && <p>You’ve played every available sample workout.</p>}
      <ol className={styles.results}>
        {rounds.map(({ card, reveal, id }, i) => (
          <li key={id}>
            <div>
              <strong>{i + 1}. {roundTitle(card)}</strong>
              <b>{results[i] ? "Right" : "Wrong"}</b>
            </div>
            <p>{formatDate(card.startTime, card.timeZone)} · You called {calls[i]}</p>
            <p>Line {formatValue(card, card.line)} · {reveal.winner} at {formatResult(card, reveal.resultValue)}</p>
          </li>
        ))}
      </ol>
    </article>
  );
}
