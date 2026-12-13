import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  addToSpyScoreboard,
  alivePlayers,
  callEmergency,
  castSpyVote,
  closeVoting,
  endDiscussion,
  skipGuess,
  SPEED_ROUND,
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
  // Handing out roles, seat by seat. Pick-a-card: each player taps a face-down
  // card (picked), and used cards fade out; without them it's one card each in turn.
  | { kind: "reveal"; index: number; handedOver: boolean; shown: boolean; seen: boolean; picked?: number | null; used?: number[] }
  | { kind: "clues"; endsAt?: number | null } // clues are said out loud; "Next" moves on (Speed Round: or the timer)
  | { kind: "discussion"; endsAt: number | null } // talk it over before the vote (timer optional)
  | { kind: "vote"; index: number; handedOver: boolean; endsAt?: number | null } // alive players vote one at a time
  | { kind: "voteReveal" } // the latest vote result
  | { kind: "guess"; handedOver: boolean; endsAt?: number | null } // the voted-out spy guesses the word
  | { kind: "guessResult"; guess: SpyGuess }
  | { kind: "results" };

export type SpyRevealStyle = "cards" | "oneByOne";

export interface StartSpyLocalInput {
  reveal?: SpyRevealStyle; // pick-a-card (the default) or one by one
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
  setup: { players: SpyNewPlayer[]; settings: SpySettings; customWords: CustomSpyWord[] | null; reveal?: SpyRevealStyle } | null;
  // Points across games on this phone, by player (ids are the lower-cased names).
  scoreboard: SpyScoreboardEntry[];
  // Secret words dealt on this phone this session, for No repeats.
  usedWords: string[];
  error: string | null;

  start: (input: StartSpyLocalInput) => void;
  handOver: () => void;
  toggleCard: () => void;
  pickCard: (card: number) => void; // pick-a-card: tap one of the face-down cards
  nextReveal: () => void;
  nextClue: () => void;
  startVoting: () => void;
  vote: (targetId: string) => void;
  afterVoteReveal: () => void;
  guess: (word: string) => void;
  afterGuessResult: () => void;
  timeUp: () => void; // Speed Round: the screen's timer ran out
  emergency: (playerId: string) => void; // someone calls the emergency meeting
  clearError: () => void;
  resetScores: () => void;
  quit: () => void;
}

// Who should be holding the phone during a vote.
export function currentVoterId(game: SpyGameState, step: SpyLocalStep): string | null {
  return step.kind === "vote" ? (alivePlayers(game)[step.index]?.id ?? null) : null;
}

function firstReveal(index: number, reveal: SpyRevealStyle, used: number[] = []): SpyLocalStep {
  const step = { kind: "reveal" as const, index, handedOver: false, shown: false, seen: false };
  return reveal === "cards" ? { ...step, picked: null, used } : step;
}

// Speed Round: when a timed screen runs out (null: no timer).
function speedEndsAt(game: SpyGameState, seconds: number): number | null {
  return game.settings.speedRound ? Date.now() + seconds * 1000 : null;
}

function cluesStep(game: SpyGameState): SpyLocalStep {
  return { kind: "clues", endsAt: speedEndsAt(game, SPEED_ROUND.clueSeconds) };
}

// After the clues, or after a vote or guess: which screen comes next.
function stepAfter(game: SpyGameState): SpyLocalStep {
  switch (game.phase) {
    case "clues":
      return cluesStep(game);
    case "discussion":
      // The timed discussion (Discussion or Speed Round): the engine keeps the clock.
      return { kind: "discussion", endsAt: game.deadline };
    case "voting":
      // No timed discussion: still a moment to talk before the phone goes round.
      return { kind: "discussion", endsAt: null };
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

        start: ({ players, settings, words: packWords, customWords = null, reveal = "cards" }) => {
          const words = customWords !== null ? customWordEntries(customWords) : packWords;
          const usedWords = get().usedWords;
          const game = createSpyGame({ players, settings, words, clocks: null, now: Date.now(), usedWords });
          set({
            game,
            usedWords: withUsedWord(usedWords, game.secretWord, words, settings),
            setup: { players, settings, customWords, reveal },
            step: firstReveal(0, reveal),
            error: null,
          });
        },

        handOver: () => {
          const { step, game } = get();
          if (step?.kind === "reveal") {
            set({ step: { ...step, handedOver: true } });
          } else if (game && step?.kind === "vote") {
            set({ step: { ...step, handedOver: true, endsAt: speedEndsAt(game, SPEED_ROUND.voteSeconds) } });
          } else if (game && step?.kind === "guess") {
            set({ step: { ...step, handedOver: true, endsAt: speedEndsAt(game, SPEED_ROUND.guessSeconds) } });
          }
        },

        toggleCard: () => {
          const step = get().step;
          // Pick-a-card: there's no card to flip until one is picked.
          if (step?.kind === "reveal" && step.handedOver && step.picked !== null) {
            set({ step: { ...step, shown: !step.shown, seen: true } });
          }
        },

        pickCard: (card) => {
          const { step, game } = get();
          if (
            !game ||
            step?.kind !== "reveal" ||
            !step.handedOver ||
            step.picked !== null ||
            step.used === undefined ||
            step.used.includes(card) ||
            card < 0 ||
            card >= game.players.length
          ) {
            return;
          }
          set({ step: { ...step, picked: card, shown: true, seen: true } });
        },

        nextReveal: () => {
          const { step, game } = get();
          if (step?.kind !== "reveal" || !game) {
            return;
          }
          // The card was seen and hidden again (pick-a-card: and it fades out).
          if (!step.seen || step.shown) {
            return;
          }
          const next = step.index + 1;
          const cards = step.used !== undefined && step.picked !== undefined && step.picked !== null;
          set({
            step:
              next >= game.players.length
                ? cluesStep(game)
                : cards
                  ? firstReveal(next, "cards", [...(step.used ?? []), step.picked ?? -1])
                  : firstReveal(next, "oneByOne"),
          });
        },

        nextClue: () => {
          const game = get().game;
          if (!game || game.phase !== "clues") {
            return;
          }
          const next = skipClue(game, Date.now());
          set({ game: next, step: stepAfter(next) });
        },

        startVoting: () => {
          const game = get().game;
          if (!game) {
            return;
          }
          // Ends a timed discussion early (or on time); without one the vote is already open.
          set({ game: endDiscussion(game, Date.now()), step: { kind: "vote", index: 0, handedOver: false } });
        },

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
            set({ step: game.phase === "voting" ? cluesStep(game) : stepAfter(game) });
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

        timeUp: () => {
          const { game, step } = get();
          if (!game || !step) {
            return;
          }
          const now = Date.now();
          if (step.kind === "clues") {
            get().nextClue();
          } else if (step.kind === "discussion") {
            get().startVoting();
          } else if (step.kind === "vote" && step.handedOver) {
            // Too slow: no vote from this player. After the last voter, the vote closes.
            const next = step.index + 1;
            if (next < alivePlayers(game).length) {
              set({ step: { kind: "vote", index: next, handedOver: false } });
            } else {
              const closed = closeVoting(game, now);
              set({ game: closed, step: { kind: "voteReveal" }, ...withScore(closed) });
            }
          } else if (step.kind === "guess" && step.handedOver && game.guess) {
            const guess: SpyGuess = { playerId: game.guess.playerId, options: [], guessed: null, correct: false };
            const next = skipGuess(game, now);
            set({ game: next, step: { kind: "guessResult", guess }, ...withScore(next) });
          }
        },

        emergency: (playerId) => {
          const game = get().game;
          if (!game) {
            return;
          }
          const result = callEmergency(game, playerId, Date.now());
          if (!result.ok) {
            set({ error: result.error });
            return;
          }
          set({ game: result.state, step: stepAfter(result.state), error: null });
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
