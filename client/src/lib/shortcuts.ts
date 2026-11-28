import { useEffect, useRef } from "react";

// Desktop keyboard shortcuts: B = buy, P = pass, 1/2/5 = quick bids, ? = help.
// Keys are matched on `event.key`, lower-cased, so B and b both work.

export type ShortcutMap = Partial<Record<string, () => void>>;

// The parts of a keydown we look at (a plain object in tests).
export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
  target: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
}

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

// True while typing somewhere: a field, a select or editable text.
export function isTypingTarget(target: KeyEventLike["target"]): boolean {
  if (target === null || typeof target !== "object") {
    return false;
  }
  const element = target as { tagName?: unknown; isContentEditable?: unknown };
  return (typeof element.tagName === "string" && TYPING_TAGS.has(element.tagName)) || element.isContentEditable === true;
}

// The shortcut a keydown should run, or null to leave the key alone:
// not while typing, not with Ctrl/Cmd/Alt (browser shortcuts), not for a held-down key,
// and not while a dialog is open (it has its own buttons, and B mustn't buy behind it).
export function shortcutFor(event: KeyEventLike, shortcuts: ShortcutMap, dialogOpen: boolean): (() => void) | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || dialogOpen) {
    return null;
  }
  if (isTypingTarget(event.target)) {
    return null;
  }
  return shortcuts[event.key.toLowerCase()] ?? null;
}

function anyDialogOpen(): boolean {
  return document.querySelector("dialog[open]") !== null;
}

// Listens for the given shortcuts while the component is on screen.
// The latest map is always used, so handlers can close over fresh state.
export function useShortcuts(shortcuts: ShortcutMap, enabled = true): void {
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });
  useEffect(() => {
    if (!enabled) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      const run = shortcutFor(event, latest.current, anyDialogOpen());
      if (run !== null) {
        event.preventDefault();
        run();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
