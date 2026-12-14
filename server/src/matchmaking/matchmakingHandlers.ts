import { queueJoinSchema, toMatchMode, type QueueStatus } from "@budget-draft/shared";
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

  socket.on("disconnect", () => {
    ctx.matchmaker.disconnected(socket.id);
  });
}
