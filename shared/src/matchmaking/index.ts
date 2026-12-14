import { z } from "zod";
import { gameTypeSchema, type GameType } from "../lobby/gameTypes";
import { playerNameSchema } from "../schemas";

// Quick Play: public matchmaking. Players join a queue for one game and mode;
// the server matches them into a public room with standard settings.

// One queue per game and mode. A queue never mixes games or modes.
export const MATCH_MODES = ["budget:classic", "budget:auction", "spy:classic", "spy:speed"] as const;
export type MatchMode = (typeof MATCH_MODES)[number];
export const matchModeSchema = z.enum(MATCH_MODES);

// The mode part of a queue, as the client picks it.
export const QUEUE_MODE_NAMES = ["classic", "auction", "speed"] as const;
export type QueueModeName = (typeof QUEUE_MODE_NAMES)[number];

const MODES_BY_GAME: Record<GameType, Partial<Record<QueueModeName, MatchMode>>> = {
  "budget-draft": { classic: "budget:classic", auction: "budget:auction" },
  spy: { classic: "spy:classic", speed: "spy:speed" },
};

// "budget-draft" + "auction" -> "budget:auction". Null when the game has no such mode.
export function toMatchMode(game: GameType, mode: QueueModeName): MatchMode | null {
  return MODES_BY_GAME[game][mode] ?? null;
}

export function gameOfMode(mode: MatchMode): GameType {
  return mode.startsWith("spy:") ? "spy" : "budget-draft";
}

// How many players a match takes. With more waiting, a match takes up to max.
export const MATCH_SIZES: Record<GameType, { min: number; max: number }> = {
  "budget-draft": { min: 2, max: 4 },
  spy: { min: 4, max: 8 },
};

// After accepting bots, the room is filled with bots up to this many seats.
export const BOT_FILL_TARGET: Record<GameType, number> = {
  "budget-draft": 4,
  spy: 6,
};

export const BOT_OFFER_AFTER_MS = 30_000; // waiting this long alone gets the bot offer
export const MATCH_COUNTDOWN_MS = 5_000; // from "match found" to the deal
export const SEAT_TAKEOVER_MS = 30_000; // a disconnected player's seat goes to a bot after this
export const PRESENCE_INTERVAL_MS = 5_000; // "N online" is sent at most this often
export const VOTE_KICK_MS = 60_000; // a vote-kick stays open this long, and the cooldown after it

// Queue joins and leaves per socket: this many within the window.
export const QUEUE_RATE_LIMIT = { actions: 6, windowMs: 10_000 };

export const queueJoinSchema = z
  .object({
    game: gameTypeSchema,
    mode: z.enum(QUEUE_MODE_NAMES),
    nickname: playerNameSchema,
  })
  .refine((payload) => toMatchMode(payload.game, payload.mode) !== null, {
    message: "That game doesn't have this mode",
    path: ["mode"],
  });

export type QueueJoinPayload = z.infer<typeof queueJoinSchema>;

// ---- Sent to clients ----

export interface QueueStatus {
  mode: MatchMode;
  inQueue: number; // everyone waiting in this queue, you included
}

export interface MatchFound {
  code: string;
  gameType: GameType;
  playerId: string; // your seat: store it like a normal join
  startsAt: number; // when the game is dealt (server clock)
}

// What every client in a public room sees about it (in the room snapshot).
export interface PublicRoomSnapshot {
  mode: MatchMode;
  startsAt: number | null; // the deal, while counting down (server clock); null otherwise
  kickVotes: KickVoteInfo[]; // open vote-kicks
}

export interface KickVoteInfo {
  targetId: string;
  voterIds: string[];
  needed: number; // votes needed right now (a strict majority of the others, at least 2)
  expiresAt: number;
}

// A row in the public room list. Deliberately small: no names, no ids of players, no chat.
export interface PublicRoomInfo {
  id: string;
  game: GameType;
  mode: MatchMode;
  players: number;
  maxPlayers: number;
  status: "starting" | "playing" | "finished";
}

export interface GamePresence {
  online: number; // people in this game's rooms, plus its queues
  inQueue: number;
}

export interface Presence {
  online: number; // every open connection
  games: Record<GameType, GamePresence>;
}
