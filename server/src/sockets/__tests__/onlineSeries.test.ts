import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { PublicGameState, RoomSnapshot } from "@budget-draft/shared";
import { buyUntilDraftEnds, join, readyAll, SocketTestHarness, waitForState, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(() => harness.start());
afterEach(() => harness.disconnectAll());
afterAll(() => harness.stop());

function waitForRoomUpdate(client: Client, check: (room: RoomSnapshot) => boolean) {
  return new Promise<RoomSnapshot>((resolve) => {
    const onUpdate = (room: RoomSnapshot) => {
      if (check(room)) {
        client.off("room:update", onUpdate);
        resolve(room);
      }
    };
    client.on("room:update", onUpdate);
  });
}

// A 2-player Best of 3 room, started. Returns the clients and the first state.
async function startSeriesRoom() {
  const code = await harness.createRoom();
  const host = await harness.newClient();
  const guest = await harness.newClient();
  const hostJoin = await join(host, code, "Asha");
  const guestJoin = await join(guest, code, "Ben");
  expect(await guest.emitWithAck("room:series", { bestOf: 3 })).toEqual({ ok: false, error: "Only the host can change settings" });
  const seriesSet = waitForRoomUpdate(guest, (room) => room.bestOf === 3);
  expect(await host.emitWithAck("room:series", { bestOf: 3 })).toEqual({ ok: true, data: null });
  await seriesSet;
  await host.emitWithAck("room:settings", { ...hostJoin.room.settings, slotCount: 3 });
  await readyAll([host, guest]);
  const first = waitForState(host, (state) => state.roundNumber === 1);
  expect(await host.emitWithAck("game:start")).toEqual({ ok: true, data: null });
  const clients = new Map<string, Client>([
    [hostJoin.playerId, host],
    [guestJoin.playerId, guest],
  ]);
  return { host, guest, clients, state: await first };
}

// Plays the current game to the end and returns the room update that carries the series.
async function playToEnd(clients: Map<string, Client>, host: Client, state: PublicGameState, gamesBefore: number) {
  const counted = waitForRoomUpdate(host, (room) => room.series !== null && room.series.gamesPlayed === gamesBefore + 1);
  await buyUntilDraftEnds(clients, host, state);
  return counted;
}

describe("Best of 3", () => {
  it("refuses an unknown series length", async () => {
    const code = await harness.createRoom();
    const host = await harness.newClient();
    await join(host, code, "Asha");
    expect(await host.emitWithAck("room:series", { bestOf: 5 } as never)).toEqual({ ok: false, error: "Pick a single game or Best of 3" });
  });

  it("keeps score across rematches until someone wins the series, then starts a new one", async () => {
    const { host, clients, state } = await startSeriesRoom();
    const afterFirst = await playToEnd(clients, host, state, 0);
    expect(afterFirst.series?.bestOf).toBe(3);
    expect(afterFirst.series?.players.reduce((sum, p) => sum + p.wins, 0)).toBeGreaterThanOrEqual(1);

    let room = afterFirst;
    let games = 1;
    while (room.series !== null && room.series.winnerIds.length === 0) {
      const next = waitForState(host, (s) => s.phase === "drafting" && s.roundNumber === 1);
      expect(await host.emitWithAck("game:rematch")).toEqual({ ok: true, data: null });
      room = await playToEnd(clients, host, await next, games);
      games += 1;
    }
    expect(games).toBeGreaterThanOrEqual(2);
    expect(games).toBeLessThanOrEqual(3);
    const series = room.series;
    if (series === null) throw new Error("no series");
    const mostWins = Math.max(...series.players.map((p) => p.wins));
    for (const id of series.winnerIds) {
      expect(series.players.find((p) => p.id === id)?.wins).toBe(mostWins);
    }

    // Rematch after the series is over: a fresh series.
    const fresh = waitForRoomUpdate(host, (r) => r.game?.phase === "drafting");
    expect(await host.emitWithAck("game:rematch")).toEqual({ ok: true, data: null });
    expect((await fresh).series).toEqual({ bestOf: 3, gamesPlayed: 0, players: [], winnerIds: [] });
  });

  it("has no series for single games", async () => {
    const game = await harness.startGame(["Asha", "Ben"], 3);
    const ended = waitForRoomUpdate(game.host, (room) => room.game?.phase === "finished");
    await buyUntilDraftEnds(game.clients, game.host, game.state);
    const room = await ended;
    expect(room.bestOf).toBe(1);
    expect(room.series).toBeNull();
  });
});
