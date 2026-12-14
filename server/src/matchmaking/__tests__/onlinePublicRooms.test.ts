import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublicRoomInfo } from "@budget-draft/shared";
import { join, nextMatch, quickPlay, SocketTestHarness, waitForRoom, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  await harness.start({ matchmaking: { countdownMs: 800 } });
});

afterAll(async () => {
  await harness.stop();
});

async function list(client: Client): Promise<PublicRoomInfo[]> {
  const res = await client.emitWithAck("rooms:list");
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

function nextList(client: Client, check: (rooms: PublicRoomInfo[]) => boolean, timeoutMs = 3000): Promise<PublicRoomInfo[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("No list update")), timeoutMs);
    const onList = (rooms: PublicRoomInfo[]) => {
      if (check(rooms)) {
        clearTimeout(timer);
        client.off("rooms:public", onList);
        resolve(rooms);
      }
    };
    client.on("rooms:public", onList);
  });
}

describe("public room browser", () => {
  it("lists Quick Play rooms live, and only them", async () => {
    // A code room and a PIN room, with people in them: never listed.
    const privateHost = await harness.newClient();
    await join(privateHost, await harness.createRoom(), "Private");
    const pinHost = await harness.newClient();
    await join(pinHost, await harness.createRoom(), "Pinned");
    expect((await pinHost.emitWithAck("room:pin", { pin: "4321" })).ok).toBe(true);

    const browser = await harness.newClient();
    const watched = await browser.emitWithAck("rooms:watch");
    expect(watched).toEqual({ ok: true, data: [] });

    const [a, b] = [await harness.newClient(), await harness.newClient()];
    const update = nextList(browser, (rooms) => rooms.length === 1);
    const aMatch = nextMatch(a);
    await quickPlay(a, "budget-draft", "auction", "Ann");
    await quickPlay(b, "budget-draft", "auction", "Bo");
    const { code } = await aMatch;

    const [row] = await update;
    expect(row).toEqual({ id: code, game: "budget-draft", mode: "budget:auction", players: 2, maxPlayers: 4, status: "starting" });
    expect(await list(browser)).toEqual([row]);
    // Nothing private: no names, no player ids, no codes of private rooms.
    const json = JSON.stringify(await list(browser));
    for (const secret of ["Ann", "Bo", "Private", "Pinned", privateHost.id ?? "x", (await aMatch).playerId]) {
      expect(json).not.toContain(secret);
    }

    // Joining by id (no code typed): a seat while it's still starting.
    const joiner = await harness.newClient();
    const seated = await join(joiner, row?.id ?? "", "Bo");
    expect(seated.room.players.map((player) => player.name)).toEqual(["Ann", "Bo", "Bo 2"]);
    expect((await nextList(browser, (rooms) => rooms[0]?.players === 3))[0]?.status).toBe("starting");

    // After the deal it shows as playing, and a newcomer watches.
    await waitForRoom(a, (room) => room.game !== null);
    expect((await nextList(browser, (rooms) => rooms[0]?.status === "playing"))[0]?.id).toBe(code);
    const watcher = await harness.newClient();
    const watching = await join(watcher, code, "Late");
    expect(watching.room.spectators.map((spectator) => spectator.name)).toEqual(["Late"]);

    await browser.emitWithAck("rooms:unwatch");
  });
});
