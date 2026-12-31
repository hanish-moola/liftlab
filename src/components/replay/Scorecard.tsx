import { sides } from "../copy";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { announceScorecard } from "../announcer/announcer";
import { scorecardImage } from "./scorecardImage";
import { formatNumber, sampleLabel, scoreCalls, type ScoredCall } from "./format";
import s from "../../app/board/board.module.css";

const verdictText = { won: "You won", lost: "You lost", draw: "Draw" };

interface ScorecardProps {
  calls: readonly ScoredCall[];
  index: number;
  label?: string;
  dismiss: () => void;
}

export function Scorecard({ calls, index, dismiss, label = sampleLabel }: ScorecardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [image, setImage] = useState<ReturnType<typeof scorecardImage>>();
  const [error, setError] = useState("");
  const { score, results } = scoreCalls(calls);
  const verdict = verdictText[score.verdict];
  const announcement = announceScorecard({
    verdict: score.verdict, correct: score.player, total: calls.length, index,
  });

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    heading.current?.focus();
  }, [image]);

  async function preview() {
    setError("");
    try {
      await document.fonts.ready;
      setImage(scorecardImage(document.createElement("canvas"), score, verdict, results, announcement, label));
    } catch {
      setError("Couldn’t create the scorecard preview. Please try again.");
    }
  }

  function save() {
    try {
      const link = document.createElement("a");
      if (!image || !("download" in link)) throw new Error("Download unavailable");
      link.download = "scorecard.png";
      link.href = image.src;
      link.click();
    } catch {
      setError("Couldn’t download the scorecard. Try saving the preview image directly.");
    }
  }

  function closePreview() {
    setImage(undefined);
    setError("");
  }

  return (
    <dialog ref={dialog} className={s.sheet} aria-labelledby="score-title" onClose={dismiss}
      onCancel={event => {
        if (image) {
          event.preventDefault();
          closePreview();
        }
      }}>
      <div className={s.summary}>
        <div className={s.row}>
          <h2 id="score-title" ref={heading} tabIndex={-1}>{image ? "Scorecard preview" : "Scorecard"}</h2>
          <button className={s.close} aria-label="Close" onClick={() => image ? closePreview() : dialog.current?.close()}>×</button>
        </div>
        <p className={s.sample}>{label}</p>
        {image ? (
          <>
            <Image {...image} alt={image.alt} unoptimized loading="eager" onError={() => {
              setImage(undefined);
              setError("Couldn’t display the preview. Please try again.");
            }} />
            <p className={s.note}>On a phone, you can also touch and hold the image to save it.</p>
            <button className={s.primary} onClick={save}>Save image</button>
            <button className={s.back} onClick={closePreview}>Back to scorecard</button>
          </>
        ) : (
          <>
            <div className={s.tally}>
              <span>You <strong>{score.player}</strong></span>
              <span>Mark-maker <strong>{score.lineMaker}</strong></span>
            </div>
            <h3>{verdict}</h3>
            <p>{announcement}</p>
            <button className={s.primary} onClick={preview}>Preview scorecard image</button>
            <button className={s.back} onClick={() => dialog.current?.close()}>Back to board</button>
            <ol>
              {calls.map(({ name, line, side }, i) => (
                <li key={i}>
                  <div className={s.row}>
                    <strong>{i + 1}. {name} · {line.date}</strong>
                    <b className={results[i] ? s.win : s.loss}>{results[i] ? "Right" : "Wrong"}</b>
                  </div>
                  <p>{line.title} · You called {sides[side]}</p>
                  <p className={s.note}>Mark {formatNumber(line.line)} {line.unit} · {sides[line.winner]} at {formatNumber(line.actual)} {line.unit}</p>
                </li>
              ))}
            </ol>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
