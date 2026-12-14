import type { Matchmaker } from "../matchmaking/matchmaker";
import type { PublicRoomsFeed } from "../matchmaking/publicRooms";
import type { PinGuard } from "../rooms/pin";
import type { RoomStore } from "../rooms/roomStore";
import type { SpyRunner } from "../games/spy/spyRunner";
import type { GameRunner } from "./gameRunner";
import type { GameServer, GameSocket } from "./types";

// Tracks which sockets belong to which player. A player can briefly have two
// sockets (a refresh connects the new one before the old one times out), so
// we only mark them offline when their LAST socket goes away.
export class PlayerConnections {
  private socketsByPlayer = new Map<string, Set<string>>();

  add(playerId: string, socketId: string): void {
    let sockets = this.socketsByPlayer.get(playerId);
    if (!sockets) {
      sockets = new Set();
      this.socketsByPlayer.set(playerId, sockets);
    }
    sockets.add(socketId);
  }

  socketsOf(playerId: string): string[] {
    return [...(this.socketsByPlayer.get(playerId) ?? [])];
  }

  // Returns how many sockets the player still has open.
  remove(playerId: string, socketId: string): number {
    const sockets = this.socketsByPlayer.get(playerId);
    if (!sockets) {
      return 0;
    }
    sockets.delete(socketId);
    if (sockets.size === 0) {
      this.socketsByPlayer.delete(playerId);
      return 0;
    }
    return sockets.size;
  }
}

// Everything the socket handlers need, passed in so tests can build their own.
export interface SocketContext {
  io: GameServer;
  rooms: RoomStore;
  runner: GameRunner; // Budget Draft, and the broadcast every room uses
  spy: SpyRunner;
  connections: PlayerConnections;
  now: () => number;
  categoryExists: (slug: string) => Promise<boolean>;
  pinGuard: PinGuard; // wrong-PIN limits for private rooms
  clientIp: (socket: GameSocket) => string; // the visitor's IP (from X-Forwarded-For behind Render's proxy)
  matchmaker: Matchmaker; // Quick Play queues
  publicRooms: PublicRoomsFeed; // the live public room list
}
