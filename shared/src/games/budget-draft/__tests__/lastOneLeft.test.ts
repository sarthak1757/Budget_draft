import { describe, expect, it } from "vitest";
import type { GameState } from "../../../types/game";
import { applyAction, getCurrentPlayerId, type EngineResult, type PlayerAction } from "../engine";
import { discountedPrice, hasPowerUp } from "../powerUps";
import { buildTurnQueue } from "../turns";
import { makeItem, makeItems, NOW, startGame } from "./helpers";

// Last one left gets it: once everyone else in the round has passed, the one
// player still in takes the item automatically. These tests set up a round
// directly (budgets and teams), then play it out.

function act(state: GameState, action: PlayerAction): GameState {
  const result: EngineResult = applyAction(state, action, NOW);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function pass(state: GameState, playerId: string, auto = false): GameState {
  return act(state, { type: "pass", playerId, auto });
}

// The first item is `first`; then cheap filler. Changes to players are made
// before the round's queue is worked out again, as the engine would.
function classicRound(options: {
  players: number;
  first?: ReturnType<typeof makeItem>;
  setup?: (state: GameState) => void;
  powerUps?: boolean;
}) {
  const first = options.first ?? makeItem("star", 6, 90);
  const state = startGame({
    playerCount: options.players,
    items: [first, ...makeItems(20)],
    settings: { powerUps: options.powerUps ?? false },
  });
  options.setup?.(state);
  requeue(state);
  return state;
}

function requeue(state: GameState): void {
  const item = state.currentItem;
  if (item === null) return;
  // As the engine does: an unused Discount lowers the least a player could pay.
  const { queue, cantAfford } = buildTurnQueue(state.players, state.firstPlayerIndex, (candidate) =>
    state.settings.powerUps && hasPowerUp(candidate, "discount") ? discountedPrice(item.price) : item.price,
  );
  state.turnQueue = queue;
  state.cantAffordIds = cantAfford;
}

function player(state: GameState, id: string) {
  const found = state.players.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

const fill = (count: number) => Array.from({ length: count }, (_, i) => ({ ...makeItem(`own${i}`, 1, 40), paidPrice: 1 }));

describe("last one left gets it (Classic)", () => {
  it("2 players: I pass, so it goes straight to the other player at its price", () => {
    const state = pass(classicRound({ players: 2 }), "p1");
    expect(state.lastEvents).toEqual([
      { type: "passed", playerId: "p1", item: makeItem("star", 6, 90), auto: false },
      { type: "bought", playerId: "p2", item: makeItem("star", 6, 90), price: 6, lastOneLeft: true },
    ]);
    expect(player(state, "p2").team[0]).toMatchObject({ id: "star", paidPrice: 6 });
    expect(player(state, "p2").budget).toBe(14);
    expect(state.currentItem?.id).toBe("i1"); // they were never asked: the next item is up
  });

  it("3 players: the second still chooses; after two passes the third gets it", () => {
    let state = pass(classicRound({ players: 3 }), "p1");
    expect(getCurrentPlayerId(state)).toBe("p2");
    state = pass(state, "p2");
    expect(state.lastEvents.at(-1)).toMatchObject({ type: "bought", playerId: "p3", price: 6, lastOneLeft: true });
    expect(player(state, "p3").team[0]?.id).toBe("star");
  });

  it("3 players: buying still works as before (the first to buy gets it)", () => {
    let state = pass(classicRound({ players: 3 }), "p1");
    state = act(state, { type: "buy", playerId: "p2" });
    expect(state.lastEvents.at(-1)).toEqual({ type: "bought", playerId: "p2", item: makeItem("star", 6, 90), price: 6 });
  });

  it("4 players: three passes and the fourth gets it", () => {
    let state = classicRound({ players: 4 });
    for (const id of ["p1", "p2", "p3"]) {
      expect(getCurrentPlayerId(state)).toBe(id);
      state = pass(state, id);
    }
    expect(state.lastEvents.at(-1)).toMatchObject({ type: "bought", playerId: "p4", lastOneLeft: true });
  });

  it("counts a timer's auto-pass like any pass", () => {
    const state = pass(classicRound({ players: 2 }), "p1", true);
    expect(state.lastEvents.map((event) => event.type)).toEqual(["passed", "bought"]);
    expect(player(state, "p2").team[0]?.id).toBe("star");
  });

  it("leaves out a player with no empty slot: 4 players, one full, the last of the other three gets it", () => {
    let state = classicRound({ players: 4, setup: (s) => (player(s, "p3").team = fill(3)) });
    expect(state.turnQueue).toEqual(["p1", "p2", "p4"]);
    state = pass(pass(state, "p1"), "p2");
    expect(state.lastEvents.at(-1)).toMatchObject({ type: "bought", playerId: "p4", lastOneLeft: true });
  });

  it("leaves out a player who can't afford it: 3 players, one broke, the other gets it", () => {
    // $3 for 3 empty slots: they may spend $1, and the item costs $6.
    const state = pass(classicRound({ players: 3, setup: (s) => (player(s, "p2").budget = 3) }), "p1");
    expect(state.lastEvents.at(-1)).toMatchObject({ type: "bought", playerId: "p3", lastOneLeft: true });
    expect(player(state, "p2").team.every((slot) => slot === null)).toBe(true);
  });

  it("2 players, the other can't afford it: I choose as always, and a pass discards it", () => {
    let state = classicRound({ players: 2, setup: (s) => (player(s, "p2").budget = 3) });
    expect(state.turnQueue).toEqual(["p1"]);
    expect(state.cantAffordIds).toEqual(["p2"]);
    state = pass(state, "p1");
    expect(state.lastEvents.map((event) => event.type)).toEqual(["passed", "discarded"]);
    expect(player(state, "p2").team.every((slot) => slot === null)).toBe(true);
  });

  it("2 players, the other has no empty slot: I choose as always, and a pass discards it", () => {
    let state = classicRound({ players: 2, setup: (s) => (player(s, "p2").team = fill(3)) });
    expect(state.turnQueue).toEqual(["p1"]);
    state = pass(state, "p1");
    expect(state.lastEvents.map((event) => event.type)).toEqual(["passed", "discarded"]);
  });

  it("discards it when the last one left can only afford it with their Discount", () => {
    // $8 with 3 empty slots: they may spend $6 and the item is $7 ($5 with Discount),
    // so they're in the round, but they can't be handed it at full price.
    const pricey = makeItem("pricey", 7, 88);
    let state = classicRound({ players: 2, first: pricey, powerUps: true, setup: (s) => (player(s, "p2").budget = 8) });
    expect(state.turnQueue).toEqual(["p1", "p2"]);
    state = pass(state, "p1");
    expect(state.lastEvents).toEqual([
      { type: "passed", playerId: "p1", item: pricey, auto: false },
      { type: "discarded", item: pricey, playerId: "p2" },
    ]);
    expect(player(state, "p2").budget).toBe(8);
  });
});

function auctionRound(options: { players: number; setup?: (state: GameState) => void }) {
  const state = startGame({
    playerCount: options.players,
    items: [makeItem("star", 6, 90), ...makeItems(20)],
    settings: { draftStyle: "auction" },
  });
  options.setup?.(state);
  // In an auction the least anyone can pay is the $1 opening bid.
  const { queue, cantAfford } = buildTurnQueue(state.players, state.firstPlayerIndex, () => 1);
  state.turnQueue = queue;
  state.cantAffordIds = cantAfford;
  return state;
}

function bid(state: GameState, playerId: string, amount: number): GameState {
  return act(state, { type: "bid", playerId, amount });
}

describe("last one left gets it (Auction)", () => {
  it("2 players: I pass before any bid, so the other gets it for the opening $1", () => {
    const state = pass(auctionRound({ players: 2 }), "p1");
    expect(state.lastEvents.at(-1)).toEqual({ type: "bought", playerId: "p2", item: makeItem("star", 6, 90), price: 1, lastOneLeft: true });
    expect(player(state, "p2").budget).toBe(19);
    expect(state.currentItem?.id).toBe("i1");
  });

  it("bidding works as before: I bid $1, they go $2, $3, $4, I bid $5, they pass, I win at $5", () => {
    let state = auctionRound({ players: 2 });
    state = bid(state, "p1", 1);
    state = bid(state, "p2", 2);
    state = bid(state, "p1", 3);
    state = bid(state, "p2", 4);
    state = bid(state, "p1", 5);
    state = pass(state, "p2");
    expect(state.lastEvents.at(-1)).toEqual({ type: "bought", playerId: "p1", item: makeItem("star", 6, 90), price: 5 });
    expect(player(state, "p1").budget).toBe(15);
  });

  it("3 players: after two passes the third gets it for $1", () => {
    let state = pass(auctionRound({ players: 3 }), "p1");
    expect(getCurrentPlayerId(state)).toBe("p2");
    state = pass(state, "p2");
    expect(state.lastEvents.at(-1)).toMatchObject({ type: "bought", playerId: "p3", price: 1, lastOneLeft: true });
  });

  it("3 players: once someone has bid, passes leave it to the high bidder at their bid", () => {
    let state = bid(auctionRound({ players: 3 }), "p1", 2);
    state = pass(pass(state, "p2"), "p3");
    expect(state.lastEvents.at(-1)).toEqual({ type: "bought", playerId: "p1", item: makeItem("star", 6, 90), price: 2 });
  });

  it("4 players: three passes and the fourth gets it for $1", () => {
    let state = auctionRound({ players: 4 });
    for (const id of ["p1", "p2", "p3"]) {
      state = pass(state, id);
    }
    expect(state.lastEvents.at(-1)).toMatchObject({ type: "bought", playerId: "p4", price: 1, lastOneLeft: true });
  });

  it("leaves out players with no empty slot or no money to bid: 4 players, two out, one pass is enough", () => {
    let state = auctionRound({
      players: 4,
      setup: (s) => {
        player(s, "p2").team = fill(3);
        player(s, "p3").budget = 0;
      },
    });
    expect(state.turnQueue).toEqual(["p1", "p4"]);
    state = pass(state, "p1");
    expect(state.lastEvents.at(-1)).toMatchObject({ type: "bought", playerId: "p4", price: 1, lastOneLeft: true });
  });

  it("2 players, the other has no empty slot: I choose as always, and a pass discards it", () => {
    let state = auctionRound({ players: 2, setup: (s) => (player(s, "p2").team = fill(3)) });
    expect(state.turnQueue).toEqual(["p1"]);
    state = pass(state, "p1");
    expect(state.lastEvents.map((event) => event.type)).toEqual(["passed", "discarded"]);
  });
});
