import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCurrentPlayerId } from "@budget-draft/shared";
import { LiveRoomModel } from "../../models/LiveRoom";
import { join, SocketTestHarness, waitForState } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  await harness.start({ snapshots: true });
});

afterAll(async () => {
  await harness.stop();
});

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("rooms survive a server restart", () => {
  it("brings a game back mid-draft, with the same seats, teams and turn", async () => {
    const { code, clients, ids, host, state } = await harness.startGame(["Asha", "Ben"], 3);
    // One purchase, so there's a team to keep.
    const buyer = clients.get(getCurrentPlayerId(state) ?? "");
    const next = waitForState(host, (s) => s.roundNumber === 2);
    await buyer?.emitWithAck("turn:action", { action: "buy", roundNumber: 1 });
    const before = await next;
    await sleep(100); // past the save throttle
    expect(await LiveRoomModel.countDocuments({ env: "test", code })).toBe(1);

    await harness.restart();

    // Asha's phone reconnects with its stored player id.
    const asha = await harness.newClient();
    const back = await join(asha, code, "Asha", ids[0]);
    expect(back.playerId).toBe(ids[0]);
    const game = back.room.game;
    expect(game?.roundNumber).toBe(before.roundNumber);
    expect(game?.players.map((p) => p.team)).toEqual(before.players.map((p) => p.team));
    expect(getCurrentPlayerId(game ?? before)).toBe(getCurrentPlayerId(before));
    // Ben hasn't reconnected yet, and the clock restarted with time to spare.
    expect(game?.players.find((p) => p.id === ids[1])?.isConnected).toBe(false);
    expect((game?.turnDeadline ?? 0) - Date.now()).toBeGreaterThan(20_000);

    // And the game carries on.
    const ben = await harness.newClient();
    await join(ben, code, "Ben", ids[1]);
    const byId = new Map([
      [ids[0] ?? "", asha],
      [ids[1] ?? "", ben],
    ]);
    const current = byId.get(getCurrentPlayerId(before) ?? "");
    const after = waitForState(asha, (s) => s.roundNumber === before.roundNumber + 1 || s.phase !== "drafting");
    const res = await current?.emitWithAck("turn:action", { action: "pass", roundNumber: before.roundNumber });
    expect(res?.ok).toBe(true);
    await after;
  });

  it("keeps the lobby, PIN, chat and host", async () => {
    const code = await harness.createRoom();
    const hostClient = await harness.newClient();
    const host = await join(hostClient, code, "Host");
    await hostClient.emitWithAck("room:pin", { pin: "2468" });
    await hostClient.emitWithAck("chat:send", { text: "back soon" });
    const guestClient = await harness.newClient();
    const guestJoin = await guestClient.emitWithAck("room:join", { code, playerName: "Guest", pin: "2468" });
    expect(guestJoin.ok).toBe(true);
    const guestId = guestJoin.ok ? guestJoin.data.playerId : "";
    await sleep(100);

    await harness.restart();

    // The guest gets back first, and the host stays host meanwhile.
    const guest = await harness.newClient();
    const room = (await join(guest, code, "Guest", guestId)).room;
    expect(room.hostId).toBe(host.playerId);
    expect(room.hasPin).toBe(true);
    expect(room.chat.map((message) => message.text)).toEqual(["back soon"]);
    // A newcomer still needs the PIN.
    const stranger = await harness.newClient();
    const refused = await stranger.emitWithAck("room:join", { code, playerName: "Stranger" });
    expect(refused).toEqual({ ok: false, error: "This room needs a PIN" });
  });

  it("forgets snapshots older than 30 minutes", async () => {
    const code = await harness.createRoom();
    await sleep(100);
    await LiveRoomModel.updateOne({ env: "test", code }, { $set: { updatedAt: new Date(Date.now() - 31 * 60 * 1000) } });
    await harness.restart();
    const client = await harness.newClient();
    const res = await client.emitWithAck("room:join", { code, playerName: "Late" });
    expect(res).toEqual({ ok: false, error: "No room with that code. It may have expired." });
  });
});
