import {
  Award,
  Bot,
  Dices,
  Drama,
  Globe,
  Library,
  Lightbulb,
  MessageCircle,
  MessagesSquare,
  PenLine,
  Scale,
  ShoppingBag,
  Siren,
  Smartphone,
  Trophy,
  VenetianMask,
  Vote,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { GameType } from "@budget-draft/shared";
import {
  BENCH_RATING,
  CUSTOM_WORDS_MAX,
  CUSTOM_WORDS_MIN,
  DEFAULT_POOL_SIZE,
  DEFAULT_SETTINGS,
  GUESS_OPTION_COUNT,
  LEFTOVER_POINTS_PER_DOLLAR,
  MAX_DISCUSSION_MINUTES,
  MAX_PRICE,
  MIN_DISCUSSION_MINUTES,
  MIN_PRICE,
  POINTS_CORRECT_VOTE,
  POINTS_SPY_GUESSED,
  POINTS_SPY_SURVIVED,
  SOLO_MAX_AI,
  SOLO_MIN_AI,
  SPEED_ROUND,
  SPY_AI_DIFFICULTIES,
  SPY_MAX_PLAYERS,
  SPY_MIN_PLAYERS,
} from "@budget-draft/shared";

export interface HelpCard {
  Icon: LucideIcon;
  section?: string; // a small label over the title, e.g. "Setting"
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
    text: `Each game draws ${DEFAULT_POOL_SIZE} random items from the category, shown one at a time with a price ($${MIN_PRICE}–$${MAX_PRICE}) and a rating. Build the best team you can afford.`,
  },
  {
    Icon: ShoppingBag,
    title: "Buy or pass",
    text: "On your turn, BUY the item or PASS it on. The first to buy gets it. Last one left gets it: when everyone else passes, it's theirs ($1 in an auction).",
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

const speed = SPEED_ROUND;

export const SPY_HOW_TO_PLAY_CARDS: HelpCard[] = [
  {
    Icon: VenetianMask,
    title: "Everyone but the imposter knows the word",
    text: `${SPY_MIN_PLAYERS}–${SPY_MAX_PLAYERS} players. Look at your secret card. The imposter only sees "You are the imposter": no word, and never the category.`,
  },
  {
    Icon: MessageCircle,
    title: "One-word clues",
    text: "Take turns giving one word that hints at the secret. Too obvious and the imposter catches on; too vague and you look like the imposter.",
  },
  {
    Icon: Vote,
    title: "Vote out the imposter",
    text: `Everyone votes for who they suspect. The most votes is out and their role is revealed; a tie means nobody is. A caught imposter can still win by guessing the word from ${GUESS_OPTION_COUNT}.`,
  },
  {
    Icon: Trophy,
    title: "Who wins",
    text: `Citizens win once every imposter is out. Imposters win if they equal the citizens. Points: +${POINTS_CORRECT_VOTE} per right vote, +${POINTS_SPY_SURVIVED} per vote an imposter survives, +${POINTS_SPY_GUESSED} for a correct guess.`,
  },
  // Ways to play.
  {
    Icon: Smartphone,
    section: "Mode",
    title: "Pass & play",
    text: "One phone. Each player taps a face-down card, sees their role, hides it and passes on. Clues are said out loud; votes are secret.",
  },
  {
    Icon: Globe,
    section: "Mode",
    title: "Online",
    text: "Everyone on their own phone with a room code. Type your clues; the server deals the cards and never sends anyone a secret that isn't theirs.",
  },
  {
    Icon: Bot,
    section: "Mode",
    title: "Solo vs AI",
    text: `You against ${SOLO_MIN_AI}–${SOLO_MAX_AI} AI players, at ${SPY_AI_DIFFICULTIES.join(", ")}. They give clues, vote and guess like players do. No internet AI: just rules.`,
  },
  // Settings. Everything here is off until the host turns it on.
  {
    Icon: Zap,
    section: "Setting",
    title: "Speed Round",
    text: `${speed.clueSeconds}s for each clue, ${speed.discussionSeconds}s to talk, ${speed.voteSeconds}s to vote, and one clue round before every vote.`,
  },
  {
    Icon: MessagesSquare,
    section: "Setting",
    title: "Discussion",
    text: `${MIN_DISCUSSION_MINUTES}–${MAX_DISCUSSION_MINUTES} minutes to argue before the vote. Online it's a chat; on one phone a timer runs. The host can start the vote early.`,
  },
  {
    Icon: Dices,
    section: "Setting",
    title: "Chaos",
    text: 'A random number of imposters, from none up to the most allowed. Nobody is told how many. Think there are none? Vote "No imposter".',
  },
  {
    Icon: Drama,
    section: "Setting",
    title: "Undercover",
    text: "Imposters get a similar word instead of none, and aren't told they're the imposter. Listen for clues that don't quite fit.",
  },
  {
    Icon: Lightbulb,
    section: "Setting",
    title: "Imposter hint",
    text: "The imposter gets one vague hint word to help them blend in. It's never the category, and citizens never see it.",
  },
  {
    Icon: Siren,
    section: "Setting",
    title: "Emergency meeting",
    text: "Once per game, any player still in can stop the clues and call the vote early. Use it when you're sure.",
  },
  {
    Icon: Library,
    section: "Setting",
    title: "Word packs & No repeats",
    text: "Pick which packs the word comes from. With No repeats on, a word dealt once this session won't come up again.",
  },
  {
    Icon: PenLine,
    section: "Setting",
    title: "Custom words",
    text: `Play your own list of ${CUSTOM_WORDS_MIN}–${CUSTOM_WORDS_MAX} words, one per line, with optional clue words. It's only kept for this session, never saved.`,
  },
  {
    Icon: Award,
    section: "Session",
    title: "The session table",
    text: "Points carry over between games. At the end: best imposter (most wins), best detective (most right votes), and most votes received.",
  },
];

// Each game's cards. A game without its own yet has none.
export const HOW_TO_PLAY_BY_GAME: Partial<Record<GameType, HelpCard[]>> = {
  "budget-draft": HOW_TO_PLAY_CARDS,
  spy: SPY_HOW_TO_PLAY_CARDS,
};

// Kept in a separate module (see howToPlaySeen.ts); re-exported for convenience.
export { hasSeenHowToPlay, markHowToPlaySeen } from "./howToPlaySeen";
