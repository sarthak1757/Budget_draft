import type { SpyRole, SpyWinner } from "@budget-draft/shared";
import { Avatar } from "../Avatar";
import { ConfettiBurst } from "../ConfettiBurst";
import { Label } from "../brand/primitives";
import { Card, CardTitle } from "../ui";
import type { SpyPlayerLook } from "./types";

interface SpyResultsProps {
  winner: SpyWinner;
  secretWord: string;
  categoryName: string;
  players: SpyPlayerLook[];
  scores: Record<string, number>;
  roleOf: (playerId: string) => SpyRole | null;
  wordOf?: (playerId: string) => string | null; // Undercover: show what each spy was told
}

// The end of a game: who won, the word, and everyone's role.
const WINNER_LABEL: Record<SpyWinner, string> = { spies: "The imposters win", citizens: "The citizens win", nobody: "Nobody wins" };
const WINNER_TITLE: Record<SpyWinner, string> = { spies: "Imposters 🕵️", citizens: "Citizens 🎉", nobody: "Nobody 🤷" };

export function SpyResults({ winner, secretWord, categoryName, players, scores, roleOf, wordOf }: SpyResultsProps) {
  return (
    <div className="grid gap-4">
      {winner !== "nobody" && <ConfettiBurst />}
      <div className="grid justify-items-center gap-2 py-4 text-center">
        <Label className="text-gold">{WINNER_LABEL[winner]}</Label>
        <p className="display-serif text-5xl text-ivory sm:text-7xl">{WINNER_TITLE[winner]}</p>
        {winner === "nobody" && <p className="text-mist">There was no imposter, and a citizen was voted out.</p>}
        <p className="text-mist">
          The word was <span className="display-serif text-2xl text-ivory">{secretWord}</span>, from {categoryName}
        </p>
      </div>
      <Card className="grid gap-3">
        <CardTitle>Roles</CardTitle>
        <ul className="grid">
          {players.map((player) => {
            const role = roleOf(player.id);
            const word = wordOf?.(player.id) ?? null;
            return (
              <li key={player.id} className="flex items-center gap-3 border-t border-mist/15 py-2">
                <Avatar name={player.name} avatar={player.avatar} size="sm" />
                <span className={`min-w-0 flex-1 truncate ${player.alive ? "text-ivory" : "text-mist line-through"}`}>{player.name}</span>
                {role === "spy" && word !== null && <span className="text-xs text-mist">had “{word}”</span>}
                <Label className={role === "spy" ? "rounded-full bg-gold px-2 py-0.5 text-ink" : "text-mist"}>
                  {role === "spy" ? "Imposter" : "Citizen"}
                </Label>
                <span className="display-serif w-10 text-right text-2xl text-ivory tabular-nums">+{scores[player.id] ?? 0}</span>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
