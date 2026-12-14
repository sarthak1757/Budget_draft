import { queueJoinSchema, roomTargetSchema, toMatchMode, type PublicRoomInfo, type QueueStatus } from "@budget-draft/shared";
import { findRoomPlayer, handSeatToBot, isBotSeat, isRunning, kickVoters, removePlayer, type Room } from "../rooms/room";
import { isProfane, PROFANITY_MESSAGES } from "./profanity";
import { castKickVote } from "./voteKick";
import { PUBLIC_ROOMS_CHANNEL } from "./publicRooms";
import { ejectPlayer, leaveCurrentRoom } from "../sockets/roomHandlers";
import type { SocketContext } from "../sockets/context";
import { safeAck, type GameSocket } from "../sockets/types";

const TOO_FAST = "Slow down! Wait a few seconds before trying again.";

export function registerMatchmakingHandlers(socket: GameSocket, ctx: SocketContext): void {
  socket.on("queue:join", (payload, ack) => {
    const reply = safeAck<QueueStatus>(ack);
    if (!ctx.matchmaker.allowAction(socket.id)) {
      reply({ ok: false, error: TOO_FAST });
      return;
    }
    const parsed = queueJoinSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid Quick Play request" });
      return;
    }
    if (isProfane(parsed.data.nickname)) {
      reply({ ok: false, error: PROFANITY_MESSAGES.name });
      return;
    }
    const mode = toMatchMode(parsed.data.game, parsed.data.mode);
    if (mode === null) {
      reply({ ok: false, error: "That game doesn't have this mode" });
      return;
    }
    // Looking for a new game means leaving the room you were in.
    if (socket.data.roomCode !== undefined) {
      leaveCurrentRoom(socket, ctx);
    }
    reply({ ok: true, data: ctx.matchmaker.join(socket.id, mode, parsed.data.nickname) });
    // After the reply, so the client hears "queued" before "match found".
    ctx.matchmaker.match(mode);
  });

  socket.on("queue:leave", (ack) => {
    const reply = safeAck<null>(ack);
    if (!ctx.matchmaker.allowAction(socket.id)) {
      reply({ ok: false, error: TOO_FAST });
      return;
    }
    ctx.matchmaker.leave(socket.id);
    reply({ ok: true, data: null });
  });

  socket.on("queue:acceptBots", (ack) => {
    const reply = safeAck<null>(ack);
    const error = ctx.matchmaker.acceptBots(socket.id);
    reply(error === null ? { ok: true, data: null } : { ok: false, error });
  });

  socket.on("rooms:list", (ack) => {
    safeAck<PublicRoomInfo[]>(ack)({ ok: true, data: ctx.publicRooms.current() });
  });

  socket.on("rooms:watch", (ack) => {
    void socket.join(PUBLIC_ROOMS_CHANNEL);
    safeAck<PublicRoomInfo[]>(ack)({ ok: true, data: ctx.publicRooms.current() });
  });

  socket.on("rooms:unwatch", (ack) => {
    void socket.leave(PUBLIC_ROOMS_CHANNEL);
    safeAck<null>(ack)({ ok: true, data: null });
  });

  socket.on("room:voteKick", (payload, ack) => {
    const reply = safeAck<null>(ack);
    const parsed = roomTargetSchema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, error: "Invalid player" });
      return;
    }
    const { roomCode, playerId } = socket.data;
    const room = roomCode === undefined ? undefined : ctx.rooms.get(roomCode);
    if (!room || playerId === undefined) {
      reply({ ok: false, error: "You're not in a room" });
      return;
    }
    if (room.publicRoom === null) {
      reply({ ok: false, error: "Vote-kick is for Quick Play games. Here the host can remove players." });
      return;
    }
    const targetId = parsed.data.playerId;
    if (!findRoomPlayer(room, targetId) || isBotSeat(room, targetId)) {
      reply({ ok: false, error: "That player isn't in this game" });
      return;
    }
    const result = castKickVote(room.publicRoom.kickVotes, {
      voterId: playerId,
      targetId,
      eligibleVoterIds: kickVoters(room, targetId),
      now: ctx.now(),
      windowMs: ctx.matchmaker.voteKickMs,
    });
    if (!result.ok) {
      reply({ ok: false, error: result.error });
      return;
    }
    room.publicRoom.kickVotes = result.state;
    if (result.passed) {
      removeByVote(ctx, room, targetId);
    }
    reply({ ok: true, data: null });
    ctx.runner.broadcastRoom(room);
  });

  socket.on("disconnect", () => {
    ctx.matchmaker.disconnected(socket.id);
  });
}

// The vote passed: they can't come back to this room. In the lobby (or on the
// results) their seat is freed; mid-game a bot plays it, so the game goes on.
function removeByVote(ctx: SocketContext, room: Room, playerId: string): void {
  room.kickedIds.add(playerId);
  ejectPlayer(ctx, room, playerId);
  if (isRunning(room)) {
    handSeatToBot(room, playerId, ctx.now());
    ctx.runner.wakeBots(room);
    ctx.spy.wakeBots(room);
  } else {
    removePlayer(room, playerId, ctx.now());
  }
}
