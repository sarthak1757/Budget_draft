import { createServer, type Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type { Express } from "express";
import { createApp } from "./app";
import { logger } from "./logger";
import { PinGuard } from "./rooms/pin";
import { LIVE_ROOM_TTL_MS, RESTORE_GRACE_MS, reviveRoom, RoomSaver, type RoomSnapshotStore } from "./rooms/roomPersistence";
import { passHostIfNeeded } from "./rooms/room";
import { RoomStore } from "./rooms/roomStore";
import { categoryExists, loadCategoryForGame } from "./services/catalog";
import { saveGameResult } from "./services/gameResults";
import { PlayerConnections, type SocketContext } from "./sockets/context";
import { registerGameHandlers } from "./sockets/gameHandlers";
import { GameRunner } from "./sockets/gameRunner";
import { registerRoomHandlers } from "./sockets/roomHandlers";
import { registerSpyHandlers } from "./games/spy/spyHandlers";
import { SpyRunner } from "./games/spy/spyRunner";
import { loadAllSpyWords } from "./services/spyWords";
import type { GameServer } from "./sockets/types";
import { Matchmaker, type MatchmakingTimings } from "./matchmaking/matchmaker";
import { registerMatchmakingHandlers } from "./matchmaking/matchmakingHandlers";
import { PublicRoomsFeed } from "./matchmaking/publicRooms";
import { computePresence, PresenceBroadcaster } from "./matchmaking/presence";
import { PRESENCE_INTERVAL_MS } from "@budget-draft/shared";
import { limitSocketsPerIp, socketClientIp, type SecurityLimits } from "./security";

const CLEANUP_INTERVAL_MS = 60 * 1000;

export interface GameServerOptions {
  clientUrl: string;
  adminPassword: string;
  rooms?: RoomStore;
  clientDistDir?: string; // production: serve the built React app too
  limits?: SecurityLimits; // REST and socket limits (index.ts passes PRODUCTION_LIMITS)
  behindProxy?: boolean; // Render: the visitor's IP is in X-Forwarded-For
  snapshots?: RoomSnapshotStore; // saves live rooms so they survive a restart
  snapshotThrottleMs?: number; // tests: save sooner than once a second
  matchmaking?: Partial<MatchmakingTimings>; // tests: shorter Quick Play waits
  botDelayMs?: number; // tests: Quick Play bots move this fast (default: about a second)
  publicRoomsTickMs?: number; // tests: send public room list changes sooner
  presenceMs?: number; // tests: send the online counts sooner than every 5 seconds
}

export interface RunningGameServer {
  app: Express;
  httpServer: HttpServer;
  io: GameServer;
  rooms: RoomStore;
  matchmaker: Matchmaker; // Quick Play queues (tests look inside)
  // Loads the rooms saved before the last restart. Returns how many came back.
  restoreRooms: () => Promise<number>;
  close: () => Promise<void>;
}

// Wires Express and Socket.io onto one HTTP server. Used by index.ts and the tests.
export function createGameServer(options: GameServerOptions): RunningGameServer {
  const rooms = options.rooms ?? new RoomStore();
  const app = createApp({
    clientUrl: options.clientUrl,
    adminPassword: options.adminPassword,
    rooms,
    clientDistDir: options.clientDistDir,
    limits: options.limits,
    behindProxy: options.behindProxy,
  });
  const httpServer = createServer(app);
  // Same CORS rule as the API. In production the pages come from this server,
  // so the socket connection is same-origin and CORS doesn't come into play.
  const io: GameServer = new Server(httpServer, {
    cors: { origin: options.clientUrl },
  });

  if (options.limits !== undefined) {
    limitSocketsPerIp(io, options.limits.socketsPerIp, options.behindProxy === true);
  }

  const snapshots = options.snapshots;
  const saver =
    snapshots === undefined
      ? null
      : new RoomSaver(snapshots, {
          throttleMs: options.snapshotThrottleMs,
          onError: (error, code) => logger.error({ err: error, room: code }, "Could not save the room snapshot"),
        });
  if (saver !== null) {
    rooms.listen({ created: (room) => saver.schedule(room), removed: (code) => saver.remove(code) });
  }

  const fixedBotDelay = options.botDelayMs;
  const botDelayMs = fixedBotDelay === undefined ? undefined : () => fixedBotDelay;
  const runner = new GameRunner(io, {
    loadCategory: loadCategoryForGame,
    saveResult: saveGameResult,
    now: () => Date.now(),
    onRoomChange: saver === null ? undefined : (room) => saver.schedule(room),
    botDelayMs,
  });
  const connections = new PlayerConnections();
  const spy = new SpyRunner(io, {
    loadWords: loadAllSpyWords,
    now: () => Date.now(),
    connections,
    broadcastRoom: (room) => runner.broadcastRoom(room),
    botDelayMs,
  });
  runner.onBroadcast((room) => {
    if (room.gameType === "spy") {
      spy.sendPrivateViews(room);
    }
  });
  const matchmaker = new Matchmaker({
    io,
    rooms,
    connections,
    now: () => Date.now(),
    broadcastRoom: (room) => runner.broadcastRoom(room),
    startGame: (room) => (room.gameType === "spy" ? spy.startGame(room) : runner.startGame(room)),
    wakeBots: (room) => (room.gameType === "spy" ? spy.wakeBots(room) : runner.wakeBots(room)),
    timings: options.matchmaking,
  });
  const publicRooms = new PublicRoomsFeed(io, () => rooms.all(), options.publicRoomsTickMs ?? 1000);
  const presence = new PresenceBroadcaster(
    io,
    () => computePresence(rooms.all(), matchmaker.counts(), io.engine.clientsCount),
    options.presenceMs ?? PRESENCE_INTERVAL_MS,
  );
  const ctx: SocketContext = {
    io,
    rooms,
    runner,
    spy,
    connections,
    now: () => Date.now(),
    categoryExists,
    pinGuard: new PinGuard(),
    clientIp: (socket) => socketClientIp(socket.request, options.behindProxy === true),
    matchmaker,
    publicRooms,
  };

  io.on("connection", (socket) => {
    // The IP is left out on purpose; the socket id is enough to follow one connection.
    logger.info({ socket: socket.id }, "socket connected");
    socket.on("disconnect", (reason) => {
      logger.info({ socket: socket.id, reason, room: socket.data.roomCode, player: socket.data.playerId }, "socket disconnected");
    });
    registerRoomHandlers(socket, ctx);
    registerGameHandlers(socket, ctx);
    registerSpyHandlers(socket, ctx);
    registerMatchmakingHandlers(socket, ctx);
    socket.emit("presence", presence.current());
  });

  // Rooms nobody has been connected to for 10 minutes are deleted.
  const cleanup = setInterval(() => {
    const removed = rooms.removeAbandoned(Date.now());
    for (const code of removed) {
      runner.clearTimers(code);
      spy.forgetRoom(code);
      matchmaker.forgetRoom(code);
    }
  }, CLEANUP_INTERVAL_MS);
  cleanup.unref(); // don't keep the process alive just for this

  const graceTimers = new Set<NodeJS.Timeout>();

  async function restoreRooms(): Promise<number> {
    if (snapshots === undefined) {
      return 0;
    }
    const now = Date.now();
    const saved = await snapshots.loadSince(new Date(now - LIVE_ROOM_TTL_MS));
    let restored = 0;
    for (const { code, data } of saved) {
      try {
        const room = reviveRoom(data, now);
        rooms.restore(room);
        runner.resumeTimers(room);
        spy.resumeTimers(room);
        // Quick Play: everyone gets the usual time to come back before a bot takes their seat.
        for (const player of room.players) {
          matchmaker.playerLeftGame(room, player.id);
        }
        // When the grace period ends, hand the host role on if the host hasn't come back.
        const timer = setTimeout(() => {
          graceTimers.delete(timer);
          room.hostGraceUntil = null;
          passHostIfNeeded(room, Date.now());
          runner.broadcastRoom(room);
        }, RESTORE_GRACE_MS);
        timer.unref();
        graceTimers.add(timer);
        restored += 1;
      } catch (error) {
        logger.error({ err: error, room: code }, "Could not restore a room");
      }
    }
    return restored;
  }

  async function close(): Promise<void> {
    clearInterval(cleanup);
    for (const timer of graceTimers) clearTimeout(timer);
    runner.clearAllTimers();
    spy.clearAllTimers();
    matchmaker.stop();
    publicRooms.stop();
    presence.stop();
    // Save every room as it is now, before closing the sockets changes it.
    await saver?.stop();
    await io.close(); // also closes the HTTP server
  }

  return { app, httpServer, io, rooms, matchmaker, restoreRooms, close };
}
