import { z } from "zod";
import { MAX_PLAYERS } from "../games/budget-draft/constants";

// Every game GameVerse hosts. A room plays exactly one of them, for its whole life.
export const GAME_TYPES = ["budget-draft", "spy"] as const;
export type GameType = (typeof GAME_TYPES)[number];
export const gameTypeSchema = z.enum(GAME_TYPES);

// Seats in one online room.
export const SPY_MAX_PLAYERS = 10;
export const MAX_PLAYERS_BY_GAME: Record<GameType, number> = {
  "budget-draft": MAX_PLAYERS,
  spy: SPY_MAX_PLAYERS,
};

// Where each game lives in the app (/budget-draft/..., /spy/...).
export function gamePath(gameType: GameType): string {
  return `/${gameType}`;
}
