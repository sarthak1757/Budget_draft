import { randomUUID } from "node:crypto";
import {
  chatSchema,
  gameSettingsSchema,
  PIN_REQUIRED_ERROR,
  WRONG_PIN_ERROR,
  roomAvatarSchema,
  onlineTimersSchema,
  roomJoinSchema,
  roomPinSchema,
  roomReadySchema,
  roomSeriesSchema,
  roomTargetSchema,
  type RoomSnapshot,
} from "@budget-draft/shared";
import {
  addPlayer,
  applyBestOf,
  applyRoomSettings,
  addChatMessage,
  addSpectator,
  findRoomPlayer,
  findSpectator,
  freeName,
  hasStarted,
  isBotSeat,
  markPlayerConnected,
  removePlayer,
  removeSpectator,
  setSpectatorConnected,
  toRoomSnapshot,
  type Room,
} from "../rooms/room";
import { isProfane, PROFANITY_MESSAGES } from "../matchmaking/profanity";
import { hashPin, pinMatches } from "../rooms/pin";
import type { SocketContext } from "./context";
import { safeAck, type GameSocket } from "./types";

export const PUBLIC_SETTINGS_LOCKED = "Quick Play games use the standard settings";

export function registerRoomHandlers(socket: GameSocket, ctx: SocketContext): void {
  socket.on("room:join", (payload, ack) => {
    const reply = safeAck<{ playerId: string; room: RoomSnapshot; notice?: string }>(ack);
    const parsed = roomJoinSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid join request" });
      return;
    }
    const { code, playerName, avatar, pin } = parsed.data;
    const room = ctx.rooms.get(code);
    if (!room) {
      reply({ ok: false, error: "No room with that code. It may have expired." });
      return;
    }
    // One seat per socket and room: a second join sent before the first answer
    // came back (so without the stored id) gets the seat this socket already has.
    const playerId = parsed.data.playerId ?? (socket.data.roomCode === room.code ? socket.data.playerId : undefined);

    // Joining a different room means leaving the current one first.
    if (socket.data.roomCode !== undefined && socket.data.roomCode !== room.code) {
      leaveCurrentRoom(socket, ctx);
    }
    // ...and leaving the Quick Play queue: a socket is in one place at a time.
    ctx.matchmaker.leave(socket.id);

    if (playerId !== undefined && room.kickedIds.has(playerId)) {
      reply({ ok: false, error: "The host removed you from this room" });
      return;
    }

    let joinedId: string;
    const returning = playerId === undefined ? undefined : findRoomPlayer(room, playerId);
    const returningSpectator = playerId === undefined ? undefined : findSpectator(room, playerId);

    // Private room: newcomers need the PIN. Someone getting their own seat back doesn't.
    if (room.pin !== null && !returning && !returningSpectator) {
      const ip = ctx.clientIp(socket);
      const locked = ctx.pinGuard.lockedMessage(room.code, ip, ctx.now());
      if (locked !== null) {
        reply({ ok: false, error: locked });
        return;
      }
      if (pin === undefined) {
        reply({ ok: false, error: PIN_REQUIRED_ERROR });
        return;
      }
      if (!pinMatches(room.pin, pin)) {
        ctx.pinGuard.recordFailure(room.code, ip, ctx.now());
        reply({ ok: false, error: WRONG_PIN_ERROR });
        return;
      }
      ctx.pinGuard.recordSuccess(room.code, ip);
    }

    // Public rooms: strangers' names go through the profanity filter.
    if (room.publicRoom !== null && !returning && !returningSpectator && isProfane(playerName)) {
      reply({ ok: false, error: PROFANITY_MESSAGES.name });
      return;
    }

    let notice: string | undefined;
    if (returning && isBotSeat(room, returning.id)) {
      // Quick Play: they were away too long and a bot has their seat now. It
      // stays the bot's; they can watch, and play again from the next rematch.
      joinedId = randomUUID();
      const error = addSpectator(room, { id: joinedId, name: freeName(room, playerName), avatar });
      if (error !== null) {
        reply({ ok: false, error });
        return;
      }
      notice = "You were away too long, so a bot took your seat. You're watching this game.";
    } else if (returning) {
      // Reconnect: same seat, same team. The stored id is the only "login" we have.
      joinedId = returning.id;
      markPlayerConnected(room, joinedId, true, ctx.now());
      ctx.matchmaker.playerBack(room.code, joinedId);
    } else if (returningSpectator) {
      joinedId = returningSpectator.id;
      setSpectatorConnected(room, joinedId, true);
    } else if (hasStarted(room)) {
      // The game already started: watch it, and play from the next rematch.
      joinedId = randomUUID();
      const error = addSpectator(room, { id: joinedId, name: nameFor(room, playerName), avatar });
      if (error !== null) {
        reply({ ok: false, error });
        return;
      }
    } else {
      joinedId = randomUUID();
      const error = addPlayer(room, { id: joinedId, name: nameFor(room, playerName), avatar }, ctx.now());
      if (error !== null) {
        reply({ ok: false, error });
        return;
      }
    }

    socket.data.roomCode = room.code;
    socket.data.playerId = joinedId;
    ctx.connections.add(joinedId, socket.id);
    void socket.join(room.code);

    const data = { playerId: joinedId, room: toRoomSnapshot(room) };
    reply({ ok: true, data: notice === undefined ? data : { ...data, notice } });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("room:leave", (ack) => {
    leaveCurrentRoom(socket, ctx);
    safeAck<null>(ack)({ ok: true, data: null });
  });

  socket.on("room:settings", async (payload, ack) => {
    const reply = safeAck<null>(ack);
    const room = socket.data.roomCode === undefined ? undefined : ctx.rooms.get(socket.data.roomCode);
    if (!room) {
      reply({ ok: false, error: "You're not in a room" });
      return;
    }
    if (room.gameType !== "budget-draft") {
      reply({ ok: false, error: "This room plays a different game" });
      return;
    }
    if (room.publicRoom !== null) {
      reply({ ok: false, error: PUBLIC_SETTINGS_LOCKED });
      return;
    }
    if (room.hostId !== socket.data.playerId) {
      reply({ ok: false, error: "Only the host can change settings" });
      return;
    }
    if (hasStarted(room)) {
      reply({ ok: false, error: "Settings are locked once the game starts" });
      return;
    }
    const parsed = gameSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid settings" });
      return;
    }
    // Online timers must be one of the lobby's presets (no "off", no odd numbers).
    const timers = onlineTimersSchema.safeParse(payload);
    if (!timers.success) {
      reply({ ok: false, error: timers.error.issues[0]?.message ?? "Invalid timer" });
      return;
    }
    // A custom room ignores the category (applyRoomSettings keeps it "custom").
    if (room.customItems === null && !(await ctx.categoryExists(parsed.data.categorySlug))) {
      reply({ ok: false, error: "That category doesn't exist" });
      return;
    }
    applyRoomSettings(room, parsed.data, timers.data);
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("room:series", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const parsed = roomSeriesSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: "Pick a single game or Best of 3" });
      return;
    }
    const room = socket.data.roomCode === undefined ? undefined : ctx.rooms.get(socket.data.roomCode);
    if (!room) {
      reply({ ok: false, error: "You're not in a room" });
      return;
    }
    if (room.gameType !== "budget-draft") {
      reply({ ok: false, error: "This room plays a different game" });
      return;
    }
    if (room.publicRoom !== null) {
      reply({ ok: false, error: PUBLIC_SETTINGS_LOCKED });
      return;
    }
    if (room.hostId !== socket.data.playerId) {
      reply({ ok: false, error: "Only the host can change settings" });
      return;
    }
    if (hasStarted(room)) {
      reply({ ok: false, error: "Settings are locked once the game starts" });
      return;
    }
    applyBestOf(room, parsed.data.bestOf);
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("room:pin", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const parsed = roomPinSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid PIN" });
      return;
    }
    const room = socket.data.roomCode === undefined ? undefined : ctx.rooms.get(socket.data.roomCode);
    if (!room) {
      reply({ ok: false, error: "You're not in a room" });
      return;
    }
    if (room.publicRoom !== null) {
      reply({ ok: false, error: PUBLIC_SETTINGS_LOCKED });
      return;
    }
    if (room.hostId !== socket.data.playerId) {
      reply({ ok: false, error: "Only the host can set a PIN" });
      return;
    }
    if (hasStarted(room)) {
      reply({ ok: false, error: "The PIN can only be changed in the lobby" });
      return;
    }
    room.pin = parsed.data.pin === null ? null : hashPin(parsed.data.pin);
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("room:ready", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const parsed = roomReadySchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: "Invalid ready message" });
      return;
    }
    const room = socket.data.roomCode === undefined ? undefined : ctx.rooms.get(socket.data.roomCode);
    const player = room && socket.data.playerId !== undefined ? findRoomPlayer(room, socket.data.playerId) : undefined;
    if (!room || !player) {
      reply({ ok: false, error: "You're not in a room" });
      return;
    }
    if (hasStarted(room)) {
      reply({ ok: false, error: "The game has already started" });
      return;
    }
    player.isReady = parsed.data.ready;
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("room:kick", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const check = hostLobbyTarget(socket, ctx, payload);
    if (typeof check === "string") {
      reply({ ok: false, error: check });
      return;
    }
    const { room, targetId } = check;
    if (room.publicRoom !== null) {
      reply({ ok: false, error: "In Quick Play games, players vote to kick" });
      return;
    }
    if (targetId === socket.data.playerId) {
      reply({ ok: false, error: "You can't remove yourself. Use Leave room." });
      return;
    }
    room.kickedIds.add(targetId);
    removePlayer(room, targetId, ctx.now());
    ejectPlayer(ctx, room, targetId);
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("room:makeHost", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const check = hostLobbyTarget(socket, ctx, payload);
    if (typeof check === "string") {
      reply({ ok: false, error: check });
      return;
    }
    const target = findRoomPlayer(check.room, check.targetId);
    if (!target || !target.isConnected) {
      reply({ ok: false, error: "They're offline right now" });
      return;
    }
    check.room.hostId = target.id;
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(check.room);
  });

  socket.on("room:avatar", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const parsed = roomAvatarSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: "Pick one of the avatars" });
      return;
    }
    const room = socket.data.roomCode === undefined ? undefined : ctx.rooms.get(socket.data.roomCode);
    const player = room && socket.data.playerId !== undefined ? findRoomPlayer(room, socket.data.playerId) : undefined;
    if (!room || !player) {
      reply({ ok: false, error: "You're not in a room" });
      return;
    }
    if (hasStarted(room)) {
      reply({ ok: false, error: "Avatars can only be changed in the lobby" });
      return;
    }
    player.avatar = parsed.data.avatar;
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("chat:send", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const parsed = chatSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message" });
      return;
    }
    const { roomCode, playerId } = socket.data;
    const room = roomCode === undefined ? undefined : ctx.rooms.get(roomCode);
    if (!room || playerId === undefined) {
      reply({ ok: false, error: "You're not in a room" });
      return;
    }
    if (room.publicRoom !== null && isProfane(parsed.data.text)) {
      reply({ ok: false, error: PROFANITY_MESSAGES.chat });
      return;
    }
    const error = addChatMessage(room, playerId, parsed.data.text, ctx.now());
    if (error !== null) {
      reply({ ok: false, error });
      return;
    }
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("disconnect", () => {
    const { roomCode, playerId } = socket.data;
    if (roomCode === undefined || playerId === undefined) {
      return;
    }
    const stillOpen = ctx.connections.remove(playerId, socket.id);
    if (stillOpen > 0) {
      return; // they have another tab or a fresh connection open
    }
    const room = ctx.rooms.get(roomCode);
    if (!room) {
      return;
    }
    // Keep their seat (lobby and game) so they can reconnect with their stored id.
    if (findSpectator(room, playerId)) {
      setSpectatorConnected(room, playerId, false);
    } else {
      markPlayerConnected(room, playerId, false, ctx.now());
      ctx.matchmaker.playerLeftGame(room, playerId); // Quick Play: a bot takes over if they stay away
    }
    ctx.runner.broadcastRoom(room);
  });
}

// Leaving on purpose: in the lobby the seat is freed; mid-game the player
// stays in the game (their team still counts) but is marked offline.
export function leaveCurrentRoom(socket: GameSocket, ctx: SocketContext): void {
  const { roomCode, playerId } = socket.data;
  socket.data.roomCode = undefined;
  socket.data.playerId = undefined;
  if (roomCode === undefined || playerId === undefined) {
    return;
  }
  void socket.leave(roomCode);
  ctx.connections.remove(playerId, socket.id);

  const room = ctx.rooms.get(roomCode);
  if (!room) {
    return;
  }
  if (findSpectator(room, playerId)) {
    removeSpectator(room, playerId);
  } else if (!hasStarted(room)) {
    removePlayer(room, playerId, ctx.now());
  } else {
    markPlayerConnected(room, playerId, false, ctx.now());
    ctx.matchmaker.playerLeftGame(room, playerId);
  }
  ctx.runner.broadcastRoom(room);
}

// Tells a removed player's open tabs, and takes those sockets out of the room.
export function ejectPlayer(ctx: SocketContext, room: Room, playerId: string): void {
  for (const socketId of ctx.connections.socketsOf(playerId)) {
    ctx.connections.remove(playerId, socketId);
    const kicked = ctx.io.sockets.sockets.get(socketId);
    if (kicked) {
      kicked.data.roomCode = undefined;
      kicked.data.playerId = undefined;
      void kicked.leave(room.code);
      kicked.emit("room:kicked", { code: room.code });
    }
  }
}

// Strangers in a public room can't agree on names first: a taken name gets a number.
function nameFor(room: Room, name: string): string {
  return room.publicRoom === null ? name : freeName(room, name);
}

// Shared checks for the host's lobby controls (kick, hand over host).
// Returns the room and the target's id, or an error message.
function hostLobbyTarget(socket: GameSocket, ctx: SocketContext, payload: unknown): { room: Room; targetId: string } | string {
  const parsed = roomTargetSchema.safeParse(payload);
  if (!parsed.success) {
    return "Invalid player";
  }
  const room = socket.data.roomCode === undefined ? undefined : ctx.rooms.get(socket.data.roomCode);
  if (!room) {
    return "You're not in a room";
  }
  if (room.hostId !== socket.data.playerId) {
    return "Only the host can do that";
  }
  if (hasStarted(room)) {
    return "Only in the lobby";
  }
  if (!findRoomPlayer(room, parsed.data.playerId)) {
    return "That player isn't in this room";
  }
  return { room, targetId: parsed.data.playerId };
}
