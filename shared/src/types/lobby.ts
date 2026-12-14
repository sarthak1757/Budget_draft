import type { AvatarId } from "../games/budget-draft/avatars";
import type { ReactionPayload } from "../schemas";

// The lobby every GameVerse game shares: seats, ready check, chat, spectators.

export interface LobbyPlayer {
  id: string;
  name: string;
  isConnected: boolean;
  isHost: boolean;
  isReady: boolean; // tapped "Ready" in the lobby
  avatar: AvatarId;
  isBot?: boolean; // Quick Play: a seat the server plays
}

export interface ChatMessage {
  id: number;
  playerId: string;
  playerName: string;
  text: string;
}

// Someone who joined after the game started. They watch the same public
// board as the players (no pool, no hidden ratings) and get a seat on Rematch.
export interface Spectator {
  id: string;
  name: string;
  isConnected: boolean;
  avatar: AvatarId;
}

// Every client request gets a reply through a Socket.io acknowledgement callback.
export type AckResponse<T> = { ok: true; data: T } | { ok: false; error: string };
export type Ack<T> = (response: AckResponse<T>) => void;

export interface Reaction {
  id: number; // unique per server, so the client can animate each one separately
  playerId: string;
  playerName: string;
  emoji: ReactionPayload["emoji"];
}
