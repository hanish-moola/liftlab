"use client";

import { useRef, type ReactNode } from "react";

export function ConsentForm({ children }: { children: ReactNode }) {
  const zone = useRef<HTMLInputElement>(null);
  return <form action="/api/auth/connect" method="post" onSubmit={() => {
    if (zone.current) zone.current.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }}>
    <input ref={zone} type="hidden" name="zone" defaultValue="UTC" />
    <script dangerouslySetInnerHTML={{ __html:
      'document.currentScript.previousElementSibling.value=Intl.DateTimeFormat().resolvedOptions().timeZone' }} />
    {children}
  </form>;
}
