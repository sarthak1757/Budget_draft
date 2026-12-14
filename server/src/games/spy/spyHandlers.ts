import { spyClueSchema, spyCustomWordsPayloadSchema, spyGuessSchema, spySettingsSchema, spyVoteSchema } from "@budget-draft/shared";
import { hasStarted, resetReady, type Room } from "../../rooms/room";
import type { SocketContext } from "../../sockets/context";
import { isProfane, PROFANITY_MESSAGES } from "../../matchmaking/profanity";
import { PUBLIC_SETTINGS_LOCKED } from "../../sockets/roomHandlers";
import { safeAck, type GameSocket } from "../../sockets/types";

// This socket's Spy room and player, or why there isn't one.
function spySeat(socket: GameSocket, ctx: SocketContext): { room: Room; playerId: string } | string {
  const { roomCode, playerId } = socket.data;
  const room = roomCode === undefined ? undefined : ctx.rooms.get(roomCode);
  if (!room || playerId === undefined) {
    return "You're not in a room";
  }
  if (room.gameType !== "spy" || room.spy === null) {
    return "This room plays a different game";
  }
  return { room, playerId };
}

function issueMessage(error: { issues: { message: string }[] }, fallback: string): string {
  return error.issues[0]?.message ?? fallback;
}

export function registerSpyHandlers(socket: GameSocket, ctx: SocketContext): void {
  socket.on("spy:settings", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const seat = spySeat(socket, ctx);
    if (typeof seat === "string") {
      reply({ ok: false, error: seat });
      return;
    }
    const { room, playerId } = seat;
    if (room.publicRoom !== null) {
      reply({ ok: false, error: PUBLIC_SETTINGS_LOCKED });
      return;
    }
    if (room.hostId !== playerId) {
      reply({ ok: false, error: "Only the host can change settings" });
      return;
    }
    if (hasStarted(room)) {
      reply({ ok: false, error: "Settings are locked once the game starts" });
      return;
    }
    const parsed = spySettingsSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: issueMessage(parsed.error, "Invalid settings") });
      return;
    }
    if (room.spy) {
      room.spy.settings = parsed.data;
    }
    resetReady(room);
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("spy:customWords", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const seat = spySeat(socket, ctx);
    if (typeof seat === "string") {
      reply({ ok: false, error: seat });
      return;
    }
    const { room, playerId } = seat;
    if (room.publicRoom !== null) {
      reply({ ok: false, error: PUBLIC_SETTINGS_LOCKED });
      return;
    }
    if (room.hostId !== playerId) {
      reply({ ok: false, error: "Only the host can change the word list" });
      return;
    }
    if (hasStarted(room)) {
      reply({ ok: false, error: "The word list is locked once the game starts" });
      return;
    }
    const parsed = spyCustomWordsPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: issueMessage(parsed.error, "Invalid word list") });
      return;
    }
    if (room.spy) {
      // Kept on the server only: the snapshot carries just the count.
      room.spy.customWords = parsed.data.words;
      room.spy.usedWords = [];
    }
    resetReady(room);
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("spy:clue", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const seat = spySeat(socket, ctx);
    if (typeof seat === "string") {
      reply({ ok: false, error: seat });
      return;
    }
    const parsed = spyClueSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: "Type a one-word clue" });
      return;
    }
    if (seat.room.publicRoom !== null && isProfane(parsed.data.text)) {
      reply({ ok: false, error: PROFANITY_MESSAGES.clue });
      return;
    }
    const result = ctx.spy.handleClue(seat.room, seat.playerId, parsed.data.text);
    reply(result.ok ? { ok: true, data: null } : result);
  });

  socket.on("spy:vote", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const seat = spySeat(socket, ctx);
    if (typeof seat === "string") {
      reply({ ok: false, error: seat });
      return;
    }
    const parsed = spyVoteSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: "Pick a player" });
      return;
    }
    const result = ctx.spy.handleVote(seat.room, seat.playerId, parsed.data.targetId);
    reply(result.ok ? { ok: true, data: null } : result);
  });

  // Once per game, anyone still in stops the clues for an early vote.
  socket.on("spy:emergency", (ack) => {
    const reply = safeAck<null>(ack);
    const seat = spySeat(socket, ctx);
    if (typeof seat === "string") {
      reply({ ok: false, error: seat });
      return;
    }
    const result = ctx.spy.handleEmergency(seat.room, seat.playerId);
    reply(result.ok ? { ok: true, data: null } : result);
  });

  // The host starts the vote before the discussion time is up.
  socket.on("spy:endDiscussion", (ack) => {
    const reply = safeAck<null>(ack);
    const seat = spySeat(socket, ctx);
    if (typeof seat === "string") {
      reply({ ok: false, error: seat });
      return;
    }
    if (seat.room.hostId !== seat.playerId) {
      reply({ ok: false, error: "Only the host can start the vote early" });
      return;
    }
    const result = ctx.spy.handleEndDiscussion(seat.room);
    reply(result.ok ? { ok: true, data: null } : result);
  });

  socket.on("spy:guess", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const seat = spySeat(socket, ctx);
    if (typeof seat === "string") {
      reply({ ok: false, error: seat });
      return;
    }
    const parsed = spyGuessSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: "Pick one of the words" });
      return;
    }
    const result = ctx.spy.handleGuess(seat.room, seat.playerId, parsed.data.word);
    reply(result.ok ? { ok: true, data: null } : result);
  });
}
