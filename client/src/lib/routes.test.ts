import { describe, expect, it } from "vitest";
import { gameFromPath, roomPath } from "./routes";

describe("routes", () => {
  it("knows which game a path belongs to", () => {
    expect(gameFromPath("/budget-draft")).toBe("budget-draft");
    expect(gameFromPath("/budget-draft/room/ABC123")).toBe("budget-draft");
    expect(gameFromPath("/spy/play")).toBe("spy");
    expect(gameFromPath("/")).toBeNull();
    expect(gameFromPath("/join/ABC123")).toBeNull();
    expect(gameFromPath("/spyglass")).toBeNull();
  });

  it("builds room links per game", () => {
    expect(roomPath("spy", "ABC123")).toBe("/spy/room/ABC123");
    expect(roomPath("budget-draft", "ABC123")).toBe("/budget-draft/room/ABC123");
  });
});
