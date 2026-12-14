import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MATCH_SIZES, type MatchFound, type MatchMode, type QueueModeName, type GameType } from "@budget-draft/shared";
import { nextMatch, quickPlay, SocketTestHarness, waitForRoom, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  await harness.start({ matchmaking: { countdownMs: 300 } });
});

afterAll(async () => {
  await harness.stop();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Every match:found a client hears (to catch anyone matched twice).
function recordMatches(client: Client): MatchFound[] {
  const found: MatchFound[] = [];
  client.on("match:found", (match) => found.push(match));
  return found;
}

describe("Quick Play end to end", () => {
  it("never matches a player who left the queue, or whose connection dropped", async () => {
    const [stays, leaves, drops, c, d, e] = await Promise.all(Array.from({ length: 6 }, () => harness.newClient()));
    if (!stays || !leaves || !drops || !c || !d || !e) throw new Error("no clients");
    const leftMatches = recordMatches(leaves);
    await quickPlay(stays, "spy", "speed", "Stays");
    await quickPlay(leaves, "spy", "speed", "Leaves");
    await quickPlay(drops, "spy", "speed", "Drops");
    await leaves.emitWithAck("queue:leave");
    drops.disconnect();
    await sleep(50);
    expect(harness.server.matchmaker.counts()["spy:speed"]).toBe(1);

    const match = nextMatch(stays);
    for (const [index, client] of [c, d, e].entries()) await quickPlay(client, "spy", "speed", `New ${index}`);
    const { code } = await match;
    const names = harness.server.rooms.get(code)?.players.map((player) => player.name);
    expect(names).toEqual(["Stays", "New 0", "New 1", "New 2"]);
    expect(leftMatches).toEqual([]);
  });

  it("keeps every mode apart when everyone queues at once", async () => {
    const plan: { game: GameType; mode: QueueModeName; key: MatchMode }[] = [];
    for (let i = 0; i < 6; i++) plan.push({ game: "budget-draft", mode: "classic", key: "budget:classic" });
    for (let i = 0; i < 6; i++) plan.push({ game: "budget-draft", mode: "auction", key: "budget:auction" });
    for (let i = 0; i < 8; i++) plan.push({ game: "spy", mode: "classic", key: "spy:classic" });
    for (let i = 0; i < 4; i++) plan.push({ game: "spy", mode: "speed", key: "spy:speed" });
    const clients = await Promise.all(plan.map(() => harness.newClient()));
    const matches = clients.map((client) => nextMatch(client));
    await Promise.all(
      clients.map((client, index) => quickPlay(client, plan[index]?.game ?? "spy", plan[index]?.mode ?? "classic", `M${index}`)),
    );
    const found = await Promise.all(matches);
    for (const [index, match] of found.entries()) {
      const room = harness.server.rooms.get(match.code);
      expect(room?.publicRoom?.mode).toBe(plan[index]?.key);
      expect(room?.gameType).toBe(plan[index]?.game);
    }
  });

  it("keeps private data out of public rooms and their list", async () => {
    const clients = await Promise.all(Array.from({ length: 4 }, () => harness.newClient()));
    const matches = clients.map((client) => nextMatch(client));
    for (const [index, client] of clients.entries()) await quickPlay(client, "spy", "classic", `Secret${index}`);
    const [first] = await Promise.all(matches);
    const viewer = clients[0] as Client;
    const room = await waitForRoom(viewer, (snapshot) => snapshot.spy?.game !== null && snapshot.spy?.game !== undefined);
    const serverRoom = harness.server.rooms.get(first?.code ?? "");

    // The room snapshot: no secret word, no server-only matchmaking state.
    const json = JSON.stringify(room);
    expect(json).not.toContain(serverRoom?.spy?.game?.secretWord ?? "unreachable");
    for (const key of [
      "botFill",
      "botIds",
      "kickedIds",
      "starterCooldownUntil",
      "targetCooldownUntil",
      "usedWords",
      "customWords",
      "pin",
    ]) {
      expect(json).not.toContain(`"${key}"`);
    }
    expect(Object.keys(room.publicRoom ?? {}).sort()).toEqual(["kickVotes", "mode", "startsAt"]);

    // The public list: only the agreed fields, nothing about the players.
    const list = await viewer.emitWithAck("rooms:list");
    if (!list.ok) throw new Error(list.error);
    for (const row of list.data) {
      expect(Object.keys(row).sort()).toEqual(["game", "id", "maxPlayers", "mode", "players", "status"]);
    }
    const listJson = JSON.stringify(list.data);
    for (const player of room.players) {
      expect(listJson).not.toContain(player.name);
      expect(listJson).not.toContain(player.id);
    }
  });
});

describe("load", () => {
  it("50 sockets join at once and every player ends up in exactly one room", async () => {
    await sleep(400); // earlier rooms finish counting down, so nobody is seated there
    const clients = await Promise.all(Array.from({ length: 50 }, () => harness.newClient()));
    const heard = clients.map((client) => recordMatches(client));
    const firstMatches = clients.map((client) => nextMatch(client, 10_000));
    const joins = await Promise.all(
      clients.map((client, index) =>
        client.emitWithAck("queue:join", { game: "budget-draft", mode: "classic", nickname: `Load ${index}` }),
      ),
    );
    expect(joins.every((res) => res.ok)).toBe(true);
    const found = await Promise.all(firstMatches);
    await sleep(100); // a second match:found would show up by now

    // Each socket heard exactly one match.
    expect(heard.map((list) => list.length)).toEqual(Array.from({ length: 50 }, () => 1));
    expect(new Set(found.map((match) => match.playerId)).size).toBe(50);

    // Each player is in exactly one room, and every room is a legal Budget Draft match.
    const seatsByPlayer = new Map<string, string[]>();
    for (const room of harness.server.rooms.all()) {
      for (const player of room.players) {
        seatsByPlayer.set(player.id, [...(seatsByPlayer.get(player.id) ?? []), room.code]);
      }
    }
    for (const match of found) {
      expect(seatsByPlayer.get(match.playerId)).toEqual([match.code]);
    }
    const codes = new Set(found.map((match) => match.code));
    const { min, max } = MATCH_SIZES["budget-draft"];
    for (const code of codes) {
      const room = harness.server.rooms.get(code);
      expect(room?.publicRoom?.mode).toBe("budget:classic");
      expect(room?.players.length).toBeGreaterThanOrEqual(min);
      expect(room?.players.length).toBeLessThanOrEqual(max);
    }
    expect(codes.size).toBe(13); // 12 full rooms of 4, and the last 2 together
    expect(harness.server.matchmaker.counts()["budget:classic"]).toBe(0);
  });
});
