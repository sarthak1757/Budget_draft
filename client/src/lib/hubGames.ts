import { BD } from "./routes";

export interface HubGame {
  to: string;
  title: string;
  emoji: string;
  description: string;
  tags: string[];
}

// The cards on GameVerse's home page, in order.
export const HUB_GAMES: HubGame[] = [
  {
    to: BD,
    title: "Budget Draft",
    emoji: "💸",
    description: "Build the best team with $20. Items are revealed one at a time: buy or pass.",
    tags: ["2–4 players", "Online", "Pass & play", "Bots"],
  },
];
