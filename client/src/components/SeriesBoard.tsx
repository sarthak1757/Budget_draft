import { Crown, Trophy } from "lucide-react";
import { m } from "motion/react";
import { currentGameNumber, isSeriesOver, seriesStandings, winsNeeded, type SeriesState } from "@budget-draft/shared";
import { SPRING } from "../lib/motion";
import { Avatar } from "./Avatar";
import { ICON_STROKE, Label } from "./brand/primitives";

// Best of 3: the running score, shown above the board, between games, and
// as the series winner at the end.

function namesOf(series: SeriesState, ids: string[]): string {
  return series.players
    .filter((player) => ids.includes(player.id))
    .map((player) => player.name)
    .join(" & ");
}

// One line above the board: "Best of 3 · Game 2 · Asha 1 – Ben 0".
export function SeriesStrip({ series }: { series: SeriesState }) {
  const score = seriesStandings(series)
    .map((player) => `${player.name} ${player.wins}`)
    .join(" – ");
  return (
    <p className="mb-4 flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1 text-center" aria-label="Series score">
      <Label className="text-gold">Best of {series.bestOf}</Label>
      <Label className="text-ivory">
        Game {currentGameNumber(series)} of {series.bestOf}
      </Label>
      {score !== "" && <Label className="text-mist">{score}</Label>}
    </p>
  );
}

// Wins as filled dots, out of the wins needed to take the series.
function WinPips({ wins, needed }: { wins: number; needed: number }) {
  const pips = [];
  for (let index = 0; index < Math.max(needed, wins); index++) {
    pips.push(<span key={index} className={`size-3 rounded-full ${index < wins ? "bg-gold" : "ring-1 ring-mist/60"}`} />);
  }
  return (
    <span className="flex items-center gap-1.5" aria-label={`${wins} ${wins === 1 ? "win" : "wins"}`}>
      {pips}
    </span>
  );
}

// The scoreboard between games (and under the series winner).
export function SeriesScoreboard({ series, viewerId }: { series: SeriesState; viewerId: string | null }) {
  const over = isSeriesOver(series);
  const needed = winsNeeded(series.bestOf);
  return (
    <section className="grid gap-4 rounded-[1.75rem] bg-ink-raised p-5 ring-1 ring-mist/15 sm:p-6" aria-labelledby="series-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="series-title">
          <Label className="text-ivory">
            Best of {series.bestOf} · {over ? "final score" : `after game ${series.gamesPlayed} of ${series.bestOf}`}
          </Label>
        </h2>
        {!over && <Label className="text-mist/80">First to {needed} wins</Label>}
      </div>
      <ol className="grid gap-3">
        {seriesStandings(series).map((player) => (
          <li key={player.id} className="flex min-h-11 items-center gap-3">
            <Avatar name={player.name} avatar={player.avatar} size="sm" />
            <span className="display-serif min-w-0 truncate text-2xl text-ivory">{player.name}</span>
            {player.id === viewerId && <Label className="shrink-0 text-mist/80">You</Label>}
            {series.winnerIds.includes(player.id) && (
              <Crown size={16} strokeWidth={ICON_STROKE} className="shrink-0 text-gold" aria-label="Series winner" />
            )}
            <span className="ml-auto flex shrink-0 items-center gap-3">
              <WinPips wins={player.wins} needed={needed} />
              <span className="display-serif w-6 text-right text-2xl text-ivory tabular-nums">{player.wins}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// The end of the series: the winner, huge.
export function SeriesWinner({ series }: { series: SeriesState }) {
  const shared = series.winnerIds.length > 1;
  return (
    <section className="grid gap-3" aria-live="polite">
      <h1 className="grid gap-3">
        <Label className="flex items-center gap-2 text-gold">
          <Trophy size={14} strokeWidth={ICON_STROKE} aria-hidden />
          Series winner{shared && " · shared"}
        </Label>
        <m.span
          className="display-serif block origin-bottom-left text-6xl break-words text-ivory sm:text-8xl"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={SPRING.pop}
        >
          {namesOf(series, series.winnerIds)}
        </m.span>
      </h1>
      {/* The confetti comes from the last game's results just below. */}
      <p className="text-mist">
        {series.gamesPlayed} {series.gamesPlayed === 1 ? "game" : "games"} played.
      </p>
    </section>
  );
}
