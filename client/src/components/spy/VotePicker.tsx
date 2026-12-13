import { CircleSlash } from "lucide-react";
import { SPY_NO_IMPOSTER } from "@budget-draft/shared";
import { Avatar } from "../Avatar";
import { ICON_STROKE } from "../brand/primitives";
import type { SpyPlayerLook } from "./types";

// Pick who to vote out: everyone still in, except yourself. Chaos adds "No imposter".
export function VotePicker({
  players,
  voterId,
  selectedId,
  onVote,
  disabled = false,
  noImposter = false,
}: {
  players: SpyPlayerLook[];
  voterId: string;
  selectedId: string | null;
  onVote: (targetId: string) => void;
  disabled?: boolean;
  noImposter?: boolean;
}) {
  const choices = players.filter((player) => player.alive && player.id !== voterId);
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Vote for a player">
      {choices.map((player) => {
        const selected = player.id === selectedId;
        return (
          <li key={player.id}>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => onVote(player.id)}
              className={`flex w-full items-center gap-2 rounded-2xl px-3 py-3 text-left transition ${selected ? "bg-gold text-ink" : "bg-ink-raised text-ivory ring-1 ring-mist/30 hover:ring-gold"} disabled:opacity-60`}
            >
              <Avatar name={player.name} avatar={player.avatar} size="sm" />
              <span className="min-w-0 flex-1 truncate">{player.name}</span>
            </button>
          </li>
        );
      })}
      {noImposter && (
        <li className="col-span-2 sm:col-span-3">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={selectedId === SPY_NO_IMPOSTER}
            onClick={() => onVote(SPY_NO_IMPOSTER)}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-3 py-3 transition ${selectedId === SPY_NO_IMPOSTER ? "bg-gold text-ink" : "bg-ink-raised text-ivory ring-1 ring-dashed ring-mist/40 hover:ring-gold"} disabled:opacity-60`}
          >
            <CircleSlash size={18} strokeWidth={ICON_STROKE} aria-hidden />
            No imposter
          </button>
        </li>
      )}
    </ul>
  );
}
