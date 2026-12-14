import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCurrentPlayerId, type PublicGameState, type RoomSnapshot } from "@budget-draft/shared";
import { nextMatch, quickPlay, SocketTestHarness, waitForRoom, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  await harness.start({ matchmaking: { countdownMs: 200, botOfferAfterMs: 300, sweepMs: 50 } });
});

afterAll(async () => {
  await harness.stop();
});

function botOffer(client: Client, timeoutMs = 3000): Promise<{ mode: string; at: number }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("No bot offer")), timeoutMs);
    client.once("queue:botOffer", (offer) => {
      clearTimeout(timer);
      resolve({ mode: offer.mode, at: Date.now() });
    });
  });
}

// Buys on every one of this player's turns until the game ends.
function playBudgetUntilEnd(client: Client, playerId: string, timeoutMs = 25_000): Promise<PublicGameState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The game didn't end")), timeoutMs);
    const onState = (state: PublicGameState) => {
      if (state.phase === "finished") {
        clearTimeout(timer);
        resolve(state);
        return;
      }
      if (getCurrentPlayerId(state) === playerId) {
        client.emit("turn:action", { action: "buy", roundNumber: state.roundNumber }, () => undefined);
      }
    };
    client.on("game:state", onState);
    client.on("item:reveal", ({ state }) => onState(state));
    client.on("game:end", ({ state }) => onState(state));
  });
}

describe("Quick Play bots", () => {
  it("offers bots after the wait, and fills a Budget Draft room with medium bots that play the whole game", async () => {
    const client = await harness.newClient();
    const joinedAt = Date.now();
    const offered = botOffer(client);
    await quickPlay(client, "budget-draft", "classic", "Lone");
    const offer = await offered;
    expect(offer.mode).toBe("budget:classic");
    expect(offer.at - joinedAt).toBeGreaterThanOrEqual(250);

    const matched = nextMatch(client);
    const dealt = waitForRoom(client, (room) => room.game !== null);
    expect(await client.emitWithAck("queue:acceptBots")).toEqual({ ok: true, data: null });
    const match = await matched;
    const room: RoomSnapshot = await dealt;
    expect(room.players).toHaveLength(4);
    expect(room.players.filter((player) => player.isBot === true)).toHaveLength(3);
    expect(room.players.find((player) => player.id === match.playerId)?.isBot).toBeUndefined();
    expect(room.game?.players.filter((player) => player.isBot)).toHaveLength(3);
    expect(room.settings.botDifficulty).toBe("medium");

    const finished = await playBudgetUntilEnd(client, match.playerId);
    expect(finished.phase).toBe("finished");
  });

  it("refuses bots before the offer", async () => {
    const client = await harness.newClient();
    await quickPlay(client, "budget-draft", "auction", "Eager");
    const res = await client.emitWithAck("queue:acceptBots");
    expect(res.ok).toBe(false);
    await client.emitWithAck("queue:leave");
  });

  it("lets a real player take a seat during the countdown, and bots only fill what's left in Spy", async () => {
    const first = await harness.newClient();
    const offered = botOffer(first);
    await quickPlay(first, "spy", "classic", "First");
    await offered;
    const firstMatch = nextMatch(first);
    await first.emitWithAck("queue:acceptBots");
    const { code } = await firstMatch;

    // Someone new queues during the countdown: they get the free seat, not a new queue.
    const second = await harness.newClient();
    const secondMatch = nextMatch(second);
    await quickPlay(second, "spy", "classic", "Second");
    expect((await secondMatch).code).toBe(code);

    const room = await waitForRoom(first, (snapshot) => snapshot.spy?.game !== null && snapshot.spy?.game !== undefined);
    expect(room.players).toHaveLength(6);
    expect(room.players.filter((player) => player.isBot === true)).toHaveLength(4);

    // Two people who never act: their clues and votes time out, the bots play theirs.
    const done = await waitForRoom(first, (snapshot) => snapshot.spy?.game?.phase === "finished", 30_000);
    expect(done.spy?.game?.winner).not.toBeNull();
  });
});
