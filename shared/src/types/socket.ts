import type { GameResults, GameSettings, PublicGameState } from "./game";
import type { PublicItem } from "./item";
import type { AvatarId } from "../games/budget-draft/avatars";
import type { SeriesLength, SeriesState } from "../games/budget-draft/series";
import type {
  GameSettingsPayload,
  PeekPayload,
  ReactionPayload,
  RoomReadyPayload,
  RoomTargetPayload,
  ChatPayload,
  RoomAvatarPayload,
  RoomJoinPayload,
  RoomPinPayload,
  RoomSeriesPayload,
  TurnActionPayload,
  VoteCastPayload,
} from "../schemas";

export interface LobbyPlayer {
  id: string;
  name: string;
  isConnected: boolean;
  isHost: boolean;
  isReady: boolean; // tapped "Ready" in the lobby
  avatar: AvatarId;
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

// Everything a client needs to draw the lobby or the game.
// `game` is PublicGameState, so a full GameState (with the pool) can't be put here.
export interface RoomSnapshot {
  code: string;
  hostId: string | null; // null mid-game if the host left (the game keeps running)
  players: LobbyPlayer[];
  spectators: Spectator[];
  chat: ChatMessage[]; // lobby only, oldest first, not stored with results
  settings: GameSettings;
  game: PublicGameState | null;
  results: GameResults | null;
  customItemCount: number | null; // set when the host pasted their own list
  resultId: string | null; // the saved result, once the finished game is stored
  bestOf: SeriesLength; // 1 = single games, 3 = Best of 3
  series: SeriesState | null; // the running (or just finished) series; null for single games
  hasPin: boolean; // private room: newcomers need the PIN (which is never sent to clients)
}

// Every client request gets a reply through a Socket.io acknowledgement callback.
export type AckResponse<T> = { ok: true; data: T } | { ok: false; error: string };
export type Ack<T> = (response: AckResponse<T>) => void;

export interface ClientToServerEvents {
  "room:join": (payload: RoomJoinPayload, ack: Ack<{ playerId: string; room: RoomSnapshot }>) => void;
  "room:leave": (ack: Ack<null>) => void;
  "room:settings": (payload: GameSettingsPayload, ack: Ack<null>) => void;
  // Lobby only: "I'm ready" (or not any more). The host can start once everyone is.
  "room:ready": (payload: RoomReadyPayload, ack: Ack<null>) => void;
  // Host only, lobby only.
  "room:kick": (payload: RoomTargetPayload, ack: Ack<null>) => void;
  "room:makeHost": (payload: RoomTargetPayload, ack: Ack<null>) => void;
  // Lobby only, one per second per player.
  "chat:send": (payload: ChatPayload, ack: Ack<null>) => void;
  // Host only, lobby only: single games or Best of 3.
  "room:series": (payload: RoomSeriesPayload, ack: Ack<null>) => void;
  // Host only, lobby only: set or remove the room's PIN.
  "room:pin": (payload: RoomPinPayload, ack: Ack<null>) => void;
  // Lobby only: pick a different avatar.
  "room:avatar": (payload: RoomAvatarPayload, ack: Ack<null>) => void;
  "game:start": (ack: Ack<null>) => void;
  // Host only, after the game ended: same room and players, new shuffle.
  "game:rematch": (ack: Ack<null>) => void;
  "turn:action": (payload: TurnActionPayload, ack: Ack<null>) => void;
  // Peek power-up: the next item comes back in the ack, to this player only.
  "turn:peek": (payload: PeekPayload, ack: Ack<{ item: PublicItem }>) => void;
  "vote:cast": (payload: VoteCastPayload, ack: Ack<null>) => void;
  "reaction:send": (payload: ReactionPayload, ack: Ack<null>) => void;
}

export interface Reaction {
  id: number; // unique per server, so the client can animate each one separately
  playerId: string;
  playerName: string;
  emoji: ReactionPayload["emoji"];
}

export interface ServerToClientEvents {
  "room:update": (room: RoomSnapshot) => void;
  // Sent only to a player the host removed from the lobby.
  "room:kicked": (payload: { code: string }) => void;
  "item:reveal": (payload: { item: PublicItem; state: PublicGameState }) => void;
  "game:state": (state: PublicGameState) => void;
  "game:end": (payload: { state: PublicGameState; results: GameResults }) => void;
  "server:error": (message: string) => void;
  reaction: (reaction: Reaction) => void;
}
