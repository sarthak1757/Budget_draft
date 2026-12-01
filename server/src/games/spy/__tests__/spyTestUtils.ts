import { expect } from "vitest";
import { DEFAULT_SPY_SETTINGS, type RoomSnapshot, type SpyPrivateView, type SpySettings } from "@budget-draft/shared";
import { join, readyAll, type Client, type SocketTestHarness } from "../../../test/socketTestUtils";

// One player's connection, with the last room snapshot and private view it got,
// and every event it ever received (for the leak checks).
export interface Seat {
  id: string;
  name: string;
  client: Client;
  room: RoomSnapshot;
  view: SpyPrivateView | null;
  events: { event: string; json: string }[];
}

export async function createSpyRoom(harness: SocketTestHarness): Promise<string> {
  const res = await fetch(`${harness.url}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameType: "spy" }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { code: string }).code;
}

export async function seat(harness: SocketTestHarness, code: string, name: string): Promise<Seat> {
  const client = await harness.newClient();
  const record: Seat = { id: "", name, client, room: undefined as unknown as RoomSnapshot, view: null, events: [] };
  client.onAny((event: string, ...args: unknown[]) => {
    record.events.push({ event, json: JSON.stringify(args) });
  });
  client.on("room:update", (room) => {
    record.room = room;
  });
  client.on("spy:private", (view) => {
    record.view = view;
  });
  const joined = await join(client, code, name);
  record.id = joined.playerId;
  record.room = joined.room;
  return record;
}

export function waitFor(check: () => boolean, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) {
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        reject(new Error("Timed out"));
      } else {
        setTimeout(tick, 10);
      }
    };
    tick();
  });
}

export async function startSpyGame(harness: SocketTestHarness, names: string[], settings: Partial<SpySettings> = {}) {
  const code = await createSpyRoom(harness);
  const seats: Seat[] = [];
  for (const name of names) {
    seats.push(await seat(harness, code, name));
  }
  const host = seats[0];
  if (!host) throw new Error("no host");
  const set = await host.client.emitWithAck("spy:settings", { ...DEFAULT_SPY_SETTINGS, ...settings });
  if (!set.ok) throw new Error(set.error);
  await readyAll(seats.map((s) => s.client));
  const started = await host.client.emitWithAck("game:start");
  if (!started.ok) throw new Error(started.error);
  await waitFor(() => seats.every((s) => (s.room.spy?.game ?? null) !== null && s.view !== null));
  return { code, seats, host };
}

export const game = (s: Seat) => {
  const current = s.room.spy?.game;
  if (!current) throw new Error("no game");
  return current;
};
export const spiesOf = (seats: Seat[]) => seats.filter((s) => s.view?.word === null || s.view?.role === "spy");
export const secretOf = (seats: Seat[]) => seats.find((s) => s.view?.role === "citizen")?.view?.word ?? "";

// Every seat has received the same latest state as the first one, so a test
// can read any seat's snapshot without racing the broadcast.
function inSync(seats: Seat[]): boolean {
  const key = (s: Seat) => {
    const g = s.room.spy?.game;
    return g ? `${g.phase}|${g.round}|${g.clues.length}|${g.voteResults.length}|${g.votedIds.length}` : "lobby";
  };
  const first = key(seats[0] as Seat);
  return seats.every((s) => key(s) === first);
}

// Everyone gives a clue in turn until the vote starts.
export async function playClues(seats: Seat[]): Promise<void> {
  const watcher = seats[0] as Seat;
  let guard = 0;
  while (game(watcher).phase === "clues" && guard++ < 50) {
    const before = game(watcher).clues.length;
    const current = seats.find((s) => s.id === game(watcher).currentPlayerId);
    if (!current) throw new Error("no current player");
    const res = await current.client.emitWithAck("spy:clue", { text: `hint${guard}` });
    if (!res.ok) throw new Error(res.error);
    await waitFor(() => game(watcher).clues.length > before);
  }
  await waitFor(() => inSync(seats));
}

export async function voteAll(seats: Seat[], targetFor: (voter: Seat) => string): Promise<void> {
  const watcher = seats[0] as Seat;
  const round = game(watcher).round;
  const results = game(watcher).voteResults.length;
  for (const voter of seats) {
    const me = game(watcher).players.find((p) => p.id === voter.id);
    if (!me?.alive) continue;
    const res = await voter.client.emitWithAck("spy:vote", { targetId: targetFor(voter) });
    if (!res.ok) throw new Error(res.error);
  }
  await waitFor(() => game(watcher).voteResults.length > results || game(watcher).round > round);
  await waitFor(() => inSync(seats));
}
