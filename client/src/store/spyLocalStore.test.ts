import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SPY_SETTINGS, type SpyWordEntry } from "@budget-draft/shared";

import { currentVoterId, useSpyLocalStore } from "./spyLocalStore";

// The store saves to localStorage; tests run in Node, so give it a memory one
// (hoisted, so it's there before the store is imported).
vi.hoisted(() => {
  const memory = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
  } as Storage;
});

const words: SpyWordEntry[] = Array.from({ length: 10 }, (_, i) => ({
  word: `Word${i}`,
  categorySlug: "fruits",
  similar: [`Near${i}a`, `Near${i}b`, `Near${i}c`],
  clues: [`Clue${i}a`, `Clue${i}b`, `Clue${i}c`, `Clue${i}d`, `Clue${i}e`],
  hint: `Hint${i}`,
}));
const players = ["Asha", "Ben", "Chen", "Dev"].map((name) => ({ id: name.toLowerCase(), name, avatar: "cat" as const }));

describe("Spy pass-and-play store", () => {
  it("hands out cards, takes spoken clues and secret votes, and scores a finished game once", () => {
    const s = () => useSpyLocalStore.getState();
    s().start({ players, settings: DEFAULT_SPY_SETTINGS, words });

    // Each card: hand over, flip, hide, pass on. "Pass on" needs the card seen and hidden.
    for (let i = 0; i < players.length; i++) {
      expect(s().step).toMatchObject({ kind: "reveal", index: i, handedOver: false });
      s().handOver();
      s().toggleCard();
      s().toggleCard();
      s().nextReveal();
    }
    expect(s().step).toEqual({ kind: "clues" });

    for (let i = 0; i < players.length; i++) s().nextClue();
    expect(s().game?.clues.every((clue) => clue.text === null)).toBe(true);
    expect(s().step).toEqual({ kind: "discussion", endsAt: null });
    s().startVoting();

    // Everyone votes out a citizen, the spy votes for someone else: 1 citizen fewer.
    const game = s().game;
    if (!game) throw new Error("no game");
    const spy = game.players.find((p) => p.role === "spy");
    const victim = game.players.find((p) => p.role === "citizen");
    if (!spy || !victim) throw new Error("no roles");
    while (s().step?.kind === "vote") {
      const step = s().step;
      const voter = step ? currentVoterId(s().game ?? game, step) : null;
      s().handOver();
      s().vote(voter === victim.id ? spy.id : victim.id);
    }
    expect(s().step).toEqual({ kind: "voteReveal" });
    expect(s().game?.voteResults[0]?.eliminatedId).toBe(victim.id);

    // 3 left (1 spy, 2 citizens): play on, then vote out the spy, who guesses wrong.
    s().afterVoteReveal();
    expect(s().step).toEqual({ kind: "clues" });
    while (s().step?.kind === "clues") s().nextClue();
    s().startVoting();
    while (s().step?.kind === "vote") {
      const step = s().step;
      const voter = step ? currentVoterId(s().game ?? game, step) : null;
      s().handOver();
      s().vote(voter === spy.id ? (s().game?.players.find((p) => p.alive && p.id !== spy.id)?.id ?? "") : spy.id);
    }
    s().afterVoteReveal();
    expect(s().step).toEqual({ kind: "guess", handedOver: false });
    const wrong = s().game?.guess?.options.find((option) => option !== s().game?.secretWord) ?? "";
    s().guess(wrong);
    expect(s().step).toMatchObject({ kind: "guessResult", guess: { guessed: wrong, correct: false } });
    s().afterGuessResult();
    expect(s().step).toEqual({ kind: "results" });
    expect(s().game?.winner).toBe("citizens");

    const total = s().scoreboard.reduce((sum, entry) => sum + entry.games, 0);
    expect(total).toBe(players.length);
    s().afterGuessResult();
    expect(s().scoreboard.reduce((sum, entry) => sum + entry.games, 0)).toBe(players.length);
  });
});
