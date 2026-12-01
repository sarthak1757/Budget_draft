import { AnimatePresence, m } from "motion/react";
import type { SpyClue } from "@budget-draft/shared";
import { enterTransition } from "../../lib/motion";
import { Avatar } from "../Avatar";
import { Label } from "../brand/primitives";
import type { SpyPlayerLook } from "./types";

interface ClueChainProps {
  clues: SpyClue[];
  players: SpyPlayerLook[];
  round: number;
  spoken: boolean; // pass-and-play: clues were said out loud, not typed
  currentPlayerId: string | null;
}

// This round's clues in order, as a chain of chips, with earlier rounds above.
export function ClueChain({ clues, players, round, spoken, currentPlayerId }: ClueChainProps) {
  const byId = new Map(players.map((player) => [player.id, player]));
  const rounds = [...new Set(clues.map((clue) => clue.round))].filter((r) => r !== round);
  const current = clues.filter((clue) => clue.round === round);
  const waiting = currentPlayerId === null ? undefined : byId.get(currentPlayerId);

  return (
    <div className="grid gap-4">
      {rounds.map((r) => (
        <div key={r} className="grid gap-2 opacity-60">
          <Label className="text-mist/80">Round {r}</Label>
          <ol className="flex flex-wrap gap-2">
            {clues
              .filter((clue) => clue.round === r)
              .map((clue, index) => (
                <ClueChip key={index} clue={clue} player={byId.get(clue.playerId)} spoken={spoken} />
              ))}
          </ol>
        </div>
      ))}
      <ol className="flex flex-wrap items-center gap-2" aria-label={`Round ${round} clues`}>
        <AnimatePresence initial={false}>
          {current.map((clue, index) => (
            <m.li
              key={`${clue.playerId}-${index}`}
              initial={{ opacity: 0, x: -12, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              transition={enterTransition}
            >
              <ClueChip clue={clue} player={byId.get(clue.playerId)} spoken={spoken} />
            </m.li>
          ))}
        </AnimatePresence>
        {waiting && (
          <li className="flex items-center gap-2 rounded-full px-3 py-1.5 text-sm text-mist border border-dashed border-gold/70">
            <Avatar name={waiting.name} avatar={waiting.avatar} size="xs" />
            <span className="animate-pulse">{waiting.name}…</span>
          </li>
        )}
        {current.length === 0 && !waiting && <li className="text-sm text-mist">No clues yet.</li>}
      </ol>
    </div>
  );
}

function ClueChip({ clue, player, spoken }: { clue: SpyClue; player: SpyPlayerLook | undefined; spoken: boolean }) {
  const name = player?.name ?? "?";
  return (
    <span className="flex items-center gap-2 rounded-full bg-ink-raised py-1.5 pr-3 pl-1.5 ring-1 ring-mist/25">
      <Avatar name={name} avatar={player?.avatar} size="xs" />
      <span className="sr-only">{name}:</span>
      {clue.text !== null ? <span className="text-ivory">{clue.text}</span> : <span className="text-mist">{spoken ? name : "—"}</span>}
    </span>
  );
}
