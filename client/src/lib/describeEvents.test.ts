import { describe, expect, it } from "vitest";
import type { Item, PlayerState } from "@budget-draft/shared";
import { describeEvent } from "./describeEvents";
import { getInitials } from "../components/Avatar";

const item: Item = { id: "x", name: "Hot Dog", category: "fast-food", price: 6, rating: 76, tag: "Classic" };
const players: PlayerState[] = [{ id: "a", name: "Asha", isBot: false, isConnected: true, budget: 10, team: [], usedPowerUps: [] }];

describe("describeEvent", () => {
  it("describes buys, bids, passes, timeouts and discards", () => {
    expect(describeEvent({ type: "bought", playerId: "a", item, price: 6 }, players)).toBe("Asha bought Hot Dog for $6");
    // An auction win shows what was paid, not the listed price.
    expect(describeEvent({ type: "bought", playerId: "a", item, price: 3 }, players)).toBe("Asha bought Hot Dog for $3");
    expect(describeEvent({ type: "bid", playerId: "a", item, amount: 4 }, players)).toBe("Asha bid $4");
    expect(describeEvent({ type: "passed", playerId: "a", item, auto: false }, players)).toBe("Asha passed on Hot Dog");
    expect(describeEvent({ type: "passed", playerId: "a", item, auto: true }, players)).toBe("Asha ran out of time and passed");
    expect(describeEvent({ type: "discarded", item }, players)).toBe("Nobody bought Hot Dog, so it's gone");
    expect(describeEvent({ type: "vetoed", playerId: "a", item }, players)).toBe("Asha vetoed Hot Dog");
    // Last one left gets it, or loses it when they can't take it.
    expect(describeEvent({ type: "bought", playerId: "a", item, price: 1, lastOneLeft: true }, players)).toBe(
      "Everyone else passed, so Asha gets Hot Dog for $1",
    );
    expect(describeEvent({ type: "discarded", item, playerId: "a" }, players)).toBe("Asha can't take Hot Dog, so it's gone");
    // Says that someone peeked, never what they saw.
    expect(describeEvent({ type: "peeked", playerId: "a" }, players)).toBe("Asha peeked at the next item");
  });
});

describe("getInitials", () => {
  it("uses first and last word", () => {
    expect(getInitials("Lionel Messi")).toBe("LM");
    expect(getInitials("Rodri")).toBe("R");
    expect(getInitials("Monkey D. Luffy")).toBe("ML");
  });
});
