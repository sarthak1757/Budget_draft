import {
  DEFAULT_POOL_SIZE,
  normalizeScoreboardEntry,
  normalizeSpySettings,
  setPlayerConnected,
  setSpyPlayerConnected,
  type GameState,
  type SpySettings,
} from "@budget-draft/shared";
import { emptyVoteKicks } from "../matchmaking/voteKick";
import { bumpChatIds, type Room } from "./room";

// Live rooms survive a server restart (a deploy, or Render waking up):
// every change is saved as a snapshot (throttled), and on startup the
// snapshots from the last 30 minutes are loaded back.

export const LIVE_ROOM_TTL_MS = 30 * 60 * 1000;
// Save at most this often per room. The last change always gets saved.
export const SAVE_THROTTLE_MS = 1000;
// After a restore, the turn and vote clocks restart with this much time,
// so nobody is auto-passed while their phone reconnects.
export const RESTORE_GRACE_MS = 30 * 1000;

// Where snapshots go. MongoDB in the real server (services/liveRooms.ts).
export interface RoomSnapshotStore {
  save(code: string, data: string, updatedAt: Date): Promise<void>;
  remove(code: string): Promise<void>;
  loadSince(since: Date): Promise<{ code: string; data: string }[]>;
}

// The room as JSON. kickedIds is a Set, so it's written as an array.
// The PIN is already only a salted hash, and the custom list and pool are
// needed to carry on the game, so everything else is kept as it is.
// A Spy room's custom words are never saved: they live only in this process.
export function serializeRoom(room: Room): string {
  const spy = room.spy === null ? null : { ...room.spy, customWords: null };
  // Open vote-kicks are memory only, like the queues.
  const publicRoom = room.publicRoom === null ? null : { ...room.publicRoom, kickVotes: undefined };
  return JSON.stringify({ ...room, spy, publicRoom, kickedIds: [...room.kickedIds] });
}

// Brings a saved room back. Nobody is connected yet (their sockets went down
// with the old process), the clocks restart with a grace period, and the host
// keeps the role for that long so they can get back first.
// Spy settings saved before the category was dropped still carry one; it must
// not reach players in the lobby snapshot. Settings saved before newer rules
// existed get those rules' defaults (off), so the game plays as it did.
function reviveSpySettings(settings: SpySettings): SpySettings {
  const { categorySlug: _old, ...rest } = settings as SpySettings & { categorySlug?: string };
  return normalizeSpySettings(rest);
}

function reviveSpy(spy: NonNullable<Room["spy"]>): NonNullable<Room["spy"]> {
  return {
    ...spy,
    usedWords: spy.usedWords ?? [],
    scoreboard: (spy.scoreboard ?? []).map(normalizeScoreboardEntry),
    customWords: null,
    settings: reviveSpySettings(spy.settings),
    game: spy.game === null ? null : { ...spy.game, settings: reviveSpySettings(spy.game.settings), emergency: spy.game.emergency ?? null },
  };
}

// The countdown didn't survive the restart (the host can start the game
// instead), and fields added later get their defaults.
function revivePublicRoom(
  saved: Partial<NonNullable<Room["publicRoom"]>> & Pick<NonNullable<Room["publicRoom"]>, "mode">,
): NonNullable<Room["publicRoom"]> {
  return { mode: saved.mode, startsAt: null, botFill: saved.botFill ?? false, botIds: saved.botIds ?? [], kickVotes: emptyVoteKicks() };
}

export function reviveRoom(data: string, now: number, graceMs: number = RESTORE_GRACE_MS): Room {
  const saved = JSON.parse(data) as Omit<Room, "kickedIds" | "gameType" | "spy" | "publicRoom"> & {
    publicRoom?: Room["publicRoom"];
    kickedIds: string[];
    gameType?: Room["gameType"];
    spy?: Room["spy"];
  };
  // Snapshots written before GameVerse have no gameType: they're all Budget Draft rooms.
  const room: Room = {
    ...saved,
    gameType: saved.gameType ?? "budget-draft",
    spy: saved.spy ? reviveSpy(saved.spy) : null,
    kickedIds: new Set(saved.kickedIds),
    publicRoom: saved.publicRoom ? revivePublicRoom(saved.publicRoom) : null,
  };
  for (const player of room.players) {
    player.isConnected = false;
  }
  // Bots run on the server, so they're back as soon as the room is.
  const botIds = room.publicRoom?.botIds ?? [];
  for (const player of room.players) {
    if (botIds.includes(player.id)) {
      player.isConnected = true;
    }
  }
  for (const spectator of room.spectators) {
    spectator.isConnected = false;
  }
  // Saved before the match pool existed: the standard size.
  room.settings = { ...room.settings, poolSize: room.settings.poolSize ?? DEFAULT_POOL_SIZE };
  if (room.game !== null) {
    // A game saved before the match pool existed: it carries on with no pool to show.
    room.game.matchPool ??= [];
    room.game.notDrawn ??= [];
    room.game.categorySize ??= 0;
    room.game = restartClocks(disconnectAll(room.game, botIds), now + graceMs);
  }
  if (room.spy?.game) {
    let spyGame = room.spy.game;
    for (const player of spyGame.players) {
      spyGame = setSpyPlayerConnected(spyGame, player.id, botIds.includes(player.id));
    }
    room.spy.game = { ...spyGame, deadline: spyGame.deadline === null ? null : now + graceMs };
  }
  room.emptySince = now;
  room.hostGraceUntil = now + graceMs;
  bumpChatIds(room.chat);
  return room;
}

function disconnectAll(game: GameState, botIds: string[]): GameState {
  let next = game;
  for (const player of game.players) {
    next = setPlayerConnected(next, player.id, botIds.includes(player.id));
  }
  return next;
}

function restartClocks(game: GameState, deadline: number): GameState {
  return {
    ...game,
    turnDeadline: game.turnDeadline === null ? null : deadline,
    voteDeadline: game.voteDeadline === null ? null : deadline,
  };
}

// Saves rooms in the background: at most one write per room per second,
// always with the room's latest state. A failed write is logged and retried
// on the next change; the game itself never waits for the database.
export class RoomSaver {
  private pending = new Map<string, { room: Room; timer: NodeJS.Timeout }>();
  private writes = new Set<Promise<void>>();
  private stopped = false;

  constructor(
    private readonly store: RoomSnapshotStore,
    private readonly options: { throttleMs?: number; now?: () => number; onError?: (error: unknown, code: string) => void } = {},
  ) {}

  schedule(room: Room): void {
    if (this.stopped) {
      return;
    }
    const waiting = this.pending.get(room.code);
    if (waiting) {
      waiting.room = room; // the timer will save this latest version
      return;
    }
    const timer = setTimeout(() => this.write(room.code), this.options.throttleMs ?? SAVE_THROTTLE_MS);
    timer.unref();
    this.pending.set(room.code, { room, timer });
  }

  remove(code: string): void {
    if (this.stopped) {
      return;
    }
    const waiting = this.pending.get(code);
    if (waiting) {
      clearTimeout(waiting.timer);
      this.pending.delete(code);
    }
    this.track(this.store.remove(code), code);
  }

  // Shutdown: write everything still waiting, wait for writes in flight, and
  // save nothing after that. (Closing the sockets marks everyone offline;
  // the snapshot should keep the room as it was just before the restart.)
  async stop(): Promise<void> {
    await this.flush();
    this.stopped = true;
  }

  async flush(): Promise<void> {
    for (const code of [...this.pending.keys()]) {
      this.write(code);
    }
    await Promise.allSettled([...this.writes]);
  }

  private write(code: string): void {
    const waiting = this.pending.get(code);
    if (!waiting) {
      return;
    }
    clearTimeout(waiting.timer);
    this.pending.delete(code);
    const now = this.options.now?.() ?? Date.now();
    this.track(this.store.save(code, serializeRoom(waiting.room), new Date(now)), code);
  }

  private track(write: Promise<void>, code: string): void {
    const handled = write.catch((error: unknown) => {
      this.options.onError?.(error, code);
    });
    this.writes.add(handled);
    void handled.finally(() => this.writes.delete(handled));
  }
}
