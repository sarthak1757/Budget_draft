import { m, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { SPY_NO_IMPOSTER, type SpyVoteResult } from "@budget-draft/shared";
import { Avatar } from "../Avatar";
import { Label } from "../brand/primitives";
import type { SpyPlayerLook } from "./types";

const SUSPENSE_MS = 1600; // the tally fills, then the verdict

// The vote result: the tally fills in, a pause, then who's out and what they were.
export function VoteReveal({ result, players }: { result: SpyVoteResult; players: SpyPlayerLook[] }) {
  const reduce = useReducedMotion() === true;
  const [verdict, setVerdict] = useState(reduce);
  useEffect(() => {
    if (reduce) {
      return;
    }
    const timer = setTimeout(() => setVerdict(true), SUSPENSE_MS);
    return () => clearTimeout(timer);
  }, [reduce]);

  const byId = new Map(players.map((player) => [player.id, player]));
  const rows = Object.entries(result.tally)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const most = rows[0]?.[1] ?? 1;
  const out = result.eliminatedId === null ? undefined : byId.get(result.eliminatedId);
  const isSpy = result.eliminatedRole === "spy";

  return (
    <div className="grid gap-6">
      <ul className="grid gap-2" aria-label="Votes">
        {rows.map(([playerId, count], index) => {
          const player = byId.get(playerId);
          const label = playerId === SPY_NO_IMPOSTER ? "No imposter" : (player?.name ?? "?");
          const voters = Object.entries(result.votes)
            .filter(([, target]) => target === playerId)
            .map(([voter]) => byId.get(voter)?.name ?? "?");
          return (
            <li key={playerId} className="grid gap-1">
              <span className="flex items-center gap-2">
                {player ? <Avatar name={player.name} avatar={player.avatar} size="xs" /> : <span className="size-6" aria-hidden />}
                <span className="flex-1 truncate text-ivory">{label}</span>
                <span className="display-serif text-2xl text-ivory tabular-nums">{count}</span>
              </span>
              <span className="block h-2 overflow-hidden rounded-full bg-ink-hover">
                <m.span
                  className="block h-full rounded-full bg-gold"
                  initial={{ width: reduce ? `${(count / most) * 100}%` : 0 }}
                  animate={{ width: `${(count / most) * 100}%` }}
                  transition={{ duration: 0.6, delay: reduce ? 0 : 0.2 + index * 0.15, ease: "easeOut" }}
                />
              </span>
              <span className="text-xs text-mist">from {voters.join(", ")}</span>
            </li>
          );
        })}
        {rows.length === 0 && <li className="text-mist">Nobody voted.</li>}
      </ul>

      <div className="grid min-h-40 place-items-center" aria-live="polite">
        {verdict &&
          (out ? (
            <m.div
              className="grid justify-items-center gap-3 text-center"
              initial={reduce ? false : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 220, damping: 16 }}
            >
              <Avatar name={out.name} avatar={out.avatar} size="lg" />
              <p className="display-serif text-4xl text-ivory">{out.name} is out</p>
              <m.span
                className={`display-serif rounded-full px-5 py-1 text-3xl ${isSpy ? "bg-gold text-ink" : "bg-ivory text-ink"}`}
                initial={reduce ? false : { rotate: -12, scale: 2.2, opacity: 0 }}
                animate={{ rotate: -4, scale: 1, opacity: 1 }}
                transition={{ delay: reduce ? 0 : 0.5, type: "spring", stiffness: 400, damping: 18 }}
              >
                {isSpy ? "A spy!" : "A citizen"}
              </m.span>
            </m.div>
          ) : result.noImposter ? (
            <m.div
              className="grid justify-items-center gap-2 text-center"
              initial={reduce ? false : { opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <p className="display-serif text-4xl text-ivory">“No imposter”</p>
              <Label className="text-mist">Most of you think there isn't one</Label>
            </m.div>
          ) : (
            <m.div
              className="grid justify-items-center gap-2 text-center"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <p className="display-serif text-4xl text-ivory">It's a tie</p>
              <Label className="text-mist">Nobody is out this round</Label>
            </m.div>
          ))}
      </div>
    </div>
  );
}

// How long to wait before offering "Continue" after a reveal.
export const VOTE_REVEAL_MS = SUSPENSE_MS + 800;
