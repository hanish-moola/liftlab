"use client";

import { useState, type CSSProperties } from "react";
import styles from "./FlipNumber.module.css";

export function FlipNumber({ value }: { value: number | string }) {
  const text = String(value);
  const [faces, setFaces] = useState({ current: text, previous: text });
  // Keep the outgoing face for the fold, without animating the initial render.
  if (faces.current !== text) {
    setFaces({ current: text, previous: faces.current });
  }

  const digits = Array.from(text);
  const previous = Array.from(faces.previous);
  return (
    <span className={styles.score}>
      <span className={styles.readout} aria-live="polite" aria-atomic="true">
        {text}
      </span>
      <span
        key={text}
        aria-hidden="true"
        className={styles.digits}
        style={{ "--places": digits.length } as CSSProperties}
      >
        {digits.map((digit, index) => {
          const place = digits.length - index;
          const old = previous.at(-place) ?? " ";
          // A shorter score can keep every remaining digit (for example, 10 to 0).
          const flip = previous.length !== digits.length || old !== digit;
          return (
            <span className={styles.digit} key={place}>
              {digit}
              {flip && (
                <span className={styles.fold} data-old={old} data-new={digit}>
                  <span>{old}</span>
                </span>
              )}
            </span>
          );
        })}
      </span>
    </span>
  );
}
