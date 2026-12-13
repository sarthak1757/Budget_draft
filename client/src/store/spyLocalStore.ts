import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  addToSpyScoreboard,
  alivePlayers,
  castSpyVote,
  createSpyGame,
  sameWord,
  skipClue,
  submitGuess,
  type SpyGameState,
  type SpyGuess,
  type SpyNewPlayer,
  type SpyScoreboardEntry,
  type SpySettings,
  type SpyWordEntry,
  customWordEntries,
  type CustomSpyWord,
  withUsedWord,
} from "@budget-draft/shared";

// Spy pass-and-play: the whole game lives on this one phone. The shared engine
// runs the rules; this store also tracks which screen the phone shows, so a
// role or a vote is only on screen while the right person holds it.

export type SpyLocalStep =
  | { kind: "reveal"; index: number; handedOver: boolean; shown: boolean; seen: boolean } // handing out roles, seat by seat
  | { kind: "clues" } // clues are said out loud; "Next" moves on
  | { kind: "discussion"; endsAt: number | null } // talk it over before the vote (timer optional)
  | { kind: "vote"; index: number; handedOver: boolean } // alive players vote one at a time
  | { kind: "voteReveal" } // the latest vote result
  | { kind: "guess"; handedOver: boolean } // the voted-out spy guesses the word
  | { kind: "guessResult"; guess: SpyGuess }
  | { kind: "results" };

export interface StartSpyLocalInput {
  players: SpyNewPlayer[];
  settings: SpySettings;
  words: SpyWordEntry[]; // every word from every pack (ignored with custom words)
  customWords?: CustomSpyWord[] | null; // the host's own list, kept in memory only
}

interface SpyLocalStore {
  game: SpyGameState | null;
  step: SpyLocalStep | null;
  // The last setup, for "Play again" with the same people.
  // Custom words stay in memory only: they're never written to localStorage.
  setup: { players: SpyNewPlayer[]; settings: SpySettings; customWords: CustomSpyWord[] | null } | null;
  // Points across games on this phone, by player (ids are the lower-cased names).
  scoreboard: SpyScoreboardEntry[];
  // Secret words dealt on this phone this session, for No repeats.
  usedWords: string[];
  error: string | null;

  start: (input: StartSpyLocalInput) => void;
  handOver: () => void;
  toggleCard: () => void;
  nextReveal: () => void;
  nextClue: () => void;
  startVoting: () => void;
  vote: (targetId: string) => void;
  afterVoteReveal: () => void;
  guess: (word: string) => void;
  afterGuessResult: () => void;
  clearError: () => void;
  resetScores: () => void;
  quit: () => void;
}

// Who should be holding the phone during a vote.
export function currentVoterId(game: SpyGameState, step: SpyLocalStep): string | null {
  return step.kind === "vote" ? (alivePlayers(game)[step.index]?.id ?? null) : null;
}

// After the clues, or after a vote or guess: which screen comes next.
function stepAfter(game: SpyGameState): SpyLocalStep {
  switch (game.phase) {
    case "clues":
      return { kind: "clues" };
    case "voting": {
      const minutes = game.settings.discussionMinutes;
      return { kind: "discussion", endsAt: minutes === null ? null : Date.now() + minutes * 60_000 };
    }
    case "guess":
      return { kind: "guess", handedOver: false };
    case "finished":
      return { kind: "results" };
  }
}

export const useSpyLocalStore = create<SpyLocalStore>()(
  persist(
    (set, get) => {
      // Adds a finished game to the scoreboard exactly once.
      function withScore(game: SpyGameState): Partial<SpyLocalStore> {
        return game.phase === "finished" ? { scoreboard: addToSpyScoreboard(get().scoreboard, game) } : {};
      }

      return {
        game: null,
        step: null,
        setup: null,
        scoreboard: [],
        usedWords: [],
        error: null,

        start: ({ players, settings, words: packWords, customWords = null }) => {
          const words = customWords !== null ? customWordEntries(customWords) : packWords;
          const usedWords = get().usedWords;
          const game = createSpyGame({ players, settings, words, clocks: null, now: Date.now(), usedWords });
          set({
            game,
            usedWords: withUsedWord(usedWords, game.secretWord, words, settings),
            setup: { players, settings, customWords },
            step: { kind: "reveal", index: 0, handedOver: false, shown: false, seen: false },
            error: null,
          });
        },

        handOver: () => {
          const step = get().step;
          if (step?.kind === "reveal" || step?.kind === "vote" || step?.kind === "guess") {
            set({ step: { ...step, handedOver: true } });
          }
        },

        toggleCard: () => {
          const step = get().step;
          if (step?.kind === "reveal") {
            set({ step: { ...step, shown: !step.shown, seen: true } });
          }
        },

        nextReveal: () => {
          const { step, game } = get();
          if (step?.kind !== "reveal" || !game) {
            return;
          }
          const next = step.index + 1;
          set({
            step:
              next < game.players.length
                ? { kind: "reveal", index: next, handedOver: false, shown: false, seen: false }
                : { kind: "clues" },
          });
        },

        nextClue: () => {
          const game = get().game;
          if (!game || game.phase !== "clues") {
            return;
          }
          const next = skipClue(game, Date.now());
          set({ game: next, step: next.phase === "clues" ? { kind: "clues" } : stepAfter(next) });
        },

        startVoting: () => set({ step: { kind: "vote", index: 0, handedOver: false } }),

        vote: (targetId) => {
          const { game, step } = get();
          if (!game || step?.kind !== "vote") {
            return;
          }
          const voterId = currentVoterId(game, step);
          if (voterId === null) {
            return;
          }
          const result = castSpyVote(game, voterId, targetId, Date.now());
          if (!result.ok) {
            set({ error: result.error });
            return;
          }
          const next = result.state;
          if (next.phase === "voting") {
            set({ game: next, step: { kind: "vote", index: step.index + 1, handedOver: false }, error: null });
          } else {
            set({ game: next, step: { kind: "voteReveal" }, error: null, ...withScore(next) });
          }
        },

        afterVoteReveal: () => {
          const game = get().game;
          if (game) {
            set({ step: game.phase === "voting" ? { kind: "clues" } : stepAfter(game) });
          }
        },

        guess: (word) => {
          const game = get().game;
          const guesserId = game?.guess?.playerId;
          if (!game || guesserId === undefined) {
            return;
          }
          const result = submitGuess(game, guesserId, word, Date.now());
          if (!result.ok) {
            set({ error: result.error });
            return;
          }
          // Kept here, since the engine clears the guess when the next round starts.
          const guess: SpyGuess = { playerId: guesserId, options: [], guessed: word, correct: sameWord(word, game.secretWord) };
          set({ game: result.state, step: { kind: "guessResult", guess }, error: null, ...withScore(result.state) });
        },

        afterGuessResult: () => {
          const game = get().game;
          if (game) {
            set({ step: stepAfter(game) });
          }
        },

        clearError: () => set({ error: null }),
        resetScores: () => set({ scoreboard: [], usedWords: [] }),
        quit: () => set({ game: null, step: null, error: null }),
      };
    },
    {
      // localStorage: the scoreboard (and a game in progress) survive closing the tab.
      name: "gameverse:spy-local",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        game: state.game,
        step: state.step,
        setup: state.setup === null ? null : { ...state.setup, customWords: null },
        scoreboard: state.scoreboard,
        usedWords: state.usedWords,
      }),
    },
  ),
);
