import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMatchmakingStore } from "./matchmakingStore";

const { emitWithAck, listeners } = vi.hoisted(() => {
  globalThis.localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } as unknown as Storage;
  return { emitWithAck: vi.fn(), listeners: new Map<string, (payload: unknown) => void>() };
});
vi.mock("../lib/socket", () => ({
  socket: {
    connected: true,
    emitWithAck,
    on: (event: string, listener: (payload: unknown) => void) => listeners.set(event, listener),
    off: () => undefined,
  },
}));

const store = () => useMatchmakingStore.getState();
const queued = { ok: true, data: { mode: "budget:classic", inQueue: 1 } };
let answerJoin: (response: typeof queued) => void;

beforeEach(() => {
  useMatchmakingStore.setState({ joining: false, searching: null, matched: null, error: null });
  emitWithAck.mockReset().mockImplementation((event: string) =>
    event === "queue:join"
      ? new Promise((resolve) => {
          answerJoin = resolve;
        })
      : Promise.resolve({ ok: true, data: null }),
  );
});

async function tapUntilSent(): Promise<void> {
  void store().joinQueue("budget-draft", "classic", "Ann");
  await vi.waitFor(() => expect(emitWithAck).toHaveBeenCalled());
}

describe("Quick Play search", () => {
  it("a second tap before the server answers sends nothing", async () => {
    await tapUntilSent();
    await store().joinQueue("budget-draft", "classic", "Ann");
    expect(emitWithAck).toHaveBeenCalledTimes(1);
    answerJoin(queued);
    await vi.waitFor(() => expect(store().searching).toEqual(queued.data));
    expect(store().joining).toBe(false);
  });

  it("cancelling before the answer leaves the queue and stays cancelled", async () => {
    await tapUntilSent();
    await store().cancel();
    expect(emitWithAck).toHaveBeenLastCalledWith("queue:leave");
    answerJoin(queued);
    await new Promise((resolve) => setTimeout(resolve));
    expect(store().searching).toBeNull();
  });

  it("can search again after the server can't be reached", async () => {
    emitWithAck.mockRejectedValueOnce(new Error("disconnected"));
    await store().joinQueue("budget-draft", "classic", "Ann");
    expect(store().joining).toBe(false);
    expect(store().error).toContain("Can't reach the game server");
  });
});
