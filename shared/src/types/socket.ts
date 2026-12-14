import type { GameResults, GameSettings, PublicGameState } from "./game";
import type { PublicItem } from "./item";
import type { Ack, ChatMessage, LobbyPlayer, Reaction, Spectator } from "./lobby";
import type { GameType } from "../lobby/gameTypes";
import type { SpyPrivateView, SpyRoomSnapshot } from "../games/spy/types";
import type { SpyCustomWordsPayload } from "../games/spy/customWords";
import type { SpyCluePayload, SpyGuessPayload, SpySettingsPayload, SpyVotePayload } from "../games/spy/schemas";
import type { SeriesLength, SeriesState } from "../games/budget-draft/series";
import type { MatchFound, MatchMode, Presence, PublicRoomInfo, PublicRoomSnapshot, QueueJoinPayload, QueueStatus } from "../matchmaking";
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

// Everything a client needs to draw the lobby or the game.
// `game` is PublicGameState, so a full GameState (with the pool) can't be put here.
export interface RoomSnapshot {
  code: string;
  gameType: GameType;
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
  spy: SpyRoomSnapshot | null; // Spy rooms only. Public: no secret word, no unrevealed roles
  publicRoom: PublicRoomSnapshot | null; // Quick Play rooms only; null for code/PIN rooms
}

export interface ClientToServerEvents {
  // notice: something to tell the player, e.g. a bot took their seat while they were away.
  "room:join": (payload: RoomJoinPayload, ack: Ack<{ playerId: string; room: RoomSnapshot; notice?: string }>) => void;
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

  // ---- Spy ----
  // Host only, lobby only.
  "spy:settings": (payload: SpySettingsPayload, ack: Ack<null>) => void;
  // Host only, lobby only: the host's own words for this room (null: back to the packs). Never broadcast.
  "spy:customWords": (payload: SpyCustomWordsPayload, ack: Ack<null>) => void;
  // Your turn only: one word.
  "spy:clue": (payload: SpyCluePayload, ack: Ack<null>) => void;
  // Secret until everyone has voted.
  "spy:vote": (payload: SpyVotePayload, ack: Ack<null>) => void;
  // Once per game, during the clues: anyone still in calls an early vote.
  "spy:emergency": (ack: Ack<null>) => void;
  // Host only, during the discussion: start the vote now.
  "spy:endDiscussion": (ack: Ack<null>) => void;
  // Only the spy who was just voted out.
  "spy:guess": (payload: SpyGuessPayload, ack: Ack<null>) => void;

  // ---- Quick Play (public matchmaking) ----
  // One queue entry per socket. Joining again moves you to the new queue.
  "queue:join": (payload: QueueJoinPayload, ack: Ack<QueueStatus>) => void;
  "queue:leave": (ack: Ack<null>) => void;
  // After the bot offer: start now, with bots in the empty seats. match:found follows.
  "queue:acceptBots": (ack: Ack<null>) => void;
  // The public room list: once now, and live updates ("rooms:public") until unwatch.
  // Join one with room:join and its id. Code and PIN rooms are never listed.
  "rooms:list": (ack: Ack<PublicRoomInfo[]>) => void;
  "rooms:watch": (ack: Ack<PublicRoomInfo[]>) => void;
  "rooms:unwatch": (ack: Ack<null>) => void;
  // Quick Play rooms only: vote to remove a player (a majority of the others removes them).
  "room:voteKick": (payload: RoomTargetPayload, ack: Ack<null>) => void;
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
  // Spy: this player's own word or role. Sent only to that player's sockets.
  "spy:private": (view: SpyPrivateView | null) => void;
  // Quick Play: how many are waiting in your queue (sent when it changes).
  "queue:status": (status: QueueStatus) => void;
  // Quick Play: you have a seat. The socket is already in the room.
  "match:found": (match: MatchFound) => void;
  // You've waited a while with nobody to match: play with bots?
  "queue:botOffer": (offer: { mode: MatchMode }) => void;
  // The public room list changed (to sockets watching it).
  "rooms:public": (rooms: PublicRoomInfo[]) => void;
  // "N online" and "N in queue" per game: on connect, then every 5 seconds if it changed.
  presence: (presence: Presence) => void;
}
