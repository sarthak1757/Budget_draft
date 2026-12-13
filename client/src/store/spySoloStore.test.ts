import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SPY_SETTINGS, getCurrentClueGiver, type SpyWordEntry } from "@budget-draft/shared";

import { nextAiAction, SOLO_HUMAN_ID, soloPlayers, useSpySoloStore } from "./spySoloStore";

vi.hoisted(() => {
  const memory = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
  } as Storage;
});

const words: SpyWordEntry[] = Array.from({ length: 12 }, (_, i) => ({
  word: `Word${i}`,
  categorySlug: i % 2 === 0 ? "fruits" : "animals",
  similar: [`Near${i}a`, `Near${i}b`, `Near${i}c`],
  clues: [`Clue${i}a`, `Clue${i}b`, `Clue${i}c`, `Clue${i}d`, `Clue${i}e`],
  hint: `Hint${i}`,
}));

const s = () => useSpySoloStore.getState();

describe("Spy Solo vs AI store", () => {
  it("seats you plus 2–7 AI players with their own names and avatars", () => {
    const players = soloPlayers("Asha", "cat", 7);
    expect(players).toHaveLength(8);
    expect(players[0]).toEqual({ id: SOLO_HUMAN_ID, name: "Asha", avatar: "cat" });
    expect(new Set(players.map((player) => player.name)).size).toBe(8);
    expect(players.slice(1).every((player) => player.avatar !== "cat")).toBe(true);
  });

  it("the AI plays its turns and waits for yours, through to a scored finish", () => {
    s().start({ name: "Asha", avatar: "cat", aiCount: 3, difficulty: "hard", settings: DEFAULT_SPY_SETTINGS, words });
    for (let guard = 0; guard < 100 && s().game?.phase !== "finished"; guard++) {
      const game = s().game;
      if (!game) throw new Error("no game");
      const action = nextAiAction(game);
      if (action !== null) {
        expect(action.playerId).not.toBe(SOLO_HUMAN_ID);
        s().aiStep();
        continue;
      }
      // Nothing for the AI to do: it's your move.
      if (game.phase === "clues") {
        expect(getCurrentClueGiver(game)).toBe(SOLO_HUMAN_ID);
        expect(s().clue("Something")).toBe(true);
      } else if (game.phase === "voting") {
        expect(game.votes[SOLO_HUMAN_ID]).toBeUndefined();
        s().vote(game.players.find((player) => player.id !== SOLO_HUMAN_ID && player.alive)?.id ?? "");
      } else if (game.phase === "guess") {
        expect(game.guess?.playerId).toBe(SOLO_HUMAN_ID);
        s().guess(game.guess?.options[0] ?? "");
      }
    }
    expect(s().game?.phase).toBe("finished");
    const total = s().scoreboard.reduce((sum, entry) => sum + entry.games, 0);
    expect(total).toBe(4);
  });

  it("only deals from the packs that are on, and never saves custom words or a game dealt from them", () => {
    s().start({
      name: "Asha",
      avatar: "cat",
      aiCount: 2,
      difficulty: "easy",
      settings: { ...DEFAULT_SPY_SETTINGS, excludedPacks: ["animals"] },
      words,
    });
    expect(s().words.every((entry) => entry.categorySlug === "fruits")).toBe(true);
    const custom = Array.from({ length: 10 }, (_, i) => ({ word: `Secret${i}`, clues: ["Alpha", "Beta", "Gamma"] }));
    s().start({
      name: "Asha",
      avatar: "cat",
      aiCount: 2,
      difficulty: "easy",
      settings: DEFAULT_SPY_SETTINGS,
      words: [],
      customWords: custom,
    });
    expect(s().game?.secretWord).toMatch(/^Secret/);
    const saved = localStorage.getItem("gameverse:spy-solo") ?? "";
    expect(saved).not.toContain("Secret");
    expect(saved).not.toContain("Alpha");
  });

  it("Speed Round: your move times out, but only once its deadline has passed", () => {
    vi.useFakeTimers({ now: 5_000_000 });
    try {
      s().start({
        name: "Asha",
        avatar: "cat",
        aiCount: 2,
        difficulty: "medium",
        settings: { ...DEFAULT_SPY_SETTINGS, speedRound: true },
        words,
      });
      while (s().game && nextAiAction(s().game as NonNullable<ReturnType<typeof s>["game"]>) !== null) s().aiStep();
      const before = s().game;
      expect(before?.phase).toBe("clues");
      expect(getCurrentClueGiver(before as NonNullable<typeof before>)).toBe(SOLO_HUMAN_ID);
      s().timeUp();
      expect(s().game).toBe(before);
      vi.setSystemTime(5_000_000 + 11_000);
      s().timeUp();
      expect(s().game?.clues.at(-1)).toMatchObject({ playerId: SOLO_HUMAN_ID, text: null });
    } finally {
      vi.useRealTimers();
    }
  });
});
