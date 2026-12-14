import type { GameType } from "@budget-draft/shared";
import { BD, SPY } from "./routes";

export interface HubGame {
  gameType: GameType;
  to: string;
  title: string;
  emoji: string;
  description: string;
  tags: string[];
}

// The cards on GameVerse's home page, in order.
export const HUB_GAMES: HubGame[] = [
  {
    gameType: "budget-draft",
    to: BD,
    title: "Budget Draft",
    emoji: "💸",
    description: "Build the best team with $20. Items are revealed one at a time: buy or pass.",
    tags: ["2–4 players", "Online", "Pass & play", "Bots"],
  },
  {
    gameType: "spy",
    to: SPY,
    title: "Spy",
    emoji: "🕵️",
    description: "Everyone knows the secret word except the imposter. Give one-word clues, then vote out the faker.",
    tags: ["3–20 players", "Online", "Pass & play"],
  },
];
