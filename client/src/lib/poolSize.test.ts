import { describe, expect, it } from "vitest";
import type { PoolEntry } from "@budget-draft/shared";
import { describeOutcome, describePool, describePoolMix } from "./poolSize";

describe("describePool", () => {
  it("shows the pool against the category", () => {
    expect(describePool(20, 2, 5, 48)).toEqual({ summary: "Pool: 20 of 48 items", note: null });
  });

  it("says so when the pool is raised to fit everyone's slots", () => {
    expect(describePool(10, 4, 7, 48)).toEqual({
      summary: "Pool: 28 of 48 items",
      note: "Raised from 10 to 28: 4 players × 7 slots need 28 items.",
    });
  });

  it("can't draw more than the category has", () => {
    expect(describePool(30, 2, 5, 24)).toEqual({ summary: "Pool: 24 of 24 items", note: null });
    expect(describePool(20, 8, 7, 45).note).toBe("This category only has 45 items for 56 slots, so some slots will get a $0 bench player.");
  });

  it("shows just the size while the category is loading", () => {
    expect(describePool(20, 2, 5, null)).toEqual({ summary: "Pool: 20 items", note: null });
  });
});

let nextId = 0;
function entry(tag: string, outcome: PoolEntry["outcome"], playerId: string | null = null, paidPrice: number | null = null): PoolEntry {
  nextId += 1;
  return { item: { id: `i${nextId}`, name: "X", category: "c", price: 5, rating: 70, tag }, outcome, playerId, paidPrice };
}

describe("describeOutcome", () => {
  const players = [{ id: "p1", name: "Alex" }];
  it("says who got it and what they paid", () => {
    expect(describeOutcome(entry("A", "bought", "p1", 1), players)).toBe("Alex · $1");
  });
  it("says nobody took it, or that it never came up", () => {
    expect(describeOutcome(entry("A", "discarded"), players)).toBe("Nobody");
    expect(describeOutcome(entry("A", "not-reached"), players)).toBe("Not reached");
  });
});

describe("describePoolMix", () => {
  it("counts each role, in the category's order", () => {
    const pool = [entry("Bowler", "bought"), entry("Batter", "bought"), entry("Batter", "discarded"), entry("Keeper", "not-reached")];
    expect(describePoolMix(pool, ["Batter", "Bowler", "Keeper", "All-rounder"])).toBe(
      "Mix: 2 Batter · 1 Bowler · 1 Keeper · 0 All-rounder",
    );
  });
  it("says nothing without Balanced team", () => {
    expect(describePoolMix([entry("A", "bought")], [])).toBeNull();
  });
});
