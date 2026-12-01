import { CircleHelp } from "lucide-react";
import type { GameType } from "@budget-draft/shared";
import { useShortcuts } from "../lib/shortcuts";
import { useHelpStore } from "../store/helpStore";
import { ICON_STROKE } from "./brand/primitives";

// The "?" in the header. Pressing ? on a keyboard opens it too.
export function HelpButton({ game }: { game: GameType }) {
  const showCards = useHelpStore((store) => store.show);
  const show = () => showCards(game);
  useShortcuts({ "?": show });
  return (
    <button
      type="button"
      onClick={show}
      aria-label="How to play"
      aria-keyshortcuts="?"
      title="How to play (?)"
      className="grid size-11 place-items-center rounded-full text-mist ring-1 ring-mist/60 hover:bg-ink-hover"
    >
      <CircleHelp size={16} strokeWidth={ICON_STROKE} aria-hidden />
    </button>
  );
}
