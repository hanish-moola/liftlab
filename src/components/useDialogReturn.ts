import { useLayoutEffect, useRef } from "react";

// Keep the destination through a sequence of dialogs. A native close can
// leave focus inside the hidden dialog until React removes it, and the
// original trigger may have become a receipt by then.
export function useDialogReturn(targetId: string | null | undefined) {
  const previous = useRef(targetId);
  useLayoutEffect(() => {
    const id = previous.current;
    previous.current = targetId;
    if (!id || targetId) return;

    // Respect native restoration and anyone who already moved focus.
    const active = document.activeElement;
    if (!active || active === document.body || active.matches(":disabled")) {
      document.getElementById(id)?.focus();
    }
  }, [targetId]);
}
