import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextMatch, quickPlay, SocketTestHarness, waitForRoom, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  await harness.start({ matchmaking: { countdownMs: 300 } });
});

afterAll(async () => {
  await harness.stop();
});

async function clients(count: number): Promise<Client[]> {
  return Promise.all(Array.from({ length: count }, () => harness.newClient()));
}

describe("Quick Play matching", () => {
  it("matches two Budget Draft players into a public room and deals after the countdown", async () => {
    const [a, b] = await clients(2);
    if (!a || !b) throw new Error("no clients");
    const aMatch = nextMatch(a);
    const bMatch = nextMatch(b);
    await quickPlay(a, "budget-draft", "classic", "Ann");
    await quickPlay(b, "budget-draft", "classic", "Bo");
    const [ma, mb] = await Promise.all([aMatch, bMatch]);
    expect(ma.code).toBe(mb.code);
    expect(ma.gameType).toBe("budget-draft");
    expect(ma.playerId).not.toBe(mb.playerId);

    const room = harness.server.rooms.get(ma.code);
    expect(room?.publicRoom?.mode).toBe("budget:classic");
    expect(room?.settings.draftStyle).toBe("classic");
    expect(room?.players.map((player) => player.name)).toEqual(["Ann", "Bo"]);

    // The socket is already in the room: it gets the deal without sending room:join.
    const dealt = await waitForRoom(a, (snapshot) => snapshot.game !== null);
    expect(dealt.publicRoom).toEqual({ mode: "budget:classic", startsAt: null, kickVotes: [] });
    expect(dealt.game?.players.map((player) => player.id).sort()).toEqual([ma.playerId, mb.playerId].sort());
  });

  it("needs four for Spy, and uses each mode's standard settings", async () => {
    const spies = await clients(4);
    const matches = spies.map((client) => nextMatch(client));
    for (const [index, client] of spies.slice(0, 3).entries()) {
      await quickPlay(client, "spy", "speed", `Spy ${index}`);
    }
    expect(harness.server.matchmaker.counts()["spy:speed"]).toBe(3);
    await quickPlay(spies[3] as Client, "spy", "speed", "Spy 3");
    const found = await Promise.all(matches);
    expect(new Set(found.map((match) => match.code)).size).toBe(1);
    const room = harness.server.rooms.get(found[0]?.code ?? "");
    expect(room?.spy?.settings.speedRound).toBe(true);

    const [x, y] = await clients(2);
    if (!x || !y) throw new Error("no clients");
    const xMatch = nextMatch(x);
    await quickPlay(x, "budget-draft", "auction", "Xi");
    await quickPlay(y, "budget-draft", "auction", "Yu");
    expect(harness.server.rooms.get((await xMatch).code)?.settings.draftStyle).toBe("auction");
  });

  it("never mixes modes, and seats a late joiner in the room that is still counting down", async () => {
    // Let the earlier tests' rooms finish counting down, so nobody is seated there.
    await new Promise((resolve) => setTimeout(resolve, 400));
    const [classic, auction, first, second, late] = await clients(5);
    if (!classic || !auction || !first || !second || !late) throw new Error("no clients");
    await quickPlay(classic, "spy", "classic", "Solo");
    await quickPlay(auction, "budget-draft", "auction", "Lonely");
    const counts = harness.server.matchmaker.counts();
    expect(counts["spy:classic"]).toBe(1);
    expect(counts["budget:auction"]).toBe(1);

    const firstMatch = nextMatch(first);
    await quickPlay(first, "budget-draft", "classic", "Sam");
    await quickPlay(second, "budget-draft", "classic", "Sam");
    const code = (await firstMatch).code;
    const lateMatch = nextMatch(late);
    await quickPlay(late, "budget-draft", "classic", "Sam");
    expect((await lateMatch).code).toBe(code);
    // Same nickname three times: everyone still gets their own name.
    expect(harness.server.rooms.get(code)?.players.map((player) => player.name)).toEqual(["Sam", "Sam 2", "Sam 3"]);
    await classic.emitWithAck("queue:leave");
    await auction.emitWithAck("queue:leave");
  });

  it("locks the settings of a public room", async () => {
    const [a, b] = await clients(2);
    if (!a || !b) throw new Error("no clients");
    const aMatch = nextMatch(a);
    await quickPlay(a, "spy", "classic", "Host");
    await quickPlay(b, "spy", "classic", "Guest");
    for (const client of await clients(2)) await quickPlay(client, "spy", "classic", "Extra");
    const match = await aMatch;
    const room = harness.server.rooms.get(match.code);
    const hostClient = room?.hostId === match.playerId ? a : b;
    const res = await hostClient.emitWithAck("room:pin", { pin: "1234" });
    expect(res).toEqual({ ok: false, error: "Quick Play games use the standard settings" });
  });
});
