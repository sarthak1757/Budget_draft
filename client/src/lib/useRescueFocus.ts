import { useEffect, useRef } from "react";

// When a screen replaces the one that had focus (the lobby turns into the
// board, the board into the vote), the focused button disappears and focus
// falls back to <body>: a keyboard user starts again from the top of the page
// and a screen reader says nothing. This puts focus on the new screen's
// heading instead (give it tabIndex={-1}), so the next Tab is the first
// control on that screen. Focus that is still somewhere useful is left alone.
export function useRescueFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) {
      ref.current?.focus({ preventScroll: true });
    }
  }, []);
  return ref;
}
