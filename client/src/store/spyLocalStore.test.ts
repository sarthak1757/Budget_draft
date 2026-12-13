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
    s().start({ players, settings: DEFAULT_SPY_SETTINGS, words, reveal: "oneByOne" });

    // Each card: hand over, flip, hide, pass on. "Pass on" needs the card seen and hidden.
    for (let i = 0; i < players.length; i++) {
      expect(s().step).toMatchObject({ kind: "reveal", index: i, handedOver: false });
      s().handOver();
      s().toggleCard();
      s().toggleCard();
      s().nextReveal();
    }
    expect(s().step).toEqual({ kind: "clues", endsAt: null });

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
    expect(s().step).toEqual({ kind: "clues", endsAt: null });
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

  it("Speed Round: every screen has a timer, and running out of time moves the game on", () => {
    const s = () => useSpyLocalStore.getState();
    vi.useFakeTimers({ now: 1_000_000 });
    try {
      const settings = { ...DEFAULT_SPY_SETTINGS, speedRound: true, cluesPerVote: 3 };
      s().start({ players, settings, words, reveal: "oneByOne" });
      for (let i = 0; i < players.length; i++) {
        s().handOver();
        s().toggleCard();
        s().toggleCard();
        s().nextReveal();
      }
      expect(s().step).toEqual({ kind: "clues", endsAt: 1_010_000 });
      // Nobody says anything: each clue times out, and one round is enough.
      for (let i = 0; i < players.length; i++) s().timeUp();
      expect(s().step).toEqual({ kind: "discussion", endsAt: 1_030_000 });
      s().timeUp();
      expect(s().step).toEqual({ kind: "vote", index: 0, handedOver: false });
      // The first voter is too slow; everyone else votes out the same player.
      s().handOver();
      expect(s().step).toMatchObject({ kind: "vote", index: 0, handedOver: true, endsAt: 1_015_000 });
      s().timeUp();
      expect(s().step).toMatchObject({ kind: "vote", index: 1, handedOver: false });
      // The others are all too slow too: the vote closes with one vote missing each.
      for (let i = 1; i < players.length; i++) {
        s().handOver();
        s().timeUp();
      }
      expect(s().step).toEqual({ kind: "voteReveal" });
      expect(s().game?.voteResults[0]?.eliminatedId).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("Emergency meeting: whoever calls it stops the clues, and it goes to the talk before the vote", () => {
    const s = () => useSpyLocalStore.getState();
    s().start({ players, settings: { ...DEFAULT_SPY_SETTINGS, emergencyMeeting: true }, words, reveal: "oneByOne" });
    for (let i = 0; i < players.length; i++) {
      s().handOver();
      s().toggleCard();
      s().toggleCard();
      s().nextReveal();
    }
    s().nextClue();
    s().emergency("chen");
    expect(s().game?.emergency).toEqual({ playerId: "chen", round: 1 });
    expect(s().step).toEqual({ kind: "discussion", endsAt: null });
    s().startVoting();
    expect(s().step).toEqual({ kind: "vote", index: 0, handedOver: false });
    s().quit();
    s().start({ players, settings: DEFAULT_SPY_SETTINGS, words });
    s().emergency("chen");
    expect(s().error).toBe("Emergency meetings are off in this game");
  });

  it("Pick-a-card: each player taps a face-down card, sees their own role, hides it, and the card is used up", () => {
    const s = () => useSpyLocalStore.getState();
    s().start({ players, settings: DEFAULT_SPY_SETTINGS, words });
    expect(s().setup?.reveal).toBe("cards");
    expect(s().step).toEqual({ kind: "reveal", index: 0, handedOver: false, shown: false, seen: false, picked: null, used: [] });
    s().toggleCard(); // nothing to flip before a card is picked
    s().handOver();
    s().toggleCard();
    expect(s().step).toMatchObject({ shown: false, seen: false });
    s().nextReveal(); // can't move on without seeing a card
    expect(s().step).toMatchObject({ index: 0 });
    s().pickCard(2);
    expect(s().step).toMatchObject({ picked: 2, shown: true, seen: true });
    s().nextReveal(); // still face up
    expect(s().step).toMatchObject({ index: 0 });
    s().toggleCard();
    s().nextReveal();
    expect(s().step).toEqual({ kind: "reveal", index: 1, handedOver: false, shown: false, seen: false, picked: null, used: [2] });
    s().handOver();
    s().pickCard(2); // taken
    expect(s().step).toMatchObject({ picked: null });
    for (let i = 1; i < players.length; i++) {
      if (i > 1) s().handOver();
      const step = s().step;
      const used = step?.kind === "reveal" ? (step.used ?? []) : [];
      const free = [0, 1, 2, 3].find((card) => !used.includes(card)) ?? 0;
      s().pickCard(free);
      s().toggleCard();
      s().nextReveal();
    }
    expect(s().step).toEqual({ kind: "clues", endsAt: null });
  });
});
