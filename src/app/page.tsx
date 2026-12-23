import Link from "next/link";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { FlipNumber } from "../components/FlipNumber";
import { SampleBadge } from "../components/SampleBadge";
import { SAFETY_NOTICE } from "../components/copy";
import styles from "./page.module.css";

export default function Home() {
  return (
    <AppShell badge={<span className={styles.label}>Play points only</span>}>
      <div className={styles.landing}>
        <div className={styles.intro}>
          <h1>Over or under?</h1>
          <p>Call over or under on past workouts, then see what the gym log says.</p>
        </div>

        <figure className={styles.board}>
          <figcaption>
            <SampleBadge />
            <span>Incline press · 80 lb</span>
          </figcaption>
          <div className={styles.line}>
            <span className={styles.label}>Line</span>
            <FlipNumber value={8.5} />
            <span className={styles.label}>Reps</span>
          </div>
          <p>9 reps wins the over. 14 wins the same.</p>
        </figure>

        <div className={styles.actions}>
          <Button href="/replay">
            Try with sample data <span aria-hidden="true">→</span>
          </Button>
          <Button variant="secondary" disabled aria-describedby="hevy-status">
            Connect Hevy
          </Button>
          <p id="hevy-status">Hevy connection isn’t built yet.</p>
          <Link className={styles.ring} href="/ring">View the sample Rust Ring</Link>
        </div>

        <p className={styles.notice}>{SAFETY_NOTICE}</p>
      </div>
    </AppShell>
  );
}
