import { queueJoinSchema, toMatchMode, type PublicRoomInfo, type QueueStatus } from "@budget-draft/shared";
import { PUBLIC_ROOMS_CHANNEL } from "./publicRooms";
import { leaveCurrentRoom } from "../sockets/roomHandlers";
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

  socket.on("disconnect", () => {
    ctx.matchmaker.disconnected(socket.id);
  });
}
