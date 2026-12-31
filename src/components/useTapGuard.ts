import { useLayoutEffect, useRef, type MouseEvent } from "react";

// Ignore a second tap landing on the next dialog or its backdrop.
// Keyboard and assistive activations have detail 0.
export function useTapGuard(screen: string) {
  const opened = useRef(-Infinity);
  useLayoutEffect(() => { opened.current = performance.now(); }, [screen]);
  return (event: MouseEvent) => {
    if (event.detail && performance.now() - opened.current < 400) event.stopPropagation();
  };
}
