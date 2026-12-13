import { describe, expect, it } from "vitest";
import {
  aiClueFor,
  aiGuessFor,
  aiVoteFor,
  castSpyVote,
  chooseCitizenClue,
  createSeededRandom,
  createSpyGame,
  DEFAULT_SPY_SETTINGS,
  getClueError,
  getCurrentClueGiver,
  submitClue,
  submitGuess,
  type SpyAiDifficulty,
  type SpyGameState,
  type SpyWordEntry,
} from "@budget-draft/shared";
import { loadAllSpySeedFiles } from "../spyWords";

// Solo vs AI on the full word list: every word gets a usable AI clue, and
// whole games play out at every difficulty.
const WORDS: SpyWordEntry[] = loadAllSpySeedFiles().flatMap((category) =>
  category.words.map((entry) => ({ ...entry, categorySlug: category.slug })),
);

function play(seed: number, difficulty: SpyAiDifficulty, players: number): SpyGameState {
  const random = createSeededRandom(seed);
  const ctx = { words: WORDS, difficulty, random };
  let state = createSpyGame({
    players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, avatar: "cat" as const })),
    settings: { ...DEFAULT_SPY_SETTINGS, spyCount: players >= 6 ? 2 : 1, imposterHint: seed % 2 === 0 },
    words: WORDS,
    clocks: null,
    now: 0,
    random,
  });
  for (let guard = 0; guard < 300 && state.phase !== "finished"; guard++) {
    const result =
      state.phase === "clues"
        ? submitClue(state, getCurrentClueGiver(state) ?? "", aiClueFor(state, getCurrentClueGiver(state) ?? "", ctx), 0)
        : state.phase === "voting"
          ? (() => {
              const voter = state.players.find((player) => player.alive && state.votes[player.id] === undefined)?.id ?? "";
              return castSpyVote(state, voter, aiVoteFor(state, voter, ctx) ?? "", 0);
            })()
          : submitGuess(state, state.guess?.playerId ?? "", aiGuessFor(state, state.guess?.playerId ?? "", ctx), 0);
    if (!result.ok) throw new Error(result.error);
    state = result.state;
  }
  return state;
}

describe("Spy AI on the seed words", () => {
  it("has a valid clue for every word, at every difficulty", () => {
    const random = createSeededRandom(1);
    for (const entry of WORDS) {
      for (const difficulty of ["easy", "medium", "hard"] as const) {
        const clue = chooseCitizenClue(entry, [], WORDS, difficulty, random);
        expect(getClueError(clue, entry.word), `${entry.word}: ${clue}`).toBeNull();
        expect(entry.clues).toContain(clue);
      }
    }
  });

  it("plays whole games with 3–8 players at every difficulty", () => {
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      for (let seed = 1; seed <= 6; seed++) {
        expect(play(seed, difficulty, 3 + seed).phase).toBe("finished");
      }
    }
  });
});
