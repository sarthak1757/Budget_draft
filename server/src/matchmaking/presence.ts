import { GAME_TYPES, MATCH_MODES, gameOfMode, type MatchMode, type Presence } from "@budget-draft/shared";
import { isBotSeat, type Room } from "../rooms/room";
import type { GameServer } from "../sockets/types";

// "N online" and "N in queue" per game. People in a game's rooms (players and
// spectators who are connected, bots left out) plus that game's queues.
export function computePresence(rooms: readonly Room[], queued: Record<MatchMode, number>, connections: number): Presence {
  const games = {} as Presence["games"];
  for (const game of GAME_TYPES) {
    games[game] = { online: 0, inQueue: 0 };
  }
  for (const mode of MATCH_MODES) {
    const counts = games[gameOfMode(mode)];
    counts.inQueue += queued[mode];
    counts.online += queued[mode];
  }
  for (const room of rooms) {
    const counts = games[room.gameType];
    counts.online += room.players.filter((player) => player.isConnected && !isBotSeat(room, player.id)).length;
    counts.online += room.spectators.filter((spectator) => spectator.isConnected).length;
  }
  return { online: connections, games };
}

// Sends the counts to everyone on a fixed beat (every 5 seconds), and only
// when they changed: never once per join or leave, so a busy server doesn't
// flood every client.
export class PresenceBroadcaster {
  private last = "";
  private timer: NodeJS.Timeout;

  constructor(
    private readonly io: GameServer,
    private readonly compute: () => Presence,
    intervalMs: number,
  ) {
    this.timer = setInterval(() => this.tick(), intervalMs);
    this.timer.unref();
  }

  // The latest counts, for a socket that just connected (it shouldn't wait 5 seconds).
  current(): Presence {
    return this.compute();
  }

  tick(): void {
    const presence = this.compute();
    const json = JSON.stringify(presence);
    if (json !== this.last) {
      this.last = json;
      this.io.emit("presence", presence);
    }
  }

  stop(): void {
    clearInterval(this.timer);
  }
}
