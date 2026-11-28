import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { PIN_REQUIRED_ERROR, WRONG_PIN_ERROR, type RoomInfo, type RoomSnapshot } from "@budget-draft/shared";
import { hashPin, PinGuard, pinMatches } from "../../rooms/pin";
import { join, SocketTestHarness, type Client } from "../../test/socketTestUtils";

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

// A room whose host has set the PIN 4821.
async function privateRoom() {
  const code = await harness.createRoom();
  const host = await harness.newClient();
  const hostJoin = await join(host, code, "Asha");
  const update = waitForRoomUpdate(host, (room) => room.hasPin);
  expect(await host.emitWithAck("room:pin", { pin: "4821" })).toEqual({ ok: true, data: null });
  return { code, host, hostJoin, room: await update };
}

describe("PIN hashing", () => {
  it("matches only the right PIN and never stores it", () => {
    const stored = hashPin("4821");
    expect(JSON.stringify(stored)).not.toContain("4821");
    expect(pinMatches(stored, "4821")).toBe(true);
    expect(pinMatches(stored, "4822")).toBe(false);
  });
});

describe("PinGuard", () => {
  it("locks a network out after 5 wrong PINs, then lets it try again", () => {
    const guard = new PinGuard(5, 60_000);
    for (let i = 0; i < 4; i++) guard.recordFailure("ROOM01", "1.2.3.4", 0);
    expect(guard.lockedMessage("ROOM01", "1.2.3.4", 0)).toBeNull();
    guard.recordFailure("ROOM01", "1.2.3.4", 0);
    expect(guard.lockedMessage("ROOM01", "1.2.3.4", 1000)).toBe("Too many wrong PINs. Try again in 1 minute.");
    // Another network, or another room, isn't affected.
    expect(guard.lockedMessage("ROOM01", "5.6.7.8", 1000)).toBeNull();
    expect(guard.lockedMessage("ROOM02", "1.2.3.4", 1000)).toBeNull();
    expect(guard.lockedMessage("ROOM01", "1.2.3.4", 60_000)).toBeNull();
  });

  it("starts counting again after a right PIN", () => {
    const guard = new PinGuard(2, 60_000);
    guard.recordFailure("ROOM01", "ip", 0);
    guard.recordSuccess("ROOM01", "ip");
    guard.recordFailure("ROOM01", "ip", 0);
    expect(guard.lockedMessage("ROOM01", "ip", 0)).toBeNull();
  });
});

describe("private rooms", () => {
  it("only the host can set a PIN, and it must be 4 digits", async () => {
    const code = await harness.createRoom();
    const host = await harness.newClient();
    const guest = await harness.newClient();
    await join(host, code, "Asha");
    await join(guest, code, "Ben");
    expect(await guest.emitWithAck("room:pin", { pin: "1234" })).toEqual({ ok: false, error: "Only the host can set a PIN" });
    expect(await host.emitWithAck("room:pin", { pin: "12a4" })).toEqual({ ok: false, error: "The PIN is 4 digits" });
    expect(await host.emitWithAck("room:pin", { pin: "12345" })).toEqual({ ok: false, error: "The PIN is 4 digits" });
  });

  it("tells everyone the room is private, but never the PIN", async () => {
    const { code, room } = await privateRoom();
    expect(room.hasPin).toBe(true);
    expect(JSON.stringify(room)).not.toContain("4821");
    const info = (await (await fetch(`${harness.url}/api/rooms/${code}`)).json()) as RoomInfo;
    expect(info.requiresPin).toBe(true);
  });

  it("asks newcomers for the PIN and checks it", async () => {
    const { code } = await privateRoom();
    const guest = await harness.newClient();
    expect(await guest.emitWithAck("room:join", { code, playerName: "Ben" })).toEqual({ ok: false, error: PIN_REQUIRED_ERROR });
    expect(await guest.emitWithAck("room:join", { code, playerName: "Ben", pin: "1111" })).toEqual({ ok: false, error: WRONG_PIN_ERROR });
    const joined = await guest.emitWithAck("room:join", { code, playerName: "Ben", pin: "4821" });
    expect(joined.ok).toBe(true);
  });

  it("lets a player back into their own seat without the PIN", async () => {
    const { code } = await privateRoom();
    const guest = await harness.newClient();
    const first = await guest.emitWithAck("room:join", { code, playerName: "Ben", pin: "4821" });
    if (!first.ok) throw new Error(first.error);
    guest.disconnect();
    const again = await harness.newClient();
    const back = await again.emitWithAck("room:join", { code, playerName: "Ben", playerId: first.data.playerId });
    expect(back.ok).toBe(true);
  });

  it("locks out a network after 5 wrong PINs, even for the right one", async () => {
    const { code } = await privateRoom();
    const guesser = await harness.newClient();
    for (const pin of ["0000", "0001", "0002", "0003", "0004"]) {
      expect(await guesser.emitWithAck("room:join", { code, playerName: "Mallory", pin })).toEqual({ ok: false, error: WRONG_PIN_ERROR });
    }
    expect(await guesser.emitWithAck("room:join", { code, playerName: "Mallory", pin: "4821" })).toEqual({
      ok: false,
      error: "Too many wrong PINs. Try again in 5 minutes.",
    });
  });

  it("opens the room again when the host removes the PIN", async () => {
    const { code, host } = await privateRoom();
    const update = waitForRoomUpdate(host, (room) => !room.hasPin);
    expect(await host.emitWithAck("room:pin", { pin: null })).toEqual({ ok: true, data: null });
    await update;
    const guest = await harness.newClient();
    expect((await guest.emitWithAck("room:join", { code, playerName: "Ben" })).ok).toBe(true);
  });
});
