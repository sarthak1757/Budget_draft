import { randomUUID } from "node:crypto";
import {
  DEFAULT_SETTINGS,
  MATCH_COUNTDOWN_MS,
  MATCH_MODES,
  QUEUE_RATE_LIMIT,
  gameOfMode,
  type MatchMode,
  type QueueStatus,
} from "@budget-draft/shared";
import { logger } from "../logger";
import { addPlayer, countConnected, freeName, hasStarted, makePublic, maxPlayers, type Room } from "../rooms/room";
import type { RoomStore } from "../rooms/roomStore";
import type { PlayerConnections } from "../sockets/context";
import type { GameServer } from "../sockets/types";
import { emptyQueues, findEntry, joinQueue, leaveQueue, queueLength, takeMatch, type QueueEntry, type QueueState } from "./queue";
import { RateLimiter } from "./rateLimiter";

// Tests shorten these; the real server uses the shared defaults.
export interface MatchmakingTimings {
  countdownMs: number;
}

export const DEFAULT_TIMINGS: MatchmakingTimings = {
  countdownMs: MATCH_COUNTDOWN_MS,
};

export interface MatchmakerDeps {
  io: GameServer;
  rooms: RoomStore;
  connections: PlayerConnections;
  now: () => number;
  broadcastRoom: (room: Room) => void;
  // Deals the first game (Budget Draft or Spy runner).
  startGame: (room: Room) => Promise<{ ok: true } | { ok: false; error: string }>;
  timings?: Partial<MatchmakingTimings>;
}

// Owns the live Quick Play queues (in memory, this process only), matches
// waiting players into public rooms and starts those rooms' games.
export class Matchmaker {
  private queues: QueueState = emptyQueues();
  private limiter = new RateLimiter(QUEUE_RATE_LIMIT.actions, QUEUE_RATE_LIMIT.windowMs);
  private countdowns = new Map<string, NodeJS.Timeout>();
  private readonly timings: MatchmakingTimings;

  constructor(private readonly deps: MatchmakerDeps) {
    this.timings = { ...DEFAULT_TIMINGS, ...deps.timings };
  }

  // Counts one join or leave. False when this socket is going too fast.
  allowAction(socketId: string): boolean {
    return this.limiter.allow(socketId, this.deps.now());
  }

  join(socketId: string, mode: MatchMode, nickname: string): QueueStatus {
    const before = findEntry(this.queues, socketId);
    this.queues = joinQueue(this.queues, mode, socketId, nickname, this.deps.now());
    if (before !== null && before.mode !== mode) {
      this.sendStatus(before.mode);
    }
    this.sendStatus(mode);
    return this.status(mode);
  }

  // Runs after every join: seat waiting players in a public room of this mode
  // that is still counting down, then match the rest if there are enough.
  match(mode: MatchMode): void {
    for (const room of this.openRooms(mode)) {
      const free = maxPlayers(room) - room.players.length;
      const { state, matched } = takeMatch(this.queues, mode, { min: 1, max: free });
      this.queues = state;
      if (matched.length > 0) {
        this.seat(room, matched);
      }
    }
    for (;;) {
      const { state, matched } = takeMatch(this.queues, mode);
      if (matched.length === 0) {
        break;
      }
      this.queues = state;
      this.createMatch(mode, matched);
    }
    this.sendStatus(mode);
  }

  leave(socketId: string): void {
    const { state, mode } = leaveQueue(this.queues, socketId);
    this.queues = state;
    if (mode !== null) {
      this.sendStatus(mode);
    }
  }

  // The socket closed: out of the queue, and its rate limit is forgotten.
  disconnected(socketId: string): void {
    this.leave(socketId);
    this.limiter.forget(socketId);
  }

  isQueued(socketId: string): boolean {
    return findEntry(this.queues, socketId) !== null;
  }

  status(mode: MatchMode): QueueStatus {
    return { mode, inQueue: queueLength(this.queues, mode) };
  }

  counts(): Record<MatchMode, number> {
    const counts = {} as Record<MatchMode, number>;
    for (const mode of MATCH_MODES) {
      counts[mode] = queueLength(this.queues, mode);
    }
    return counts;
  }

  // The room was deleted: its countdown goes too.
  forgetRoom(code: string): void {
    const timer = this.countdowns.get(code);
    if (timer) {
      clearTimeout(timer);
      this.countdowns.delete(code);
    }
  }

  stop(): void {
    for (const code of [...this.countdowns.keys()]) {
      this.forgetRoom(code);
    }
  }

  // Public rooms of this mode still in their countdown, with a free seat.
  private openRooms(mode: MatchMode): Room[] {
    return this.deps.rooms
      .all()
      .filter(
        (room) =>
          room.publicRoom?.mode === mode &&
          room.publicRoom.startsAt !== null &&
          !hasStarted(room) &&
          room.players.length < maxPlayers(room),
      );
  }

  private createMatch(mode: MatchMode, entries: QueueEntry[]): Room {
    const game = gameOfMode(mode);
    const room =
      game === "spy"
        ? this.deps.rooms.create("spy", this.deps.now(), null, "spy")
        : this.deps.rooms.create(DEFAULT_SETTINGS.categorySlug, this.deps.now());
    makePublic(room, mode);
    const startsAt = this.deps.now() + this.timings.countdownMs;
    if (room.publicRoom) {
      room.publicRoom.startsAt = startsAt;
    }
    const timer = setTimeout(() => void this.startCountdownGame(room), this.timings.countdownMs);
    timer.unref();
    this.countdowns.set(room.code, timer);
    logger.info({ room: room.code, mode, players: entries.length }, "quick play match");
    this.seat(room, entries);
    return room;
  }

  // Gives each waiting player a seat: the socket joins the room as if it had
  // sent room:join, and hears match:found with its new player id.
  private seat(room: Room, entries: QueueEntry[]): void {
    const now = this.deps.now();
    for (const entry of entries) {
      const socket = this.deps.io.sockets.sockets.get(entry.socketId);
      if (!socket) {
        continue; // it closed a moment ago
      }
      const playerId = randomUUID();
      const error = addPlayer(room, { id: playerId, name: freeName(room, entry.nickname) }, now);
      if (error !== null) {
        logger.warn({ room: room.code, error }, "quick play seat refused");
        continue;
      }
      socket.data.roomCode = room.code;
      socket.data.playerId = playerId;
      this.deps.connections.add(playerId, socket.id);
      void socket.join(room.code);
      socket.emit("match:found", { code: room.code, gameType: room.gameType, playerId, startsAt: room.publicRoom?.startsAt ?? now });
    }
    this.deps.broadcastRoom(room);
  }

  private async startCountdownGame(room: Room): Promise<void> {
    this.countdowns.delete(room.code);
    if (room.publicRoom === null || hasStarted(room)) {
      return;
    }
    room.publicRoom.startsAt = null;
    if (countConnected(room) === 0) {
      return; // everyone left during the countdown; the room is cleaned up later
    }
    const result = await this.deps.startGame(room);
    if (!result.ok) {
      // Not enough players stayed. The host can start once more join.
      logger.info({ room: room.code, error: result.error }, "quick play game didn't start");
      this.deps.broadcastRoom(room);
    }
  }

  // Everyone waiting in this queue hears the new count.
  private sendStatus(mode: MatchMode): void {
    const status = this.status(mode);
    for (const entry of this.queues[mode]) {
      this.deps.io.to(entry.socketId).emit("queue:status", status);
    }
  }
}
