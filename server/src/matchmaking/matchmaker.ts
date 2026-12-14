import { randomUUID } from "node:crypto";
import {
  BOT_FILL_TARGET,
  BOT_OFFER_AFTER_MS,
  DEFAULT_SETTINGS,
  MATCH_COUNTDOWN_MS,
  MATCH_MODES,
  MATCH_SIZES,
  QUEUE_RATE_LIMIT,
  SEAT_TAKEOVER_MS,
  SPY_AI_NAMES,
  VOTE_KICK_MS,
  gameOfMode,
  type MatchMode,
  type QueueStatus,
} from "@budget-draft/shared";
import { logger } from "../logger";
import {
  addBot,
  addPlayer,
  countConnectedHumans,
  findRoomPlayer,
  freeName,
  handSeatToBot,
  hasStarted,
  isBotSeat,
  isRunning,
  makePublic,
  maxPlayers,
  type Room,
} from "../rooms/room";
import type { RoomStore } from "../rooms/roomStore";
import type { PlayerConnections } from "../sockets/context";
import type { GameServer } from "../sockets/types";
import {
  dueBotOffers,
  emptyQueues,
  findEntry,
  joinQueue,
  leaveQueue,
  queueLength,
  takeMatch,
  takeWithBots,
  type QueueEntry,
  type QueueState,
} from "./queue";
import { RateLimiter } from "./rateLimiter";
import { expireKickVotes } from "./voteKick";

// Tests shorten these; the real server uses the shared defaults.
export interface MatchmakingTimings {
  countdownMs: number;
  botOfferAfterMs: number;
  sweepMs: number; // how often waiting players are checked for the bot offer (and vote-kicks for expiry)
  voteKickMs: number; // how long a vote-kick stays open, and the cooldowns
  takeoverMs: number; // a disconnected player's seat goes to a bot after this
}

export const DEFAULT_TIMINGS: MatchmakingTimings = {
  countdownMs: MATCH_COUNTDOWN_MS,
  botOfferAfterMs: BOT_OFFER_AFTER_MS,
  sweepMs: 1000,
  voteKickMs: VOTE_KICK_MS,
  takeoverMs: SEAT_TAKEOVER_MS,
};

export interface MatchmakerDeps {
  io: GameServer;
  rooms: RoomStore;
  connections: PlayerConnections;
  now: () => number;
  broadcastRoom: (room: Room) => void;
  // Deals the first game (Budget Draft or Spy runner).
  startGame: (room: Room) => Promise<{ ok: true } | { ok: false; error: string }>;
  // A seat changed hands: the bots look for something to do.
  wakeBots: (room: Room) => void;
  timings?: Partial<MatchmakingTimings>;
}

// Owns the live Quick Play queues (in memory, this process only), matches
// waiting players into public rooms and starts those rooms' games.
export class Matchmaker {
  private queues: QueueState = emptyQueues();
  private limiter = new RateLimiter(QUEUE_RATE_LIMIT.actions, QUEUE_RATE_LIMIT.windowMs);
  private countdowns = new Map<string, NodeJS.Timeout>();
  private takeovers = new Map<string, NodeJS.Timeout>(); // "CODE:playerId" -> the bot takes the seat
  private readonly timings: MatchmakingTimings;
  private sweep: NodeJS.Timeout;

  constructor(private readonly deps: MatchmakerDeps) {
    this.timings = { ...DEFAULT_TIMINGS, ...deps.timings };
    this.sweep = setInterval(() => {
      this.offerBots();
      this.expireKickVotes();
    }, this.timings.sweepMs);
    this.sweep.unref();
  }

  // Anyone who has waited long enough hears the bot offer (once per wait).
  offerBots(): void {
    const { state, offers } = dueBotOffers(this.queues, this.deps.now(), this.timings.botOfferAfterMs);
    this.queues = state;
    for (const offer of offers) {
      this.deps.io.to(offer.socketId).emit("queue:botOffer", { mode: offer.mode });
    }
  }

  get voteKickMs(): number {
    return this.timings.voteKickMs;
  }

  // Vote-kicks that ran out close, and everyone in the room sees it.
  expireKickVotes(): void {
    const now = this.deps.now();
    for (const room of this.deps.rooms.all()) {
      if (room.publicRoom === null || room.publicRoom.kickVotes.votes.length === 0) {
        continue;
      }
      const next = expireKickVotes(room.publicRoom.kickVotes, now, this.timings.voteKickMs);
      if (next !== room.publicRoom.kickVotes) {
        room.publicRoom.kickVotes = next;
        this.deps.broadcastRoom(room);
      }
    }
  }

  // The player said yes to bots: a public room right away, with them and
  // anyone else waiting in the same queue. Real players can still join during
  // the countdown; the seats left at the deal get bots. Returns an error, or null.
  acceptBots(socketId: string): string | null {
    const found = findEntry(this.queues, socketId);
    if (found === null) {
      return "You're not in the queue any more";
    }
    if (!found.entry.botOffered) {
      return "Keep looking a little longer first";
    }
    const { state, mode, taken } = takeWithBots(this.queues, socketId, MATCH_SIZES[gameOfMode(found.mode)].max);
    if (mode === null) {
      return "You're not in the queue any more";
    }
    this.queues = state;
    this.createMatch(mode, taken, true);
    this.sendStatus(mode);
    return null;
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
    // The others in this queue hear the new count from match(), which always runs next.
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

  // A player in a public game lost their last connection: they have a while
  // to come back, then a bot plays their seat so the game isn't stuck.
  playerLeftGame(room: Room, playerId: string): void {
    if (room.publicRoom === null || !isRunning(room) || isBotSeat(room, playerId) || !findRoomPlayer(room, playerId)) {
      return;
    }
    const key = `${room.code}:${playerId}`;
    if (this.takeovers.has(key)) {
      return;
    }
    const timer = setTimeout(() => {
      this.takeovers.delete(key);
      const player = findRoomPlayer(room, playerId);
      if (!player || player.isConnected || !isRunning(room) || this.deps.rooms.get(room.code) !== room) {
        return;
      }
      if (handSeatToBot(room, playerId, this.deps.now())) {
        logger.info({ room: room.code, player: playerId }, "a bot took a disconnected player's seat");
        this.deps.wakeBots(room);
        this.deps.broadcastRoom(room);
      }
    }, this.timings.takeoverMs);
    timer.unref();
    this.takeovers.set(key, timer);
  }

  // They came back in time: the seat stays theirs.
  playerBack(code: string, playerId: string): void {
    const key = `${code}:${playerId}`;
    const timer = this.takeovers.get(key);
    if (timer) {
      clearTimeout(timer);
      this.takeovers.delete(key);
    }
  }

  // The room was deleted: its countdown and pending takeovers go too.
  forgetRoom(code: string): void {
    const timer = this.countdowns.get(code);
    if (timer) {
      clearTimeout(timer);
      this.countdowns.delete(code);
    }
    for (const [key, takeover] of this.takeovers) {
      if (key.startsWith(`${code}:`)) {
        clearTimeout(takeover);
        this.takeovers.delete(key);
      }
    }
  }

  stop(): void {
    clearInterval(this.sweep);
    for (const code of [...this.countdowns.keys()]) {
      this.forgetRoom(code);
    }
    for (const timer of this.takeovers.values()) {
      clearTimeout(timer);
    }
    this.takeovers.clear();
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

  private createMatch(mode: MatchMode, entries: QueueEntry[], botFill = false): Room {
    const game = gameOfMode(mode);
    const room =
      game === "spy"
        ? this.deps.rooms.create("spy", this.deps.now(), null, "spy")
        : this.deps.rooms.create(DEFAULT_SETTINGS.categorySlug, this.deps.now());
    makePublic(room, mode);
    if (room.publicRoom) {
      room.publicRoom.botFill = botFill;
    }
    const startsAt = this.deps.now() + this.timings.countdownMs;
    if (room.publicRoom) {
      room.publicRoom.startsAt = startsAt;
    }
    const timer = setTimeout(() => void this.startCountdownGame(room), this.timings.countdownMs);
    timer.unref();
    this.countdowns.set(room.code, timer);
    logger.info({ room: room.code, mode, players: entries.length, bots: botFill }, "quick play match");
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
    if (countConnectedHumans(room) === 0) {
      return; // everyone left during the countdown; the room is cleaned up later
    }
    this.fillWithBots(room);
    const result = await this.deps.startGame(room);
    if (!result.ok) {
      // Not enough players stayed. The host can start once more join.
      logger.info({ room: room.code, error: result.error }, "quick play game didn't start");
      this.deps.broadcastRoom(room);
    }
  }

  // Bots take the empty seats: up to the bot target if the players asked for
  // bots, otherwise only enough to reach the minimum (someone left during the countdown).
  private fillWithBots(room: Room): void {
    if (room.publicRoom === null) {
      return;
    }
    const game = gameOfMode(room.publicRoom.mode);
    // Players who dropped out during the countdown don't get a seat (as in any lobby).
    room.players = room.players.filter((player) => player.isConnected);
    const present = room.players.length;
    const target = room.publicRoom.botFill ? BOT_FILL_TARGET[game] : MATCH_SIZES[game].min;
    const now = this.deps.now();
    for (let seat = present, index = 0; seat < Math.min(target, maxPlayers(room)); seat++, index++) {
      const name = `${SPY_AI_NAMES[index % SPY_AI_NAMES.length] ?? "Bot"} (bot)`;
      if (addBot(room, name, now) === null) {
        break;
      }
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
