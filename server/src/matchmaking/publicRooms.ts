import { type PublicRoomInfo } from "@budget-draft/shared";
import { countConnectedHumans, hasStarted, isRunning, maxPlayers, type Room } from "../rooms/room";
import type { GameServer } from "../sockets/types";

// The public room list: Quick Play rooms only (never a code or PIN room),
// and only what a stranger may see: game, mode, seats and status.
// No names, no player ids, no chat, no settings beyond the mode.
export function toPublicRoomInfo(room: Room): PublicRoomInfo | null {
  if (room.publicRoom === null || countConnectedHumans(room) === 0) {
    return null;
  }
  return {
    id: room.code,
    game: room.gameType,
    mode: room.publicRoom.mode,
    players: room.players.length,
    maxPlayers: maxPlayers(room),
    status: !hasStarted(room) ? "starting" : isRunning(room) ? "playing" : "finished",
  };
}

const STATUS_ORDER: Record<PublicRoomInfo["status"], number> = { starting: 0, playing: 1, finished: 2 };

// Rooms you can join first, then games to watch.
export function listPublicRooms(rooms: readonly Room[]): PublicRoomInfo[] {
  const list: PublicRoomInfo[] = [];
  for (const room of rooms) {
    const info = toPublicRoomInfo(room);
    if (info !== null) {
      list.push(info);
    }
  }
  return list.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.id.localeCompare(b.id));
}

// The Socket.io room of everyone looking at the list.
export const PUBLIC_ROOMS_CHANNEL = "public-rooms";

// Sends the list to its watchers whenever it changes, at most once per tick,
// so a busy room doesn't send an update per move.
export class PublicRoomsFeed {
  private last = "";
  private timer: NodeJS.Timeout;

  constructor(
    private readonly io: GameServer,
    private readonly rooms: () => readonly Room[],
    tickMs: number,
  ) {
    this.timer = setInterval(() => this.tick(), tickMs);
    this.timer.unref();
  }

  current(): PublicRoomInfo[] {
    return listPublicRooms(this.rooms());
  }

  tick(): void {
    const watchers = this.io.sockets.adapter.rooms.get(PUBLIC_ROOMS_CHANNEL)?.size ?? 0;
    if (watchers === 0) {
      this.last = ""; // the next watcher gets a fresh list anyway (rooms:list)
      return;
    }
    const list = this.current();
    const json = JSON.stringify(list);
    if (json !== this.last) {
      this.last = json;
      this.io.to(PUBLIC_ROOMS_CHANNEL).emit("rooms:public", list);
    }
  }

  stop(): void {
    clearInterval(this.timer);
  }
}
