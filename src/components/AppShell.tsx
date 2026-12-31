import Link from "next/link";
import type { PropsWithChildren, ReactNode } from "react";
import { APP_NAME } from "../config/app";
import styles from "./AppShell.module.css";

type AppShellProps = PropsWithChildren<{
  badge?: ReactNode;
  actions?: ReactNode;
}>;

export function AppShell({ children, badge, actions }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link className={styles.home} href="/" aria-label={`${APP_NAME} home`}>
          <span className="wordmark">{APP_NAME}</span>
        </Link>
        <Link className={styles.crew} href="/crew">Crew</Link>
        {badge}
      </header>
      <main className={styles.content}>{children}</main>
      {actions && <footer className={styles.actions}>{actions}</footer>}
    </div>
  );
}
