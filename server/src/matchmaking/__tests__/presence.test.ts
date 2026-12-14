import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Presence } from "@budget-draft/shared";
import { addBot, addPlayer, addSpectator, createRoom, makePublic, markPlayerConnected } from "../../rooms/room";
import { computePresence } from "../presence";
import { join, quickPlay, SocketTestHarness } from "../../test/socketTestUtils";

const NO_QUEUES = { "budget:classic": 0, "budget:auction": 0, "spy:classic": 0, "spy:speed": 0 };

describe("computePresence", () => {
  it("counts connected people per game, plus each game's queues, and leaves bots out", () => {
    const budget = createRoom("AAAAAA", "football", 0);
    makePublic(budget, "budget:classic");
    addPlayer(budget, { id: "a", name: "A" }, 0);
    addPlayer(budget, { id: "b", name: "B" }, 0);
    addBot(budget, "Ada (bot)", 0);
    markPlayerConnected(budget, "b", false, 0);
    const spy = createRoom("BBBBBB", "spy", 0, null, null, "spy");
    addPlayer(spy, { id: "c", name: "C" }, 0);
    addSpectator(spy, { id: "d", name: "D" });

    const presence = computePresence([budget, spy], { ...NO_QUEUES, "budget:auction": 2, "spy:speed": 1 }, 9);
    expect(presence).toEqual({
      online: 9,
      games: { "budget-draft": { online: 3, inQueue: 2 }, spy: { online: 3, inQueue: 1 } },
    });
  });
});

describe("presence broadcast", () => {
  const harness = new SocketTestHarness();
  beforeAll(async () => {
    await harness.start();
  });
  afterAll(async () => {
    await harness.stop();
  });

  it("sends the counts on connect, then on the beat only when they change", async () => {
    const watcher = await harness.newClient();
    const seen: Presence[] = [];
    const first = new Promise<Presence>((resolve) => watcher.once("presence", resolve));
    watcher.on("presence", (presence) => seen.push(presence));
    expect((await first).games.spy.inQueue).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 250)); // the beat picks up this new connection
    seen.length = 0;
    await new Promise((resolve) => setTimeout(resolve, 350)); // three beats, nothing changes
    expect(seen).toEqual([]);

    const player = await harness.newClient();
    await quickPlay(player, "spy", "speed", "Queued");
    const seated = await harness.newClient();
    await join(seated, await harness.createRoom(), "Seated");
    await new Promise((resolve) => setTimeout(resolve, 250));
    const latest = seen.at(-1);
    expect(latest?.games.spy).toEqual({ online: 1, inQueue: 1 });
    expect(latest?.games["budget-draft"]).toEqual({ online: 1, inQueue: 0 });
    expect(latest?.online).toBe(3);
    // Two changes in a row arrived as one update per beat, not one per event.
    expect(seen.length).toBeLessThanOrEqual(2);
  });
});
