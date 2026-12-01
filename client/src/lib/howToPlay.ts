import { MessageCircle, Scale, ShoppingBag, Trophy, VenetianMask, Vote, Wallet, type LucideIcon } from "lucide-react";
import type { GameType } from "@budget-draft/shared";
import {
  BENCH_RATING,
  DEFAULT_SETTINGS,
  GUESS_OPTION_COUNT,
  LEFTOVER_POINTS_PER_DOLLAR,
  MAX_PRICE,
  MIN_PRICE,
  POINTS_CORRECT_VOTE,
  POINTS_SPY_GUESSED,
  POINTS_SPY_SURVIVED,
  SPY_MAX_PLAYERS,
  SPY_MIN_PLAYERS,
} from "@budget-draft/shared";

export interface HelpCard {
  Icon: LucideIcon;
  title: string;
  text: string;
}

const budget = DEFAULT_SETTINGS.startingBudget;
const slots = DEFAULT_SETTINGS.slotCount;

// Built from the game's constants, so the help can't drift from the rules.
export const HOW_TO_PLAY_CARDS: HelpCard[] = [
  {
    Icon: Wallet,
    title: `$${budget} for ${slots} slots`,
    text: `Items are shown one at a time, each with a price ($${MIN_PRICE}–$${MAX_PRICE}) and a rating. Build the best team you can afford.`,
  },
  {
    Icon: ShoppingBag,
    title: "Buy or pass",
    text: "On your turn, BUY the item or PASS it to the next player. The first one to buy gets it. Nobody wants it? It's gone.",
  },
  {
    Icon: Scale,
    title: "Keep $1 per empty slot",
    text: "You must always be able to fill your team, so you can't spend the last $1 for each empty slot. The board shows how much you can spend.",
  },
  {
    Icon: Trophy,
    title: "Highest score wins",
    text: `Your score is the total rating of your team, plus ${LEFTOVER_POINTS_PER_DOLLAR} point per dollar left over. Slots still empty at the end get a bench player rated ${BENCH_RATING}.`,
  },
];

export const SPY_HOW_TO_PLAY_CARDS: HelpCard[] = [
  {
    Icon: VenetianMask,
    title: "Everyone but the spy knows the word",
    text: `${SPY_MIN_PLAYERS}–${SPY_MAX_PLAYERS} players. Look at your secret card. The spy only sees "You are the spy": no word, no category. With Undercover, spies get a similar word and don't know it.`,
  },
  {
    Icon: MessageCircle,
    title: "One-word clues",
    text: "Take turns giving one word that hints at the secret. Too obvious and the spy catches on; too vague and you look like the spy.",
  },
  {
    Icon: Vote,
    title: "Vote out the spy",
    text: `Everyone votes for who they suspect. The most votes is out and their role is revealed; a tie means nobody is. A caught spy can still win by guessing the word from ${GUESS_OPTION_COUNT}.`,
  },
  {
    Icon: Trophy,
    title: "Who wins",
    text: `Citizens win once every spy is out. Spies win if they equal the citizens. Points: +${POINTS_CORRECT_VOTE} per right vote, +${POINTS_SPY_SURVIVED} per vote a spy survives, +${POINTS_SPY_GUESSED} for a correct guess.`,
  },
];

// Each game's cards. A game without its own yet has none.
export const HOW_TO_PLAY_BY_GAME: Partial<Record<GameType, HelpCard[]>> = {
  "budget-draft": HOW_TO_PLAY_CARDS,
  spy: SPY_HOW_TO_PLAY_CARDS,
};

// Kept in a separate module (see howToPlaySeen.ts); re-exported for convenience.
export { hasSeenHowToPlay, markHowToPlaySeen } from "./howToPlaySeen";
