import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MatchFound } from "@budget-draft/shared";
import { nextMatch, quickPlay, SocketTestHarness, waitForRoom, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  // Turns of 2s, so a seat sits waiting for its player while we watch.
  await harness.start({ matchmaking: { countdownMs: 150, takeoverMs: 600 }, timers: { turnSeconds: 2, bidSeconds: 2, voteSeconds: 2 } });
});

afterAll(async () => {
  await harness.stop();
});

async function pairUp(mode: "classic" | "auction"): Promise<{ a: Client; b: Client; ma: MatchFound; mb: MatchFound }> {
  const a = await harness.newClient();
  const b = await harness.newClient();
  const aMatch = nextMatch(a);
  const bMatch = nextMatch(b);
  await quickPlay(a, "budget-draft", mode, "Stays");
  await quickPlay(b, "budget-draft", mode, "Drops");
  const [ma, mb] = await Promise.all([aMatch, bMatch]);
  await waitForRoom(a, (room) => room.game !== null);
  return { a, b, ma, mb };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("disconnects in public games", () => {
  it("keeps the seat for a player who comes back in time", async () => {
    const { b, mb } = await pairUp("classic");
    b.disconnect();
    await sleep(200);
    const back = await harness.newClient();
    const rejoined = await back.emitWithAck("room:join", { code: mb.code, playerName: "Drops", playerId: mb.playerId });
    expect(rejoined.ok && rejoined.data.playerId).toBe(mb.playerId);
    await sleep(700); // past the takeover time
    const room = harness.server.rooms.get(mb.code);
    expect(room?.publicRoom?.botIds).toEqual([]);
    expect(room?.game?.players.find((player) => player.id === mb.playerId)?.isBot).toBe(false);
  });

  it("gives the seat to a bot after the wait, and the player can't take it back", async () => {
    const { a, b, mb } = await pairUp("auction");
    const takenOver = waitForRoom(a, (room) => room.players.some((player) => player.id === mb.playerId && player.isBot === true), 3000);
    b.disconnect();
    const room = await takenOver;
    expect(room.game?.players.find((player) => player.id === mb.playerId)?.isBot).toBe(true);
    expect(room.players.find((player) => player.id === mb.playerId)?.isConnected).toBe(true);

    // The bot plays the seat: the game reaches the end without them.
    const finished = waitForRoom(a, (snapshot) => snapshot.game?.phase === "finished", 30_000);

    const back = await harness.newClient();
    const rejoined = await back.emitWithAck("room:join", { code: mb.code, playerName: "Drops", playerId: mb.playerId });
    if (!rejoined.ok) throw new Error(rejoined.error);
    expect(rejoined.data.playerId).not.toBe(mb.playerId);
    expect(rejoined.data.notice).toContain("a bot took your seat");
    expect(rejoined.data.room.spectators.map((spectator) => spectator.id)).toEqual([rejoined.data.playerId]);
    expect(harness.server.rooms.get(mb.code)?.publicRoom?.botIds).toEqual([mb.playerId]);
    // Their old seat refuses their moves (the socket is a spectator now).
    const move = await back.emitWithAck("turn:action", { action: "pass", roundNumber: room.game?.roundNumber ?? 1 });
    expect(move.ok).toBe(false);

    // Stays keeps playing (passing) until the end.
    a.on("item:reveal", ({ state }) => {
      a.emit("turn:action", { action: "pass", roundNumber: state.roundNumber }, () => undefined);
    });
    expect((await finished).game?.phase).toBe("finished");
  });
});
