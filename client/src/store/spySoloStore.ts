import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  addToSpyScoreboard,
  AVATAR_IDS,
  aiClueFor,
  applySpyTimeout,
  aiGuessFor,
  aiVoteFor,
  callEmergency,
  castSpyVote,
  createSpyGame,
  customWordEntries,
  endDiscussion,
  getCurrentClueGiver,
  sameWord,
  skipClue,
  spyClocksFor,
  SPY_AI_NAMES,
  submitClue,
  submitGuess,
  withUsedWord,
  wordsInPlay,
  type AvatarId,
  type CustomSpyWord,
  type SpyAiDifficulty,
  type SpyGameState,
  type SpyNewPlayer,
  type SpyScoreboardEntry,
  type SpySettings,
  type SpyWordEntry,
} from "@budget-draft/shared";

// Spy Solo vs AI: you and 2–7 AI players on this phone. The shared engine runs
// the rules and the shared rule-based AI plays the other seats. The screen
// only ever shows your own view of the game, like an online room.

export const SOLO_HUMAN_ID = "you";

export interface SoloSetup {
  name: string;
  avatar: AvatarId;
  aiCount: number;
  difficulty: SpyAiDifficulty;
  settings: SpySettings;
}

export interface StartSoloInput extends SoloSetup {
  words: SpyWordEntry[]; // every word from every pack (ignored with custom words)
  customWords?: CustomSpyWord[] | null; // kept in memory only
}

export type SoloAiAction = { kind: "clue" | "vote" | "guess" | "discussion"; playerId: string };

interface SpySoloStore {
  game: SpyGameState | null;
  dealtAt: number; // when this game was dealt: a new game gets a fresh screen
  setup: SoloSetup | null;
  scoreboard: SpyScoreboardEntry[];
  usedWords: string[];
  // In memory only: the AI's word list (the packs in play, or the custom list).
  words: SpyWordEntry[];
  customWords: CustomSpyWord[] | null;
  error: string | null;

  start: (input: StartSoloInput) => void;
  setWords: (words: SpyWordEntry[]) => void; // after a reload: the AI needs its words back
  clue: (text: string) => boolean;
  vote: (targetId: string) => void;
  guess: (word: string) => void;
  aiStep: (random?: () => number) => void;
  timeUp: () => void; // Speed Round: your time ran out
  emergency: () => void; // you call the emergency meeting
  clearError: () => void;
  resetScores: () => void;
  quit: () => void;
}

// The AI players' seats: names and avatars that aren't yours.
export function soloPlayers(name: string, avatar: AvatarId, aiCount: number): SpyNewPlayer[] {
  const avatars = AVATAR_IDS.filter((id) => id !== avatar);
  const ai = SPY_AI_NAMES.slice(0, aiCount).map((aiName, index) => ({
    id: `ai-${index + 1}`,
    name: aiName,
    avatar: avatars[index % avatars.length] ?? avatar,
  }));
  return [{ id: SOLO_HUMAN_ID, name, avatar }, ...ai];
}

// What an AI player should do next, or null when it's your move (or nobody's).
export function nextAiAction(game: SpyGameState): SoloAiAction | null {
  if (game.phase === "clues") {
    const id = getCurrentClueGiver(game);
    return id !== null && id !== SOLO_HUMAN_ID ? { kind: "clue", playerId: id } : null;
  }
  if (game.phase === "discussion") {
    // Nobody to talk to: the AI moves straight on to the vote.
    return { kind: "discussion", playerId: "" };
  }
  if (game.phase === "voting") {
    const voter = game.players.find((player) => player.alive && player.id !== SOLO_HUMAN_ID && game.votes[player.id] === undefined);
    return voter ? { kind: "vote", playerId: voter.id } : null;
  }
  if (game.phase === "guess" && game.guess !== null && game.guess.playerId !== SOLO_HUMAN_ID) {
    return { kind: "guess", playerId: game.guess.playerId };
  }
  return null;
}

export const useSpySoloStore = create<SpySoloStore>()(
  persist(
    (set, get) => {
      // A new state, plus the scoreboard once the game is over.
      function advance(next: SpyGameState): Partial<SpySoloStore> {
        return next.phase === "finished" ? { game: next, scoreboard: addToSpyScoreboard(get().scoreboard, next) } : { game: next };
      }

      return {
        game: null,
        dealtAt: 0,
        setup: null,
        scoreboard: [],
        usedWords: [],
        words: [],
        customWords: null,
        error: null,

        start: ({ words: packWords, customWords = null, ...setup }) => {
          const words = customWords !== null ? customWordEntries(customWords) : packWords;
          const players = soloPlayers(setup.name, setup.avatar, setup.aiCount);
          const usedWords = get().usedWords;
          // Timers only in a Speed Round: otherwise take as long as you like.
          const clocks = setup.settings.speedRound ? spyClocksFor(setup.settings) : null;
          const game = createSpyGame({ players, settings: setup.settings, words, clocks, now: Date.now(), usedWords });
          set({
            game,
            dealtAt: Date.now(),
            setup,
            words: customWords !== null ? words : wordsInPlay(words, setup.settings),
            customWords,
            usedWords: withUsedWord(usedWords, game.secretWord, words, setup.settings),
            error: null,
          });
        },

        setWords: (words) => {
          const settings = get().game?.settings ?? get().setup?.settings;
          set({ words: settings ? wordsInPlay(words, settings) : words });
        },

        clue: (text) => {
          const game = get().game;
          if (!game) {
            return false;
          }
          const result = submitClue(game, SOLO_HUMAN_ID, text, Date.now());
          if (!result.ok) {
            set({ error: result.error });
            return false;
          }
          set({ ...advance(result.state), error: null });
          return true;
        },

        vote: (targetId) => {
          const game = get().game;
          if (!game) {
            return;
          }
          const result = castSpyVote(game, SOLO_HUMAN_ID, targetId, Date.now());
          set(result.ok ? { ...advance(result.state), error: null } : { error: result.error });
        },

        guess: (word) => {
          const game = get().game;
          if (!game) {
            return;
          }
          const result = submitGuess(game, SOLO_HUMAN_ID, word, Date.now());
          set(result.ok ? { ...advance(result.state), error: null } : { error: result.error });
        },

        aiStep: (random = Math.random) => {
          const { game, setup, words } = get();
          if (!game || !setup) {
            return;
          }
          const action = nextAiAction(game);
          if (action === null) {
            return;
          }
          const ctx = { words, difficulty: setup.difficulty, random };
          const now = Date.now();
          if (action.kind === "discussion") {
            set(advance(endDiscussion(game, now)));
            return;
          }
          const result =
            action.kind === "clue"
              ? submitClue(game, action.playerId, aiClueFor(game, action.playerId, ctx), now)
              : action.kind === "vote"
                ? castSpyVote(game, action.playerId, aiVoteFor(game, action.playerId, ctx) ?? "", now)
                : submitGuess(game, action.playerId, aiGuessFor(game, action.playerId, ctx), now);
          if (result.ok) {
            set(advance(result.state));
            return;
          }
          // Shouldn't happen, but never leave the game stuck on an AI's move.
          const other = game.players.find((player) => player.alive && player.id !== action.playerId)?.id ?? "";
          const fallback =
            action.kind === "clue"
              ? { ok: true as const, state: skipClue(game, now) }
              : action.kind === "vote"
                ? castSpyVote(game, action.playerId, other, now)
                : submitGuess(game, action.playerId, game.guess?.options[0] ?? "", now);
          if (fallback.ok) {
            set(advance(fallback.state));
          }
        },

        timeUp: () => {
          const game = get().game;
          if (game && game.deadline !== null && game.deadline <= Date.now()) {
            set(advance(applySpyTimeout(game, Date.now())));
          }
        },

        emergency: () => {
          const game = get().game;
          if (!game) {
            return;
          }
          const result = callEmergency(game, SOLO_HUMAN_ID, Date.now());
          set(result.ok ? { ...advance(result.state), error: null } : { error: result.error });
        },

        clearError: () => set({ error: null }),
        resetScores: () => set({ scoreboard: [], usedWords: [] }),
        quit: () => set({ game: null, error: null, customWords: null }),
      };
    },
    {
      name: "gameverse:spy-solo",
      storage: createJSONStorage(() => localStorage),
      // The words and any custom list stay in memory. A game dealt from a
      // custom list can't go on after a reload (the AI needs the list), so it isn't kept.
      partialize: (state) => ({
        game: state.customWords === null ? state.game : null,
        dealtAt: state.dealtAt,
        setup: state.setup,
        scoreboard: state.scoreboard,
        usedWords:
          state.customWords === null
            ? state.usedWords
            : state.usedWords.filter((used) => !(state.customWords ?? []).some((entry) => sameWord(entry.word, used))),
      }),
    },
  ),
);
