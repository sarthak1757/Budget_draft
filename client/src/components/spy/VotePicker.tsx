import { Avatar } from "../Avatar";
import type { SpyPlayerLook } from "./types";

// Pick who to vote out: everyone still in, except yourself.
export function VotePicker({
  players,
  voterId,
  selectedId,
  onVote,
  disabled = false,
}: {
  players: SpyPlayerLook[];
  voterId: string;
  selectedId: string | null;
  onVote: (targetId: string) => void;
  disabled?: boolean;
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
    </ul>
  );
}
