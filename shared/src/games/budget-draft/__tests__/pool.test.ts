import { describe, expect, it } from "vitest";
import { gameSettingsSchema } from "../../../schemas";
import type { GameState } from "../../../types/game";
import { decideBotAction } from "../bot";
import { DEFAULT_SETTINGS } from "../constants";
import { applyAction, createGame, getCurrentPlayerId } from "../engine";
import { drawMatchPool, effectivePoolSize } from "../pool";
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
