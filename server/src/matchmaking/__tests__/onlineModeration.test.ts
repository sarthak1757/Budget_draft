import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MatchFound, RoomSnapshot } from "@budget-draft/shared";
import { join, nextMatch, quickPlay, SocketTestHarness, waitForRoom, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  await harness.start({ matchmaking: { countdownMs: 1500 } });
});

afterAll(async () => {
  await harness.stop();
});

const FRIENDLY_NAME = "Let's keep it friendly. Please pick a different nickname.";

interface Seat {
  client: Client;
  match: MatchFound;
}

// `count` players matched into one public room of this mode.
async function matchRoom(game: "budget-draft" | "spy", mode: "classic" | "auction" | "speed", count: number): Promise<Seat[]> {
  const clients = await Promise.all(Array.from({ length: count }, () => harness.newClient()));
  const matches = clients.map((client) => nextMatch(client));
  for (const [index, client] of clients.entries()) {
    await quickPlay(client, game, mode, `P${index + 1}`);
  }
  const found = await Promise.all(matches);
  expect(new Set(found.map((match) => match.code)).size).toBe(1);
  return clients.map((client, index) => ({ client, match: found[index] as MatchFound }));
}

function kicked(client: Client): Promise<string> {
  return new Promise((resolve) => client.once("room:kicked", ({ code }) => resolve(code)));
}

describe("profanity filter (public rooms)", () => {
  it("refuses a rude Quick Play nickname, and one used to join a public room", async () => {
    const client = await harness.newClient();
    expect(await client.emitWithAck("queue:join", { game: "spy", mode: "classic", nickname: "sh1tlord" })).toEqual({
      ok: false,
      error: FRIENDLY_NAME,
    });
    const [seat] = await matchRoom("budget-draft", "auction", 2);
    const res = await client.emitWithAck("room:join", { code: seat?.match.code ?? "", playerName: "fuuuck" });
    expect(res).toEqual({ ok: false, error: FRIENDLY_NAME });
  });

  it("filters chat and Spy clues in public rooms, and leaves code rooms alone", async () => {
    const seats = await matchRoom("spy", "classic", 4);
    const chat = await seats[0]?.client.emitWithAck("chat:send", { text: "you bitch" });
    expect(chat).toEqual({ ok: false, error: "Let's keep it friendly. That message wasn't sent." });
    expect((await seats[0]?.client.emitWithAck("chat:send", { text: "good luck all" }))?.ok).toBe(true);

    await waitForRoom(seats[0]?.client as Client, (room) => room.spy?.game !== null && room.spy?.game !== undefined, 5000);
    for (const seat of seats) {
      const clue = await seat.client.emitWithAck("spy:clue", { text: "shit" });
      expect(clue).toEqual({ ok: false, error: "Let's keep it friendly. Try a different clue." });
    }

    // A private code room keeps the old rules (friends among themselves).
    const friend = await harness.newClient();
    await join(friend, await harness.createRoom(), "Friend");
    expect((await friend.emitWithAck("chat:send", { text: "damn" })).ok).toBe(true);
  });
});

describe("vote-kick (public rooms)", () => {
  it("removes a player in the lobby on a majority, and they can't come back", async () => {
    const seats = await matchRoom("budget-draft", "classic", 4);
    const [a, b, c, target] = seats as [Seat, Seat, Seat, Seat];

    // The host's own kick button doesn't work in public rooms.
    const host = seats.find((seat) => harness.server.rooms.get(seat.match.code)?.hostId === seat.match.playerId) ?? a;
    const other = host === a ? b : a;
    expect((await host.client.emitWithAck("room:kick", { playerId: other.match.playerId })).ok).toBe(false);

    const first = await a.client.emitWithAck("room:voteKick", { playerId: target.match.playerId });
    expect(first.ok).toBe(true);
    const open = await waitForRoom(b.client, (room) => (room.publicRoom?.kickVotes.length ?? 0) === 1);
    expect(open.publicRoom?.kickVotes[0]).toMatchObject({ targetId: target.match.playerId, voterIds: [a.match.playerId], needed: 2 });

    const gone = kicked(target.client);
    expect((await b.client.emitWithAck("room:voteKick", { playerId: target.match.playerId })).ok).toBe(true);
    expect(await gone).toBe(target.match.code);
    const room = harness.server.rooms.get(a.match.code);
    expect(room?.players.map((player) => player.id)).not.toContain(target.match.playerId);
    expect((await c.client.emitWithAck("room:voteKick", { playerId: target.match.playerId })).ok).toBe(false);

    const back = await target.client.emitWithAck("room:join", {
      code: target.match.code,
      playerName: "P4",
      playerId: target.match.playerId,
    });
    expect(back.ok).toBe(false);
  });

  it("hands a kicked player's seat to a bot mid-game", async () => {
    const seats = await matchRoom("budget-draft", "auction", 4);
    const [a, b, , target] = seats as [Seat, Seat, Seat, Seat];
    await waitForRoom(a.client, (room) => room.game !== null);

    const gone = kicked(target.client);
    await a.client.emitWithAck("room:voteKick", { playerId: target.match.playerId });
    const update = waitForRoom(a.client, (room: RoomSnapshot) =>
      room.players.some((player) => player.id === target.match.playerId && player.isBot === true),
    );
    expect((await b.client.emitWithAck("room:voteKick", { playerId: target.match.playerId })).ok).toBe(true);
    await gone;
    const room = await update;
    expect(room.game?.players.find((player) => player.id === target.match.playerId)?.isBot).toBe(true);
    expect(room.game?.phase).not.toBe("finished");
  });
});
