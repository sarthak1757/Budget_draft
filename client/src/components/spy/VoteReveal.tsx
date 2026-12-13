import { m, useReducedMotion } from "motion/react";
import { Sparkle, UserRound, VenetianMask } from "lucide-react";
import { useEffect, useState } from "react";
import { SPY_NO_IMPOSTER, type SpyVoteResult } from "@budget-draft/shared";
import { playSound } from "../../store/soundStore";
import { Avatar } from "../Avatar";
import { ICON_STROKE, Label } from "../brand/primitives";
import type { SpyPlayerLook } from "./types";

const SUSPENSE_MS = 1600; // the tally fills, then the verdict
const FLIP_DELAY_S = 0.7; // the spotlight comes up, then the role card turns over
const STAMP_DELAY_MS = 1500; // ...and the stamp lands on it

// The vote result: the tally fills in, a pause, then who's out and what they were.
export function VoteReveal({ result, players }: { result: SpyVoteResult; players: SpyPlayerLook[] }) {
  const reduce = useReducedMotion() === true;
  const [verdict, setVerdict] = useState(reduce);
  useEffect(() => {
    if (reduce) {
      return;
    }
    playSound("suspense");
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

  // The stamp's sound, as it lands (mute is handled by playSound).
  useEffect(() => {
    if (!verdict || out === undefined) {
      return;
    }
    const timer = setTimeout(() => playSound(isSpy ? "imposter" : "citizen"), reduce ? 0 : STAMP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [verdict, out, isSpy, reduce]);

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
              className="reveal-spotlight relative grid w-full justify-items-center gap-4 rounded-[1.75rem] pt-4 pb-2 text-center"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5 }}
            >
              <m.span
                initial={reduce ? false : { opacity: 0, scale: 0.6, y: -12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 220, damping: 16 }}
              >
                <Avatar name={out.name} avatar={out.avatar} size="lg" />
              </m.span>
              <p className="display-serif text-4xl text-ivory">{out.name} is out</p>
              {/* Their role card turns over, then the stamp lands on it. */}
              <span className="relative block h-32 w-48 [perspective:900px]">
                <m.span
                  className="relative block size-full [transform-style:preserve-3d]"
                  initial={reduce ? false : { rotateY: 0 }}
                  animate={{ rotateY: 180 }}
                  transition={reduce ? { duration: 0 } : { delay: FLIP_DELAY_S, duration: 0.7, ease: "easeInOut" }}
                >
                  <span className="absolute inset-0 grid place-items-center rounded-2xl bg-ink-raised ring-1 ring-mist/30 [backface-visibility:hidden]">
                    <span className="card-back-pattern grid size-[80%] place-items-center rounded-xl ring-1 ring-gold/40">
                      <Sparkle size={22} strokeWidth={ICON_STROKE} className="text-gold" aria-hidden />
                    </span>
                  </span>
                  <span
                    className={`absolute inset-0 grid place-items-center rounded-2xl [backface-visibility:hidden] [transform:rotateY(180deg)] ${isSpy ? "bg-gold text-ink" : "bg-ivory text-ink"}`}
                  >
                    {isSpy ? (
                      <VenetianMask size={44} strokeWidth={ICON_STROKE} aria-hidden />
                    ) : (
                      <UserRound size={44} strokeWidth={ICON_STROKE} aria-hidden />
                    )}
                  </span>
                </m.span>
                <m.span
                  className={`display-serif absolute inset-x-0 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-lg border-4 px-3 py-0.5 text-3xl tracking-[0.12em] uppercase ${isSpy ? "border-ink bg-gold text-ink shadow-lg" : "border-ink bg-ivory text-ink shadow-lg"}`}
                  initial={reduce ? false : { scale: 2.8, rotate: -22, opacity: 0 }}
                  animate={{ scale: 1, rotate: -9, opacity: 1 }}
                  transition={reduce ? { duration: 0 } : { delay: STAMP_DELAY_MS / 1000, type: "spring", stiffness: 520, damping: 15 }}
                >
                  {isSpy ? "Imposter" : "Citizen"}
                </m.span>
              </span>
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
export const VOTE_REVEAL_MS = SUSPENSE_MS + STAMP_DELAY_MS + 600;
