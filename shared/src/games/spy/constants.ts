import { SPY_MAX_PLAYERS } from "../../lobby/gameTypes";
import type { SpyClocks, SpySettings } from "./types";

export { SPY_MAX_PLAYERS };
export const SPY_MIN_PLAYERS = 3;
export const SPY_RECOMMENDED_PLAYERS = 4;
export const SPY_MAX_SPIES = 5;

// Clue rounds before each vote (host setting).
export const CLUES_PER_VOTE_OPTIONS = [1, 2, 3] as const;
export const DEFAULT_CLUES_PER_VOTE = 1;

// Online: seconds for one clue (host setting), and for the vote and the spy's guess.
export const CLUE_SECONDS_OPTIONS = [20, 30, 45, 60] as const;
export const DEFAULT_CLUE_SECONDS = 30;
export const SPY_VOTE_SECONDS = 60;
export const SPY_GUESS_SECONDS = 30;

// Speed Round: short timers everywhere, and one clue round before each vote.
export const SPEED_ROUND = { clueSeconds: 10, discussionSeconds: 30, voteSeconds: 15, guessSeconds: 15 } as const;

// An optional timed discussion after the clues, before each vote (a chat online).
export const MIN_DISCUSSION_MINUTES = 1;
export const MAX_DISCUSSION_MINUTES = 5;
export const DEFAULT_DISCUSSION_MINUTES = 2;

export const CLUE_MAX_LENGTH = 20;
// The eliminated spy picks the word from this many options.
export const GUESS_OPTION_COUNT = 8;

// Seed data rules (checked by the seed test and the admin page).
export const MIN_WORDS_PER_CATEGORY = 50;
export const MIN_SIMILAR_WORDS = 3;
// Clue words: what the AI players say for a word (and how they judge clues).
export const MIN_CLUE_WORDS = 5;
export const MAX_CLUE_WORDS = 10;
// The whole word list, across every pack (checked by the seed test).
export const MIN_TOTAL_WORDS = 1000;

// Session scoring.
export const POINTS_CORRECT_VOTE = 1; // a citizen voted for a spy
export const POINTS_SPY_SURVIVED = 2; // a spy is still in after a vote
export const POINTS_SPY_GUESSED = 3; // the eliminated spy guessed the word

// At most a third of the players can be spies (always at least 1, never more than 5).
export function maxSpiesFor(playerCount: number): number {
  return Math.max(1, Math.min(SPY_MAX_SPIES, Math.floor(playerCount / 3)));
}

export const DEFAULT_SPY_SETTINGS: SpySettings = {
  spyCount: 1,
  undercover: false,
  cluesPerVote: DEFAULT_CLUES_PER_VOTE,
  clueSeconds: DEFAULT_CLUE_SECONDS,
  discussionMinutes: null,
  excludedPacks: [],
  noRepeats: false,
  imposterHint: false,
  speedRound: false,
  chaos: false,
  emergencyMeeting: false,
};

// Chaos: the vote's "No imposter" option (no player's id can be this).
export const SPY_NO_IMPOSTER = "no-imposter";

export interface SpyTimers {
  clueSeconds: number;
  voteSeconds: number;
  guessSeconds: number;
  discussionSeconds: number | null; // null: no timed discussion
}

// How long a clue, a vote and the caught spy's guess get.
export function spyTimers(settings: SpySettings): SpyTimers {
  const discussionMs = discussionMsFor(settings);
  const discussionSeconds = discussionMs === null ? null : discussionMs / 1000;
  if (settings.speedRound) {
    return {
      clueSeconds: SPEED_ROUND.clueSeconds,
      voteSeconds: SPEED_ROUND.voteSeconds,
      guessSeconds: SPEED_ROUND.guessSeconds,
      discussionSeconds,
    };
  }
  return { clueSeconds: settings.clueSeconds, voteSeconds: SPY_VOTE_SECONDS, guessSeconds: SPY_GUESS_SECONDS, discussionSeconds };
}

// How long the discussion before each vote lasts, or null for none. Speed
// Round always has a short one.
export function discussionMsFor(settings: SpySettings): number | null {
  if (settings.speedRound) {
    return SPEED_ROUND.discussionSeconds * 1000;
  }
  return settings.discussionMinutes === null ? null : settings.discussionMinutes * 60_000;
}

// The same, as the engine's clocks.
export function spyClocksFor(settings: SpySettings): SpyClocks {
  const timers = spyTimers(settings);
  return { clueMs: timers.clueSeconds * 1000, voteMs: timers.voteSeconds * 1000, guessMs: timers.guessSeconds * 1000 };
}
