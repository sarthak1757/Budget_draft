import { describe, expect, it } from "vitest";
import { decideBotAction, guessRatingFromPrice } from "../bot";
import { itemsTheBotMightGet } from "../bots/planning";
import { handOverIfBotPasses, itemsAreRunningOut, makeBotView } from "../bots/view";
import { createGame } from "../engine";
import { createSeededRandom } from "../seededRandom";
import { makeItem, makeItems, makePlayers, makeSettings, NOW, startGame } from "./helpers";

function gameWithFirstItem(price: number, rating: number, extraItems = 30, draftStyle: "classic" | "auction" = "classic") {
  const items = [makeItem("first", price, rating), ...makeItems(extraItems)];
  return startGame({ mode: "bot", botIds: ["p1"], items, settings: { draftStyle } });
}

describe("decideBotAction", () => {
  it("buys good value items (rating/price >= threshold)", () => {
    expect(decideBotAction(gameWithFirstItem(5, 70), "p1")).toEqual({ type: "buy" }); // ratio 14
  });

  it("passes on poor value items", () => {
    expect(decideBotAction(gameWithFirstItem(8, 70), "p1")).toEqual({ type: "pass" }); // ratio 8.75
  });

  it("passes when the budget rule blocks the buy", () => {
    // A great deal ($2 for rating 99), but with $3 and 3 empty slots the bot may only spend $1.
    const state = gameWithFirstItem(2, 99);
    const bot = state.players[0];
    if (bot) {
      bot.budget = 3;
    }
    expect(decideBotAction(state, "p1")).toEqual({ type: "pass" });
  });

  it("buys anything affordable when items are running out", () => {
    // 2 players x 3 slots = 6 empty slots, only 4 items in total.
    expect(decideBotAction(gameWithFirstItem(8, 40, 3), "p1")).toEqual({ type: "buy" });
  });

  describe("in an auction", () => {
    it("opens with the minimum bid on a good item", () => {
      const state = gameWithFirstItem(9, 70, 30, "auction"); // $1 for rating 70 is a steal
      expect(decideBotAction(state, "p1")).toEqual({ type: "bid", amount: 1 });
    });

    it("stops bidding once the next bid is poor value", () => {
      const state = gameWithFirstItem(9, 70, 30, "auction");
      state.auction = { highBid: 7, highBidderId: "p2" }; // next bid $8: ratio 8.75
      expect(decideBotAction(state, "p1")).toEqual({ type: "pass" });
    });
  });
});

describe("bots and mystery items", () => {
  it("judge a mystery item by its price, not its hidden rating", () => {
    // Rated 99 for $9 would be a great buy, but the bot can't see that.
    const state = gameWithFirstItem(9, 99);
    if (state.currentItem) state.currentItem.isMystery = true;
    expect(decideBotAction(state, "p1")).toEqual({ type: "pass" });
  });

  it("guess about 50 for a $1 item and 95 for a $10 item", () => {
    expect(guessRatingFromPrice(1)).toBe(50);
    expect(guessRatingFromPrice(10)).toBe(95);
  });
});

describe("handOverIfBotPasses", () => {
  function twoPlayerGame(draftStyle: "classic" | "auction" = "classic") {
    return startGame({ items: [makeItem("x", 5, 70), ...makeItems(30)], botIds: ["p1"], settings: { draftStyle } });
  }

  it("names the last one left and their price: the item's price in Classic, $1 in an auction", () => {
    const classic = handOverIfBotPasses(makeBotView(twoPlayerGame(), "p1"));
    expect(classic).toMatchObject({ player: { id: "p2" }, price: 5 });
    const auction = handOverIfBotPasses(makeBotView(twoPlayerGame("auction"), "p1"));
    expect(auction).toMatchObject({ player: { id: "p2" }, price: 1 });
  });

  it("is null when a pass hands nothing over", () => {
    // Three still to decide: the next one chooses.
    const three = startGame({ playerCount: 3, items: makeItems(30), botIds: ["p1"] });
    expect(handOverIfBotPasses(makeBotView(three, "p1"))).toBeNull();
    // A bid is on: the bidding decides, as always.
    const bidding = { ...twoPlayerGame("auction"), auction: { highBid: 2, highBidderId: "p2" } };
    expect(handOverIfBotPasses(makeBotView(bidding, "p1"))).toBeNull();
    // The other player couldn't take it ($3 for 3 empty slots: $1 at most), so it would be discarded.
    const broke = twoPlayerGame();
    const other = broke.players[1];
    if (other) other.budget = 3;
    expect(handOverIfBotPasses(makeBotView(broke, "p1"))).toBeNull();
  });
});

describe("the bot's view of the pool", () => {
  // 40 items in the category, a pool of 10: the bot can't tell which 10.
  const category = makeItems(40, 1, 50).map((item, index) => ({ ...item, rating: 50 + index, price: 1 + (index % 10) }));
  function game(seed: number) {
    return createGame({
      mode: "bot",
      settings: makeSettings({ poolSize: 10, slotCount: 3 }),
      players: makePlayers(2, ["p1", "p2"]),
      items: category,
      now: NOW,
      random: createSeededRandom(seed),
    });
  }
  const key = (item: { rating: number; price: number; tag: string }) => `${item.rating}/${item.price}/${item.tag}`;

  it("sees every unrevealed item of the category, not just the pool, so it can't tell which were drawn", () => {
    for (const seed of [1, 2, 3]) {
      const state = game(seed);
      const view = makeBotView(state, "p1");
      expect(view.unseen).toHaveLength(39); // everything but the item on the table
      const current = state.currentItem;
      const all = [...view.unseen.map(key), current ? key(current) : ""].sort();
      expect(all).toEqual(category.map(key).sort());
      expect(view.game.itemsRemaining).toBe(9); // what it does know: how many more will come up
    }
  });

  it("knows items are running out from how many are left in the pool, not in the category", () => {
    const state = game(1);
    expect(itemsAreRunningOut(makeBotView(state, "p1"))).toBe(false); // 10 items, 6 empty slots
    state.itemPool = state.itemPool.slice(0, 4); // 5 items left with the one on the table
    expect(itemsAreRunningOut(makeBotView(state, "p1"))).toBe(true);
  });

  it("plans on its share of the items still to come, spread over everything unseen", () => {
    const unseen = Array.from({ length: 40 }, (_, i) => ({ rating: 50 + i, price: 1, tag: "" }));
    const mine = itemsTheBotMightGet(unseen, 2, 10);
    expect(mine).toHaveLength(5); // 10 to come, 2 players drafting
    expect(mine.map((item) => item.rating)).toEqual([89, 81, 73, 65, 57]);
    expect(itemsTheBotMightGet(unseen, 2)).toHaveLength(20); // a full category: every other item
  });
});
