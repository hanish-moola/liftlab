import Link from "next/link";
import type { PropsWithChildren, ReactNode, Ref } from "react";
import { APP_NAME } from "../config/app";
import styles from "./AppShell.module.css";

const tabs = [
  ["Today", "/"], ["Journal", "/ring"], ["Circle", "/crew"], ["You", "/?tab=you"],
] as const;

type AppShellProps = PropsWithChildren<{
  active: typeof tabs[number][0];
  badge?: ReactNode;
  actions?: ReactNode;
  mainRef?: Ref<HTMLElement>;
  busy?: boolean;
  cover?: "today" | "lift";
  onBoardTab?: (tab: "Today" | "You") => void;
}>;

export function AppShell({ children, active, badge, actions, mainRef, busy, cover, onBoardTab }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <header className={cover ? styles.header + " " + styles[cover] : styles.header}>
        <Link className={styles.home} href="/" aria-label={`${APP_NAME} home`}
          onNavigate={onBoardTab ? event => {
            event.preventDefault();
            onBoardTab("Today");
          } : undefined}>{APP_NAME}</Link>
        {badge && <div className="eyebrow">{badge}</div>}
      </header>
      <main ref={mainRef} tabIndex={-1} aria-busy={busy}>{children}</main>
      {actions && <footer>{actions}</footer>}
      <nav className={styles.tabs} aria-label="Main">
        {tabs.map(([tab, href]) => (
          <Link key={tab} href={href} aria-label={tab} aria-current={tab === active ? "page" : undefined}
            onNavigate={onBoardTab && (tab === "Today" || tab === "You") ? event => {
              event.preventDefault();
              onBoardTab(tab);
            } : undefined}>
            <span>{tab}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
