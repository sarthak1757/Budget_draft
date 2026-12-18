import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SPY_SETTINGS } from "@budget-draft/shared";
import { addBot, addPlayer, createRoom, makePublic, passHostIfNeeded } from "../room";
import { emptyVoteKicks } from "../../matchmaking/voteKick";
import { reviveRoom, RoomSaver, serializeRoom, type RoomSnapshotStore } from "../roomPersistence";

function memoryStore() {
  const saved = new Map<string, string>();
  const store: RoomSnapshotStore & { saves: number } = {
    saves: 0,
    async save(code, data) {
      store.saves += 1;
      saved.set(code, data);
    },
    async remove(code) {
      saved.delete(code);
    },
    async loadSince() {
      return [...saved].map(([code, data]) => ({ code, data }));
    },
  };
  return { store, saved };
}

describe("room snapshots", () => {
  it("round-trip a room, Set included, with everyone offline and a host grace period", () => {
    const room = createRoom("ABCDEF", "football", 0);
    addPlayer(room, { id: "a", name: "Asha" }, 0);
    addPlayer(room, { id: "b", name: "Ben" }, 0);
    room.kickedIds.add("x");
    room.pin = { salt: "s", hash: "h" };

    const revived = reviveRoom(serializeRoom(room), 1000, 30_000);
    expect(revived.kickedIds).toEqual(new Set(["x"]));
    expect(revived.pin).toEqual({ salt: "s", hash: "h" });
    expect(revived.players.every((player) => !player.isConnected)).toBe(true);
    expect(revived.emptySince).toBe(1000);

    // Ben comes back first: Asha stays host during the grace period, not after it.
    const ben = revived.players[1];
    if (ben) ben.isConnected = true;
    passHostIfNeeded(revived, 2000);
    expect(revived.hostId).toBe("a");
    passHostIfNeeded(revived, 40_000);
    expect(revived.hostId).toBe("b");
  });

  it("brings back a Quick Play room with its bots connected and no countdown, filling in missing fields", () => {
    const room = createRoom("PUB123", "football", 0);
    makePublic(room, "budget:classic");
    addPlayer(room, { id: "h", name: "Hana" }, 0);
    const botId = addBot(room, "Ada (bot)", 0);
    if (room.publicRoom) room.publicRoom.startsAt = 5000;

    const revived = reviveRoom(serializeRoom(room), 1000);
    expect(revived.publicRoom).toEqual({
      mode: "budget:classic",
      startsAt: null,
      botFill: false,
      botIds: [botId],
      kickVotes: emptyVoteKicks(),
    });
    expect(revived.players.map((player) => player.isConnected)).toEqual([false, true]);
    expect(revived.emptySince).toBe(1000); // the bot alone doesn't keep the room alive

    // A snapshot written before bots existed has only the mode and countdown.
    const older = JSON.parse(serializeRoom(room)) as { publicRoom: Record<string, unknown> };
    older.publicRoom = { mode: "spy:speed", startsAt: 123 };
    expect(reviveRoom(JSON.stringify(older), 1000).publicRoom).toEqual({
      mode: "spy:speed",
      startsAt: null,
      botFill: false,
      botIds: [],
      kickVotes: emptyVoteKicks(),
    });
  });

  it("treats a snapshot saved before GameVerse (no gameType) as a Budget Draft room", () => {
    const room = createRoom("OLD123", "football", 1000);
    addPlayer(room, { id: "p1", name: "Ana" }, 1000);
    const { gameType: _dropped, ...legacy } = JSON.parse(serializeRoom(room)) as Record<string, unknown>;
    const revived = reviveRoom(JSON.stringify(legacy), 5000);
    expect(revived.gameType).toBe("budget-draft");
    expect(revived.players[0]?.name).toBe("Ana");
  });

  it("gives a Budget Draft room saved before the match pool the standard pool size", () => {
    const room = createRoom("POOL12", "football", 1000);
    const saved = JSON.parse(serializeRoom(room)) as { settings: Record<string, unknown> };
    delete saved.settings.poolSize;
    expect(reviveRoom(JSON.stringify(saved), 5000).settings.poolSize).toBe(20);
  });

  it("drops the category from Spy settings saved before Spy stopped using one", () => {
    const room = createRoom("SPY123", "spy", 1000, null, null, "spy");
    const saved = JSON.parse(serializeRoom(room)) as { spy: { settings: Record<string, unknown> } };
    saved.spy.settings.categorySlug = "animals";
    const revived = reviveRoom(JSON.stringify(saved), 5000);
    expect(revived.spy?.settings).not.toHaveProperty("categorySlug");
    expect(serializeRoom(revived)).not.toContain("animals");
  });

  it("never saves a Spy room's custom words, and fills in settings saved before newer rules", () => {
    const room = createRoom("SPY456", "spy", 1000, null, null, "spy");
    if (!room.spy) throw new Error("no spy");
    room.spy.customWords = [{ word: "Zanzibar", clues: [] }];
    room.spy.usedWords = ["Mango"];
    const data = serializeRoom(room);
    expect(data).not.toContain("Zanzibar");
    expect(room.spy.customWords).toHaveLength(1); // the live room keeps them
    const saved = JSON.parse(data) as { spy: { settings: Record<string, unknown> } };
    delete saved.spy.settings.excludedPacks;
    delete saved.spy.settings.noRepeats;
    const revived = reviveRoom(JSON.stringify(saved), 5000);
    expect(revived.spy?.customWords).toBeNull();
    expect(revived.spy?.usedWords).toEqual(["Mango"]);
    expect(revived.spy?.settings).toEqual(DEFAULT_SPY_SETTINGS);
  });

  it("saves at most once per throttle window, always the latest state", async () => {
    vi.useFakeTimers();
    try {
      const { store, saved } = memoryStore();
      const saver = new RoomSaver(store, { throttleMs: 1000 });
      const room = createRoom("ABCDEF", "football", 0);
      saver.schedule(room);
      addPlayer(room, { id: "a", name: "Asha" }, 0);
      saver.schedule(room);
      expect(store.saves).toBe(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(store.saves).toBe(1);
      expect(JSON.parse(saved.get("ABCDEF") ?? "{}").players).toHaveLength(1);

      saver.remove("ABCDEF");
      await saver.flush();
      expect(saved.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes pending rooms on stop, then ignores changes", async () => {
    const { store, saved } = memoryStore();
    const saver = new RoomSaver(store, { throttleMs: 60_000 });
    const room = createRoom("ABCDEF", "football", 0);
    saver.schedule(room);
    await saver.stop();
    expect(saved.has("ABCDEF")).toBe(true);
    saver.schedule(createRoom("ZZZZZZ", "football", 0));
    await saver.flush();
    expect(saved.has("ZZZZZZ")).toBe(false);
  });
});
