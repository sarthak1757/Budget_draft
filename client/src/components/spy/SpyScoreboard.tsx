import type { SpyScoreboardEntry } from "@budget-draft/shared";
import { Label } from "../brand/primitives";

// Points across games (rematches online, or games on this phone).
export function SpyScoreboard({ entries, highlightId }: { entries: SpyScoreboardEntry[]; highlightId?: string | null }) {
  const sorted = [...entries].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  if (sorted.length === 0) {
    return <p className="text-sm text-mist">No games yet.</p>;
  }
  return (
    <ol className="grid">
      {sorted.map((entry, index) => (
        <li
          key={entry.playerId}
          className={`flex items-center gap-3 border-t border-mist/15 py-2 ${entry.playerId === highlightId ? "text-gold" : "text-ivory"}`}
        >
          <Label className="w-6 text-mist/80">{index + 1}</Label>
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          <span className="text-xs text-mist">
            {entry.games} {entry.games === 1 ? "game" : "games"}
          </span>
          <span className="display-serif w-10 text-right text-2xl tabular-nums">{entry.points}</span>
        </li>
      ))}
    </ol>
  );
}
