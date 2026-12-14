import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { QueueStatus } from "@budget-draft/shared";
import { join, SocketTestHarness, type Client } from "../../test/socketTestUtils";

const harness = new SocketTestHarness();

beforeAll(async () => {
  await harness.start();
});

afterAll(async () => {
  await harness.stop();
});

// The next status with this count (a socket also hears its own join's count).
function statusWith(client: Client, inQueue: number): Promise<QueueStatus> {
  return new Promise((resolve) => {
    const onStatus = (status: QueueStatus) => {
      if (status.inQueue === inQueue) {
        client.off("queue:status", onStatus);
        resolve(status);
      }
    };
    client.on("queue:status", onStatus);
  });
}

describe("Quick Play queue", () => {
  it("joins, counts, leaves and forgets a socket that disconnects", async () => {
    const a = await harness.newClient();
    const b = await harness.newClient();
    const first = await a.emitWithAck("queue:join", { game: "spy", mode: "speed", nickname: "Ann" });
    expect(first).toEqual({ ok: true, data: { mode: "spy:speed", inQueue: 1 } });

    const aHears = statusWith(a, 2);
    const second = await b.emitWithAck("queue:join", { game: "spy", mode: "speed", nickname: "Bo" });
    expect(second.ok && second.data.inQueue).toBe(2);
    expect((await aHears).inQueue).toBe(2);

    const afterLeave = statusWith(b, 1);
    expect(await a.emitWithAck("queue:leave")).toEqual({ ok: true, data: null });
    expect((await afterLeave).inQueue).toBe(1);

    b.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(harness.server.matchmaker.counts()["spy:speed"]).toBe(0);
  });

  it("refuses a mode the game doesn't have, and a bad nickname", async () => {
    const client = await harness.newClient();
    const wrongMode = await client.emitWithAck("queue:join", { game: "spy", mode: "auction", nickname: "Ann" });
    expect(wrongMode.ok).toBe(false);
    const noName = await client.emitWithAck("queue:join", { game: "budget-draft", mode: "classic", nickname: "   " });
    expect(noName.ok).toBe(false);
  });

  it("rate-limits joining and leaving", async () => {
    const client = await harness.newClient();
    const results: boolean[] = [];
    for (let i = 0; i < 8; i++) {
      const res =
        i % 2 === 0
          ? await client.emitWithAck("queue:join", { game: "spy", mode: "classic", nickname: "Spinner" })
          : await client.emitWithAck("queue:leave");
      results.push(res.ok);
    }
    expect(results.slice(0, 6).every(Boolean)).toBe(true);
    expect(results.slice(6)).toEqual([false, false]);
    await client.emitWithAck("queue:leave");
  });

  it("leaves the queue when the socket joins a room", async () => {
    const client = await harness.newClient();
    await client.emitWithAck("queue:join", { game: "budget-draft", mode: "auction", nickname: "Cy" });
    expect(harness.server.matchmaker.isQueued(client.id ?? "")).toBe(true);
    await join(client, await harness.createRoom(), "Cy");
    expect(harness.server.matchmaker.isQueued(client.id ?? "")).toBe(false);
  });
});
