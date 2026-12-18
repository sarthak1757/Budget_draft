import { describe, expect, it } from "vitest";
import { describePool } from "./poolSize";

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
