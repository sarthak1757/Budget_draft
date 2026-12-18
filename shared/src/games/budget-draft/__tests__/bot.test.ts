import { describe, expect, it } from "vitest";
import { decideBotAction, guessRatingFromPrice } from "../bot";
import { handOverIfBotPasses, makeBotView } from "../bots/view";
import { makeItem, makeItems, startGame } from "./helpers";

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
