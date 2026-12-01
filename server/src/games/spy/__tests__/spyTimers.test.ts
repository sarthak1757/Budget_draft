import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { SocketTestHarness } from "../../../test/socketTestUtils";
import { game, spiesOf, startSpyGame, voteAll, waitFor, type Seat } from "./spyTestUtils";

const harness = new SocketTestHarness();

// 1-second clues, so a missed turn is quick to test; votes get longer.
beforeAll(() => harness.start({ timers: { turnSeconds: 1, bidSeconds: 1, voteSeconds: 10 } }));
afterEach(() => harness.disconnectAll());
afterAll(() => harness.stop());

describe("online Spy timers and rematch", () => {
  it("skips a clue when the timer runs out, and a rematch keeps the scoreboard", async () => {
    const { seats, host } = await startSpyGame(harness, ["Asha", "Ben", "Chen"]);
    const first = game(host).currentPlayerId;
    await waitFor(() => game(host).clues.length > 0, 3000);
    expect(game(host).clues[0]).toMatchObject({ playerId: first, text: null });

    // Every clue times out, then the vote: the spy and one citizen vote out the other citizen → 1 v 1, spies win.
    await waitFor(() => game(host).phase === "voting", 5000);
    const spy = spiesOf(seats)[0] as Seat;
    const victim = seats.find((s) => s !== spy) as Seat;
    await voteAll(seats, (voter) => (voter === victim ? spy.id : victim.id));
    await waitFor(() => game(host).phase === "finished");
    const pointsBefore = host.room.spy?.scoreboard.find((entry) => entry.playerId === spy.id)?.points ?? 0;
    expect(pointsBefore).toBeGreaterThan(0);

    expect(await seats[1]?.client.emitWithAck("game:rematch")).toEqual({ ok: false, error: "Only the host can start a rematch" });
    expect(await host.client.emitWithAck("game:rematch")).toEqual({ ok: true, data: null });
    await waitFor(() => game(host).phase === "clues" && game(host).round === 1 && game(host).voteResults.length === 0);
    expect(host.room.spy?.scoreboard.find((entry) => entry.playerId === spy.id)?.points).toBe(pointsBefore);
    expect(host.room.spy?.scoreboard[0]?.games).toBe(1);
  });
});
