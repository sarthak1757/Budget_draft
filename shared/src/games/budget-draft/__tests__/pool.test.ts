import { describe, expect, it } from "vitest";
import { gameSettingsSchema } from "../../../schemas";
import type { GameState } from "../../../types/game";
import { decideBotAction } from "../bot";
import { DEFAULT_SETTINGS } from "../constants";
import { applyAction, createGame, getCurrentPlayerId } from "../engine";
import { buildBalancedBlocks, drawMatchPool, effectivePoolSize, summarizeMatchPool } from "../pool";
import { toPublicState } from "../publicState";
import { createSeededRandom } from "../seededRandom";
import { makeItem, makePlayers, makeSettings, NOW } from "./helpers";
import { SIM_CATEGORIES } from "./simulate";

describe("pool size", () => {
  it("is 20 by default, and the host can pick 10, 20 or 30", () => {
    expect(DEFAULT_SETTINGS.poolSize).toBe(20);
    const { poolSize: _ignored, ...older } = DEFAULT_SETTINGS;
    expect(gameSettingsSchema.parse(older).poolSize).toBe(20); // older clients don't send it
    for (const poolSize of [10, 20, 30]) {
      expect(gameSettingsSchema.parse({ ...DEFAULT_SETTINGS, poolSize }).poolSize).toBe(poolSize);
    }
    expect(gameSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, poolSize: 25 }).success).toBe(false);
  });

  it("uses the host's size when it covers everyone's slots", () => {
    expect(effectivePoolSize(20, 4, 5, 48)).toEqual({ size: 20, categorySize: 48, raised: false });
    expect(effectivePoolSize(10, 2, 5, 48)).toEqual({ size: 10, categorySize: 48, raised: false });
  });

  it("is raised to players × slots when that's more", () => {
    expect(effectivePoolSize(10, 3, 5, 48)).toEqual({ size: 15, categorySize: 48, raised: true });
    expect(effectivePoolSize(20, 4, 7, 48)).toEqual({ size: 28, categorySize: 48, raised: true });
  });

  it("never asks for more items than the category has", () => {
    expect(effectivePoolSize(30, 2, 5, 22)).toEqual({ size: 22, categorySize: 22, raised: false });
    expect(effectivePoolSize(20, 4, 7, 24)).toEqual({ size: 24, categorySize: 24, raised: true });
    expect(effectivePoolSize(20, 4, 7, 20)).toEqual({ size: 20, categorySize: 20, raised: false });
  });
});

// A real category: football, 59 items.
const football = SIM_CATEGORIES.find((category) => category.slug === "football");
if (!football) throw new Error("no football");
const ids = (items: { id: string }[]) => items.map((item) => item.id);

function newGame(seed: number, overrides: Partial<Parameters<typeof makeSettings>[0]> = {}, playerCount = 2): GameState {
  return createGame({
    mode: "bot",
    settings: makeSettings({ categorySlug: "football", poolSize: 20, slotCount: 5, ...overrides }),
    players: makePlayers(playerCount, ["p1", "p2", "p3", "p4"]),
    items: football?.items ?? [],
    now: NOW,
    random: createSeededRandom(seed),
  });
}

describe("drawing the match pool", () => {
  it("draws the right number of different items from the category, in random order", () => {
    const pool = drawMatchPool(football.items, 20, createSeededRandom(1));
    expect(pool).toHaveLength(20);
    expect(new Set(ids(pool)).size).toBe(20);
    const categoryIds = new Set(ids(football.items));
    expect(pool.every((item) => categoryIds.has(item.id))).toBe(true);
    // Not just the category's first 20, and not in the category's order.
    expect(ids(pool)).not.toEqual(ids(football.items).slice(0, 20));
  });

  it("draws the same pool from the same seed, and a different one from another", () => {
    const one = ids(drawMatchPool(football.items, 20, createSeededRandom(7)));
    expect(ids(drawMatchPool(football.items, 20, createSeededRandom(7)))).toEqual(one);
    expect(ids(drawMatchPool(football.items, 20, createSeededRandom(8)))).not.toEqual(one);
  });

  it("can't draw more than the category has", () => {
    expect(drawMatchPool([makeItem("a", 1, 50), makeItem("b", 1, 50)], 20, createSeededRandom(1))).toHaveLength(2);
  });
});

describe("a game's match pool", () => {
  it("is drawn for each new game: the host's size, shared by everyone, the same for the same seed", () => {
    const game = newGame(3);
    expect(game.matchPool).toHaveLength(20);
    expect(game.itemPool).toEqual(game.matchPool.slice(1)); // the first one is on the table
    expect(game.currentItem).toEqual(game.matchPool[0]);
    expect(game.categorySize).toBe(59);
    expect(ids(newGame(3).matchPool)).toEqual(ids(game.matchPool));
    expect(ids(newGame(4).matchPool)).not.toEqual(ids(game.matchPool)); // a rematch draws a new pool
  });

  it("is raised to fit everyone's slots", () => {
    expect(newGame(3, { poolSize: 10, slotCount: 7 }, 4).matchPool).toHaveLength(28);
    expect(newGame(3, { poolSize: 30 }).matchPool).toHaveLength(30);
  });

  it("is the only thing that comes up: every item revealed or bought is from the pool", () => {
    let game = newGame(5, { slotCount: 5 }, 3);
    const poolIds = new Set(ids(game.matchPool));
    while (game.phase === "drafting") {
      expect(poolIds.has(game.currentItem?.id ?? "")).toBe(true);
      const playerId = getCurrentPlayerId(game) ?? "";
      const result = applyAction(game, { ...decideBotAction(game, playerId), playerId }, NOW);
      if (!result.ok) throw new Error(result.error);
      game = result.state;
    }
    for (const player of game.players) {
      for (const item of player.team) {
        expect(item?.isBench === true || poolIds.has(item?.id ?? "")).toBe(true);
      }
    }
  });

  it("stays secret: players only learn its size", () => {
    const state = toPublicState(newGame(3));
    expect("matchPool" in state).toBe(false);
    expect(state.poolSize).toBe(20);
    expect(state.categorySize).toBe(59);
  });
});

// Cricket, 55 items: Batter 19, Bowler 17, All-rounder 10, Wicketkeeper 9.
const cricket = SIM_CATEGORIES.find((category) => category.slug === "cricket");
if (!cricket) throw new Error("no cricket");

function countRoles(items: readonly { tag: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    counts[item.tag] = (counts[item.tag] ?? 0) + 1;
  }
  return counts;
}

describe("Balanced team: the pool in blocks of 10", () => {
  it.each([10, 20, 30])("pool %i: every block has 2 of each role plus 2 random, no item twice", (size) => {
    for (let seed = 1; seed <= 20; seed++) {
      const blocks = buildBalancedBlocks(cricket.items, size, createSeededRandom(seed), cricket.roles);
      expect(blocks).toHaveLength(size / 10);
      for (const block of blocks) {
        expect(block).toHaveLength(10);
        const counts = countRoles(block);
        for (const role of cricket.roles) {
          expect(counts[role] ?? 0).toBeGreaterThanOrEqual(2);
        }
        // 4 roles x 2 = 8; the 2 random ones can be any role.
        expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(10);
      }
      const all = blocks.flat();
      expect(new Set(ids(all)).size).toBe(size);
    }
  });

  it("shuffles the blocks together, so the reveal order doesn't give the blocks away", () => {
    const random = createSeededRandom(3);
    const pool = drawMatchPool(cricket.items, 20, random, cricket.roles);
    const blocks = buildBalancedBlocks(cricket.items, 20, createSeededRandom(3), cricket.roles);
    expect(new Set(ids(pool))).toEqual(new Set(ids(blocks.flat())));
    expect(ids(pool)).not.toEqual(ids(blocks.flat()));
  });

  it("draws the same pool from the same seed", () => {
    const one = ids(drawMatchPool(cricket.items, 30, createSeededRandom(11), cricket.roles));
    expect(ids(drawMatchPool(cricket.items, 30, createSeededRandom(11), cricket.roles))).toEqual(one);
    expect(ids(drawMatchPool(cricket.items, 30, createSeededRandom(12), cricket.roles))).not.toEqual(one);
  });

  it("fills with random items when a role runs out", () => {
    // Only 3 keepers: block 1 takes 2, block 2 the last one and a random item.
    const items = [
      ...Array.from({ length: 3 }, (_, i) => ({ ...makeItem(`k${i}`, 2, 60), tag: "Keeper" })),
      ...Array.from({ length: 30 }, (_, i) => ({ ...makeItem(`b${i}`, 2, 60), tag: "Batter" })),
      ...Array.from({ length: 30 }, (_, i) => ({ ...makeItem(`w${i}`, 2, 60), tag: "Bowler" })),
    ];
    for (let seed = 1; seed <= 10; seed++) {
      const blocks = buildBalancedBlocks(items, 30, createSeededRandom(seed), ["Keeper", "Batter", "Bowler"]);
      expect(blocks.map((block) => block.length)).toEqual([10, 10, 10]);
      expect(countRoles(blocks.flat()).Keeper).toBe(3);
      expect(new Set(ids(blocks.flat())).size).toBe(30);
    }
  });

  it("gives every role its share in a smaller last block when the pool was raised", () => {
    // 4 players x 7 slots: 28 = two blocks of 10 and one of 8.
    const blocks = buildBalancedBlocks(cricket.items, 28, createSeededRandom(5), cricket.roles);
    expect(blocks.map((block) => block.length)).toEqual([10, 10, 8]);
    const last = countRoles(blocks[2] ?? []);
    for (const role of cricket.roles) {
      expect(last[role] ?? 0).toBeGreaterThanOrEqual(1);
    }
  });

  it("with 5 roles takes 2 of each and nothing random", () => {
    const roles = ["A", "B", "C", "D", "E"];
    const items = roles.flatMap((role) => Array.from({ length: 10 }, (_, i) => ({ ...makeItem(`${role}${i}`, 2, 60), tag: role })));
    const [block] = buildBalancedBlocks(items, 10, createSeededRandom(2), roles);
    expect(Object.values(countRoles(block ?? []))).toEqual([2, 2, 2, 2, 2]);
  });

  it("is used for a new game with Balanced team on, and not with it off", () => {
    const game = (balancedTeam: boolean, seed: number) =>
      createGame({
        mode: "bot",
        settings: makeSettings({ categorySlug: "cricket", poolSize: 10, slotCount: 5, balancedTeam }),
        players: makePlayers(2, ["p1", "p2"]),
        items: cricket.items,
        roles: cricket.roles,
        now: NOW,
        random: createSeededRandom(seed),
      });
    for (let seed = 1; seed <= 30; seed++) {
      const counts = countRoles(game(true, seed).matchPool);
      expect(cricket.roles.every((role) => (counts[role] ?? 0) >= 2)).toBe(true);
    }
    // Off: a plain random sample, so some games miss a role's share (9 keepers in 55).
    const short = Array.from({ length: 30 }, (_, i) => countRoles(game(false, i + 1).matchPool)).filter(
      (counts) => (counts.Wicketkeeper ?? 0) < 2,
    );
    expect(short.length).toBeGreaterThan(0);
  });
});

describe("the pool in the results", () => {
  // 2 players, 2 slots, 6 items: a1 bought, a2 passed to the last one left,
  // a3 bought, a4 discarded (only p1 could take it), a5 bought; a6 never came up.
  function playedGame(): GameState {
    const items = ["a1", "a2", "a3", "a4", "a5", "a6"].map((id) => makeItem(id, 2, 70));
    let state = createGame({
      mode: "local",
      settings: makeSettings({ poolSize: 10, slotCount: 2, startingBudget: 10 }),
      players: makePlayers(2, ["p1", "p2"]),
      items,
      now: NOW,
      random: () => 0.999999, // keeps the written order
    });
    const step = (action: "buy" | "pass", playerId: string) => {
      const result = applyAction(state, { type: action, playerId }, NOW);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    };
    step("buy", "p1"); // a1 -> p1
    step("pass", "p2"); // a2 -> p1, the last one left
    step("buy", "p2"); // a3 -> p2; p1 is full now
    step("pass", "p2"); // a4: only p2 could take it, so it's discarded
    step("buy", "p2"); // a5 -> p2, and everyone is full
    return state;
  }

  it("lists every pool item in the order they came up, with who got it and for how much", () => {
    const state = playedGame();
    expect(state.phase).toBe("finished");
    expect(summarizeMatchPool(state).map((entry) => [entry.item.id, entry.outcome, entry.playerId, entry.paidPrice])).toEqual([
      ["a1", "bought", "p1", 2],
      ["a2", "bought", "p1", 2],
      ["a3", "bought", "p2", 2],
      ["a4", "discarded", null, null],
      ["a5", "bought", "p2", 2],
      ["a6", "not-reached", null, null],
    ]);
  });

  it("is only in the public state once the game is over", () => {
    const state = playedGame();
    expect(toPublicState(state).finalPool).toHaveLength(6);
    expect(toPublicState(newGame(3)).finalPool).toBeNull();
  });
});
