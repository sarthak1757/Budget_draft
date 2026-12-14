import { describe, expect, it } from "vitest";
import { dueBotOffers, emptyQueues, findEntry, joinQueue, leaveQueue, takeMatch, takeWithBots, type QueueState } from "../queue";
import { RateLimiter } from "../rateLimiter";

function queued(state: QueueState, mode: keyof QueueState): string[] {
  return state[mode].map((entry) => entry.socketId);
}

describe("joinQueue / leaveQueue", () => {
  it("keeps one entry per socket, even when it joins again", () => {
    let state = emptyQueues();
    state = joinQueue(state, "spy:classic", "a", "Ann", 0);
    state = joinQueue(state, "spy:classic", "a", "Ann", 5);
    expect(queued(state, "spy:classic")).toEqual(["a"]);
  });

  it("moves a socket that joins another queue", () => {
    let state = joinQueue(emptyQueues(), "spy:classic", "a", "Ann", 0);
    state = joinQueue(state, "budget:auction", "a", "Ann", 1);
    expect(queued(state, "spy:classic")).toEqual([]);
    expect(queued(state, "budget:auction")).toEqual(["a"]);
    expect(findEntry(state, "a")?.mode).toBe("budget:auction");
  });

  it("removes a player who leaves mid-queue and keeps the others in order", () => {
    let state = emptyQueues();
    for (const id of ["a", "b", "c"]) state = joinQueue(state, "budget:classic", id, id, 0);
    const left = leaveQueue(state, "b");
    expect(left.mode).toBe("budget:classic");
    expect(queued(left.state, "budget:classic")).toEqual(["a", "c"]);
    expect(leaveQueue(left.state, "b").mode).toBeNull();
  });
});

describe("takeMatch", () => {
  it("waits for the minimum and takes the longest-waiting players up to the maximum", () => {
    let state = emptyQueues();
    state = joinQueue(state, "spy:classic", "a", "A", 0);
    for (const id of ["b", "c"]) state = joinQueue(state, "spy:classic", id, id, 1);
    expect(takeMatch(state, "spy:classic").matched).toEqual([]); // 3 < 4

    for (const id of ["d", "e", "f", "g", "h", "i", "j"]) state = joinQueue(state, "spy:classic", id, id, 2);
    const { state: after, matched } = takeMatch(state, "spy:classic");
    expect(matched.map((entry) => entry.socketId)).toEqual(["a", "b", "c", "d", "e", "f", "g", "h"]);
    expect(queued(after, "spy:classic")).toEqual(["i", "j"]);
  });

  it("never mixes games or modes", () => {
    let state = emptyQueues();
    state = joinQueue(state, "budget:classic", "c1", "c1", 0);
    state = joinQueue(state, "budget:auction", "a1", "a1", 0);
    state = joinQueue(state, "spy:classic", "s1", "s1", 0);
    state = joinQueue(state, "spy:speed", "p1", "p1", 0);
    for (const mode of ["budget:classic", "budget:auction", "spy:classic", "spy:speed"] as const) {
      expect(takeMatch(state, mode).matched).toEqual([]);
    }
    state = joinQueue(state, "budget:auction", "a2", "a2", 1);
    const { matched } = takeMatch(state, "budget:auction");
    expect(matched.map((entry) => entry.socketId)).toEqual(["a1", "a2"]);
  });
});

describe("bot offers", () => {
  it("offers bots once, after the wait", () => {
    let state = joinQueue(emptyQueues(), "budget:classic", "a", "A", 0);
    expect(dueBotOffers(state, 29_999, 30_000).offers).toEqual([]);
    const due = dueBotOffers(state, 30_000, 30_000);
    expect(due.offers).toEqual([{ mode: "budget:classic", socketId: "a" }]);
    state = due.state;
    expect(dueBotOffers(state, 60_000, 30_000).offers).toEqual([]);
  });

  it("takes the accepting player first, then others from the same queue only", () => {
    let state = emptyQueues();
    state = joinQueue(state, "spy:speed", "old", "Old", 0);
    state = joinQueue(state, "spy:speed", "me", "Me", 1);
    state = joinQueue(state, "spy:classic", "other", "Other", 1);
    const { taken, mode, state: after } = takeWithBots(state, "me", 6);
    expect(mode).toBe("spy:speed");
    expect(taken.map((entry) => entry.socketId)).toEqual(["me", "old"]);
    expect(queued(after, "spy:speed")).toEqual([]);
    expect(queued(after, "spy:classic")).toEqual(["other"]);
  });
});

describe("RateLimiter", () => {
  it("allows a burst, then refuses until the window passes", () => {
    const limiter = new RateLimiter(3, 1000);
    expect([0, 1, 2, 3].map((at) => limiter.allow("s", at))).toEqual([true, true, true, false]);
    expect(limiter.allow("other", 3)).toBe(true);
    expect(limiter.allow("s", 1001)).toBe(true);
  });
});
