import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getCurrentPlayerId, type PublicGameState } from "@budget-draft/shared";
import { buyUntilDraftEnds, join, SocketTestHarness, waitForState, type Client } from "../../test/socketTestUtils";

// The match pool online: each game draws its own pool from the category,
// players only learn its size while they play, and the results show it all.

const harness = new SocketTestHarness();

beforeAll(() => harness.start());
afterEach(() => harness.disconnectAll());
afterAll(() => harness.stop());

// Every game:state, item:reveal and game:end payload a client gets, as sent.
function recordPayloads(client: Client): string[] {
  const seen: string[] = [];
  for (const event of ["game:state", "item:reveal", "game:end"] as const) {
    client.on(event, (payload: unknown) => seen.push(JSON.stringify(payload)));
  }
  return seen;
}

async function playToTheEnd(game: { clients: Map<string, Client>; host: Client; state: PublicGameState }) {
  const end = waitForState(game.host, (state) => state.phase === "finished");
  await buyUntilDraftEnds(game.clients, game.host, game.state);
  return end;
}

describe("the match pool online", () => {
  it("draws the host's pool size, and only says how big it is until the end", async () => {
    const game = await harness.startGame(["Asha", "Ben"], 3, { poolSize: 10 });
    const payloads = recordPayloads(game.clients.get(game.ids[1] ?? "") as Client);
    expect(game.state.poolSize).toBe(10);
    expect(game.state.categorySize).toBe(59); // football
    expect(game.state.itemsRemaining).toBe(9);
    expect(game.state.finalPool).toBeNull();

    const finished = await playToTheEnd(game);
    // Nothing sent during the draft carried the pool or the items it didn't draw.
    const duringDraft = payloads.filter((payload) => !payload.includes('"phase":"finished"'));
    expect(duringDraft.length).toBeGreaterThan(0);
    for (const payload of duringDraft) {
      expect(payload).not.toContain("matchPool");
      expect(payload).not.toContain("notDrawn");
      expect(payload).toContain('"finalPool":null');
    }

    // At the end: the whole pool, with who got what.
    const pool = finished.finalPool ?? [];
    expect(pool).toHaveLength(10);
    for (const player of finished.players) {
      for (const item of player.team) {
        if (item !== null && item.isBench !== true) {
          expect(pool.find((entry) => entry.item.id === item.id)).toMatchObject({ outcome: "bought", playerId: player.id });
        }
      }
    }
  });

  it("raises a pool that's too small for everyone's slots", async () => {
    const game = await harness.startGame(["Asha", "Ben", "Cara", "Dev"], 3, { poolSize: 10 });
    expect(game.state.poolSize).toBe(12);
  });

  it("refuses a pool size that isn't 10, 20 or 30 in the lobby", async () => {
    const code = await harness.createRoom();
    const host = await harness.newClient();
    const { room } = await join(host, code, "Asha");
    expect(room.settings.poolSize).toBe(20);
    expect((await host.emitWithAck("room:settings", { ...room.settings, poolSize: 15 })).ok).toBe(false);
    expect((await host.emitWithAck("room:settings", { ...room.settings, poolSize: 30 })).ok).toBe(true);
  });

  it("draws a new pool for a rematch", async () => {
    const game = await harness.startGame(["Asha", "Ben"], 3, { poolSize: 10 });
    const first = await playToTheEnd(game);

    const rematch = waitForState(game.host, (state) => state.phase === "drafting" && state.roundNumber === 1);
    expect(await game.host.emitWithAck("game:rematch")).toEqual({ ok: true, data: null });
    const second = await playToTheEnd({ ...game, state: await rematch });

    const ids = (state: PublicGameState) => (state.finalPool ?? []).map((entry) => entry.item.id);
    expect(ids(second)).toHaveLength(10);
    expect(ids(second)).not.toEqual(ids(first));
  });

  it("gives the item to the last one left when the other player passes", async () => {
    const game = await harness.startGame(["Asha", "Ben"], 3);
    const firstId = getCurrentPlayerId(game.state) ?? "";
    const otherId = game.ids.find((id) => id !== firstId) ?? "";
    const next = waitForState(game.host, (state) => state.roundNumber === 2);
    const passed = await game.clients.get(firstId)?.emitWithAck("turn:action", { action: "pass", roundNumber: 1 });
    expect(passed).toEqual({ ok: true, data: null });

    const state = await next;
    const item = game.state.currentItem;
    expect(state.lastEvents).toContainEqual({ type: "bought", playerId: otherId, item, price: item?.price, lastOneLeft: true });
    expect(state.players.find((player) => player.id === otherId)?.team[0]?.id).toBe(item?.id);
  });
});
