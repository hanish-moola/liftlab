"use client";

import { useSyncExternalStore } from "react";
import { choices, setTheme } from "./theme";
import s from "./AppShell.module.css";

function subscribe(update: () => void) {
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function Appearance() {
  const selected = useSyncExternalStore(subscribe,
    () => document.documentElement.dataset.theme ?? "system", () => "system");
  return <section>
    <h2 className="eyebrow" id="appearance">Appearance</h2>
    <div className={s.choices} role="group" aria-labelledby="appearance">
      {choices.map(theme => <button key={theme} aria-pressed={selected === theme}
        onClick={() => setTheme(theme)}>{theme[0]!.toUpperCase() + theme.slice(1)}</button>)}
    </div>
  </section>;
}
