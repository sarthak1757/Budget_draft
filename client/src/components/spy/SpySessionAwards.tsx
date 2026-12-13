import { Crown, Search, Target } from "lucide-react";
import { spySessionAwards, type SpyScoreboardEntry } from "@budget-draft/shared";
import { ICON_STROKE, Label } from "../brand/primitives";

// End-of-session stats, from the scoreboard that carries over between games.
export function SpySessionAwards({ entries }: { entries: SpyScoreboardEntry[] }) {
  const { bestImposter, bestDetective, mostSuspected } = spySessionAwards(entries);
  const awards = [
    bestImposter && {
      key: "imposter",
      Icon: Crown,
      title: "Best imposter",
      entry: bestImposter,
      detail: `${bestImposter.imposterWins} ${bestImposter.imposterWins === 1 ? "win" : "wins"} in ${bestImposter.imposterGames} as imposter`,
    },
    bestDetective && {
      key: "detective",
      Icon: Search,
      title: "Best detective",
      entry: bestDetective,
      detail: `${bestDetective.correctVotes} right ${bestDetective.correctVotes === 1 ? "vote" : "votes"}`,
    },
    mostSuspected && {
      key: "suspected",
      Icon: Target,
      title: "Most votes received",
      entry: mostSuspected,
      detail: `${mostSuspected.votesReceived} ${mostSuspected.votesReceived === 1 ? "vote" : "votes"} against`,
    },
  ].filter((award) => award !== null);
  if (awards.length === 0) {
    return null;
  }
  return (
    <ul className="grid gap-2 sm:grid-cols-3" aria-label="Session awards">
      {awards.map(({ key, Icon, title, entry, detail }) => (
        <li key={key} className="grid gap-1 rounded-2xl bg-ink-raised p-3 ring-1 ring-mist/20">
          <span className="flex items-center gap-2 text-gold">
            <Icon size={16} strokeWidth={ICON_STROKE} aria-hidden />
            <Label className="text-gold">{title}</Label>
          </span>
          <span className="display-serif truncate text-2xl text-ivory">{entry.name}</span>
          <span className="text-xs text-mist">{detail}</span>
        </li>
      ))}
    </ul>
  );
}
