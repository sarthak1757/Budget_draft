import {
  CUSTOM_CATEGORY_SLUG,
  firstFreeAvatar,
  DEFAULT_SETTINGS,
  MAX_PLAYERS_BY_GAME,
  CHAT_COOLDOWN_MS,
  CHAT_HISTORY,
  MAX_SPECTATORS,
  ONLINE_BID_SECONDS,
  ONLINE_TURN_SECONDS,
  ONLINE_VOTE_SECONDS,
  REACTION_COOLDOWN_MS,
  DEFAULT_SPY_SETTINGS,
  gameOfMode,
  MATCH_SIZES,
  setPlayerConnected,
  setSpyPlayerConnected,
  toPublicState,
  toSpyPublicState,
  type AvatarId,
  type ChatMessage,
  type CustomSpyWord,
  type GameResults,
  type GameSettings,
  type GameState,
  type GameType,
  type Item,
  type LobbyPlayer,
  type MatchMode,
  type OnlineTimers,
  type RoomInfo,
  type RoomSnapshot,
  type SeriesLength,
  type SeriesState,
  type Spectator,
  type SpyGameState,
  type SpyScoreboardEntry,
  type SpySettings,
} from "@budget-draft/shared";
import { randomUUID } from "node:crypto";
import { emptyVoteKicks, votesNeeded, type VoteKickState } from "../matchmaking/voteKick";
import type { PinHash } from "./pin";

// One online room. Lives in server memory, with a snapshot in MongoDB so it
// survives a restart (see roomPersistence.ts).
// The functions below change the room they're given; the socket handlers
// call them and then broadcast the new snapshot.

export interface RoomPlayer {
  id: string;
  name: string;
  isConnected: boolean;
  isReady: boolean; // lobby ready check
  avatar: AvatarId;
}

// A Spy room's own state. The game is the full state (secret word, roles):
// it never leaves the server as it is (see toRoomSnapshot and the Spy runner).
export interface SpyRoom {
  settings: SpySettings;
  game: SpyGameState | null; // null in the lobby
  scoreboard: SpyScoreboardEntry[]; // the running total across rematches
  // Secret words dealt this session, for No repeats. Server only: never in a snapshot.
  usedWords: string[];
  // The host's own words for this room, or null for the packs. Server only:
  // never in a snapshot (only the count) and never saved (see serializeRoom).
  customWords: CustomSpyWord[] | null;
}

// A Quick Play room: matched from a public queue, standard settings, listed publicly.
export interface PublicRoom {
  mode: MatchMode;
  startsAt: number | null; // the 5s countdown to the deal; null once dealt (or never set)
  botFill: boolean; // the players accepted bots: empty seats get bots when the game starts
  botIds: string[]; // seats the server plays (bots added at the start, or seats taken over)
  kickVotes: VoteKickState; // memory only: never saved with the room
}

export interface Room {
  code: string;
  gameType: GameType; // fixed when the room is created
  hostId: string | null;
  players: RoomPlayer[]; // in join order
  spectators: Spectator[]; // joined mid-game; seated on Rematch
  settings: GameSettings; // includes the host's timers (presets only, checked on the way in)
  // Players the host removed. Their stored id can't get back in.
  kickedIds: Set<string>;
  // Tests only: play every game with these short timers instead of the host's.
  timerOverride: OnlineTimers | null;
  // The host's own list (custom category), or null for a normal category.
  // Kept for this room only, never saved.
  customItems: Item[] | null;
  game: GameState | null; // null while in the lobby
  results: GameResults | null;
  bestOf: SeriesLength; // the host's lobby choice: single games or Best of 3
  series: SeriesState | null; // the current series (kept after it ends, for the winner screen)
  pin: PinHash | null; // private room: newcomers need this PIN (only its hash is kept)
  resultSaved: boolean;
  resultId: string | null; // set once the finished game is stored
  lastReactionAt: Record<string, number>; // playerId -> when they last sent an emoji
  chat: ChatMessage[]; // lobby chat, last CHAT_HISTORY messages, memory only
  lastChatAt: Record<string, number>; // playerId -> when they last sent a chat message
  createdAt: number;
  emptySince: number | null; // when the last connected player left; used for cleanup
  spy: SpyRoom | null; // Spy rooms only (the Budget Draft fields above stay at their defaults)
  // Just restored after a restart: until then the host keeps the role even
  // while offline, so whoever reconnects first doesn't take it from them.
  hostGraceUntil: number | null;
  // Quick Play rooms only. Null for every room made with a code (those are never listed).
  publicRoom: PublicRoom | null;
}

export function createRoom(
  code: string,
  categorySlug: string,
  now: number,
  timerOverride: OnlineTimers | null = null,
  customItems: Item[] | null = null,
  gameType: GameType = "budget-draft",
): Room {
  return {
    code,
    gameType,
    hostId: null, // the first player to join becomes host
    players: [],
    spectators: [],
    settings: {
      ...DEFAULT_SETTINGS,
      categorySlug,
      turnSeconds: ONLINE_TURN_SECONDS,
      bidSeconds: ONLINE_BID_SECONDS,
      voteSeconds: ONLINE_VOTE_SECONDS,
    },
    timerOverride,
    kickedIds: new Set(),
    customItems,
    game: null,
    results: null,
    bestOf: 1,
    series: null,
    pin: null,
    resultSaved: false,
    resultId: null,
    lastReactionAt: {},
    chat: [],
    lastChatAt: {},
    createdAt: now,
    emptySince: now, // nobody is connected yet
    spy:
      gameType === "spy" ? { settings: { ...DEFAULT_SPY_SETTINGS }, game: null, scoreboard: [], usedWords: [], customWords: null } : null,
    hostGraceUntil: null,
    publicRoom: null,
  };
}

// Turns a fresh room into a Quick Play room with the mode's standard settings.
export function makePublic(room: Room, mode: MatchMode): void {
  room.publicRoom = { mode, startsAt: null, botFill: false, botIds: [], kickVotes: emptyVoteKicks() };
  if (mode === "budget:auction") {
    room.settings = { ...room.settings, draftStyle: "auction" };
  }
  room.settings = { ...room.settings, botDifficulty: "medium" };
  if (room.spy !== null) {
    room.spy.settings = { ...DEFAULT_SPY_SETTINGS, speedRound: mode === "spy:speed" };
  }
}

// A name nobody in the room has yet: "Sam", then "Sam 2", "Sam 3"...
export function freeName(room: Room, name: string): string {
  const taken = new Set([...room.players, ...room.spectators].map((person) => person.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) {
    return name;
  }
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = `${name.slice(0, 20 - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

// Stores the host's settings. The timers come separately, already checked
// against the presets, so whatever timer numbers the settings carried are ignored.
export function applyRoomSettings(room: Room, settings: GameSettings, timers: OnlineTimers): void {
  room.settings = {
    ...settings,
    // A custom room always plays its own list.
    categorySlug: room.customItems === null ? settings.categorySlug : CUSTOM_CATEGORY_SLUG,
    turnSeconds: timers.turnSeconds,
    bidSeconds: timers.bidSeconds,
    voteSeconds: timers.voteSeconds,
  };
  // New rules: everyone has to look again and say they're ready.
  resetReady(room);
}

// Single games or Best of 3. Lobby only; a new choice starts a fresh series.
export function applyBestOf(room: Room, bestOf: SeriesLength): void {
  room.bestOf = bestOf;
  room.series = null;
  resetReady(room);
}

// The settings a new game (or rematch) starts with.
export function settingsForGame(room: Room): GameSettings {
  if (room.timerOverride === null) {
    return room.settings;
  }
  return { ...room.settings, ...room.timerOverride };
}

// Ready check. Everyone has to tap Ready again after anything changes.
export function resetReady(room: Room): void {
  for (const player of room.players) {
    player.isReady = false;
  }
}

// True when every connected player is ready. (Players who dropped out of
// the lobby don't get a seat, so they don't hold the game up.)
export function everyoneReady(room: Room): boolean {
  for (const player of room.players) {
    if (player.isConnected && !player.isReady) {
      return false;
    }
  }
  return true;
}

export function findRoomPlayer(room: Room, playerId: string): RoomPlayer | undefined {
  for (const player of room.players) {
    if (player.id === playerId) {
      return player;
    }
  }
  return undefined;
}

// ---- Game-agnostic state ----

// True once a game has been dealt (also on its results screen): the lobby is closed.
export function hasStarted(room: Room): boolean {
  if (room.gameType === "spy") {
    return (room.spy?.game ?? null) !== null;
  }
  return room.game !== null;
}

// True while a game is being played (not in the lobby, not on the results).
export function isRunning(room: Room): boolean {
  if (room.gameType === "spy") {
    const game = room.spy?.game ?? null;
    return game !== null && game.phase !== "finished";
  }
  return room.game !== null && room.game.phase !== "finished";
}

// True for a seat the server plays (Quick Play bots).
export function isBotSeat(room: Room, playerId: string): boolean {
  return room.publicRoom?.botIds.includes(playerId) ?? false;
}

// Seats a bot in the lobby. Returns its id, or null if there's no seat.
export function addBot(room: Room, name: string, now: number): string | null {
  const id = randomUUID();
  if (addPlayer(room, { id, name: freeName(room, name) }, now) !== null || room.publicRoom === null) {
    return null;
  }
  room.publicRoom.botIds.push(id);
  return id;
}

// Who can vote on kicking this player: connected people in the seats, the target and bots left out.
export function kickVoters(room: Room, targetId: string): string[] {
  return room.players
    .filter((player) => player.isConnected && player.id !== targetId && !isBotSeat(room, player.id))
    .map((player) => player.id);
}

// A bot takes this seat for the rest of the game (Quick Play: kicked or gone
// too long). The seat keeps its name and team; the person can't take it back.
export function handSeatToBot(room: Room, playerId: string, now: number): boolean {
  const player = findRoomPlayer(room, playerId);
  if (room.publicRoom === null || !player || isBotSeat(room, playerId)) {
    return false;
  }
  room.publicRoom.botIds.push(playerId);
  player.isConnected = true;
  if (room.game !== null) {
    const game = setPlayerConnected(room.game, playerId, true);
    room.game = { ...game, players: game.players.map((seat) => (seat.id === playerId ? { ...seat, isBot: true } : seat)) };
  }
  if (room.spy?.game) {
    room.spy.game = setSpyPlayerConnected(room.spy.game, playerId, true);
  }
  markConnectedChange(room, now);
  passHostIfNeeded(room, now);
  return true;
}

// Connected people, bots left out: a room with only bots in it is empty.
export function countConnectedHumans(room: Room): number {
  return room.players.filter((player) => player.isConnected && !isBotSeat(room, player.id)).length;
}

export function maxPlayers(room: Room): number {
  if (room.publicRoom !== null) {
    return MATCH_SIZES[gameOfMode(room.publicRoom.mode)].max;
  }
  return MAX_PLAYERS_BY_GAME[room.gameType];
}

// ---- Spectators ----

export function findSpectator(room: Room, id: string): Spectator | undefined {
  for (const spectator of room.spectators) {
    if (spectator.id === id) {
      return spectator;
    }
  }
  return undefined;
}

function nameTaken(room: Room, name: string): string | null {
  const lower = name.toLowerCase();
  for (const person of [...room.players, ...room.spectators]) {
    if (person.name.toLowerCase() === lower) {
      return person.name;
    }
  }
  return null;
}

// Someone arriving after the game started. Returns an error message, or null.
// Everyone's avatar, so a newcomer without a choice gets one nobody has.
function takenAvatars(room: Room): AvatarId[] {
  return [...room.players, ...room.spectators].map((person) => person.avatar);
}

export function addSpectator(room: Room, spectator: { id: string; name: string; avatar?: AvatarId | undefined }): string | null {
  if (room.spectators.length >= MAX_SPECTATORS) {
    return "This room is full";
  }
  const taken = nameTaken(room, spectator.name);
  if (taken !== null) {
    return `Someone called "${taken}" is already here. Pick another name.`;
  }
  room.spectators.push({
    id: spectator.id,
    name: spectator.name,
    isConnected: true,
    avatar: spectator.avatar ?? firstFreeAvatar(takenAvatars(room)),
  });
  return null;
}

export function setSpectatorConnected(room: Room, id: string, isConnected: boolean): void {
  const spectator = findSpectator(room, id);
  if (spectator) {
    spectator.isConnected = isConnected;
  }
}

export function removeSpectator(room: Room, id: string): void {
  room.spectators = room.spectators.filter((spectator) => spectator.id !== id);
}

// Before a rematch: connected spectators take the free seats, in the order
// they arrived. Whoever doesn't fit keeps watching.
export function seatSpectators(room: Room): void {
  let seats = maxPlayers(room) - countConnected(room);
  const stillWatching: Spectator[] = [];
  for (const spectator of room.spectators) {
    if (spectator.isConnected && seats > 0) {
      room.players.push({ id: spectator.id, name: spectator.name, isConnected: true, isReady: false, avatar: spectator.avatar });
      seats -= 1;
    } else if (spectator.isConnected) {
      stillWatching.push(spectator);
    }
  }
  room.spectators = stillWatching;
}

export function countConnected(room: Room): number {
  let connected = 0;
  for (const player of room.players) {
    if (player.isConnected) {
      connected += 1;
    }
  }
  return connected;
}

export function roomPhase(room: Room): RoomInfo["phase"] {
  if (room.gameType === "spy") {
    return room.spy?.game?.phase ?? "lobby";
  }
  if (room.game === null) {
    return "lobby";
  }
  return room.game.phase;
}

// Adds a brand-new player in the lobby. Returns an error message, or null on success.
export function addPlayer(room: Room, player: { id: string; name: string; avatar?: AvatarId | undefined }, now: number): string | null {
  if (hasStarted(room)) {
    return "This game has already started";
  }
  if (room.players.length >= maxPlayers(room)) {
    return "This room is full";
  }
  const taken = nameTaken(room, player.name);
  if (taken !== null) {
    return `Someone called "${taken}" is already here. Pick another name.`;
  }
  room.players.push({
    id: player.id,
    name: player.name,
    isConnected: true,
    isReady: false,
    avatar: player.avatar ?? firstFreeAvatar(takenAvatars(room)),
  });
  // Someone new: everyone checks the room again before starting.
  resetReady(room);
  markConnectedChange(room, now);
  if (room.hostId === null) {
    room.hostId = player.id;
  }
  return null;
}

export function markPlayerConnected(room: Room, playerId: string, isConnected: boolean, now: number): void {
  const player = findRoomPlayer(room, playerId);
  if (!player) {
    return;
  }
  player.isConnected = isConnected;
  if (room.game !== null) {
    room.game = setPlayerConnected(room.game, playerId, isConnected);
  }
  if (room.spy?.game) {
    room.spy.game = setSpyPlayerConnected(room.spy.game, playerId, isConnected);
  }
  markConnectedChange(room, now);
  passHostIfNeeded(room, now);
}

// Lobby only: the player leaves for good. (Mid-game we just mark them offline,
// because their team is part of the game.)
export function removePlayer(room: Room, playerId: string, now: number): void {
  const remaining: RoomPlayer[] = [];
  for (const player of room.players) {
    if (player.id !== playerId) {
      remaining.push(player);
    }
  }
  room.players = remaining;
  markConnectedChange(room, now);
  passHostIfNeeded(room, now);
}

// In the lobby (and on the results screen) the host must be someone who is
// actually here, otherwise nobody could press Start or Rematch. Mid-game the
// server runs everything, so the host doesn't matter and we leave it alone.
export function passHostIfNeeded(room: Room, now: number): void {
  if (isRunning(room)) {
    return;
  }
  if (room.hostGraceUntil !== null && now < room.hostGraceUntil) {
    return;
  }
  const host = room.hostId === null ? undefined : findRoomPlayer(room, room.hostId);
  if (host && host.isConnected && !isBotSeat(room, host.id)) {
    return;
  }

  // Look for the next connected player after the old host, wrapping around.
  let startIndex = 0;
  if (host) {
    startIndex = room.players.indexOf(host) + 1;
  }
  for (let offset = 0; offset < room.players.length; offset++) {
    const candidate = room.players[(startIndex + offset) % room.players.length];
    if (candidate && candidate.isConnected && !isBotSeat(room, candidate.id)) {
      room.hostId = candidate.id;
      return;
    }
  }
  // Nobody is connected: no host until someone comes back.
  room.hostId = null;
}

function markConnectedChange(room: Room, now: number): void {
  if (countConnectedHumans(room) === 0) {
    if (room.emptySince === null) {
      room.emptySince = now;
    }
  } else {
    room.emptySince = null;
  }
}

export function toRoomSnapshot(room: Room): RoomSnapshot {
  const players: LobbyPlayer[] = [];
  for (const player of room.players) {
    players.push({
      id: player.id,
      name: player.name,
      isConnected: player.isConnected,
      isHost: player.id === room.hostId,
      isReady: player.isReady,
      avatar: player.avatar,
      ...(isBotSeat(room, player.id) ? { isBot: true } : {}),
    });
  }
  return {
    code: room.code,
    gameType: room.gameType,
    hostId: room.hostId,
    players,
    spectators: room.spectators.map((spectator) => ({ ...spectator })),
    chat: room.chat,
    settings: room.settings,
    // Always strip the pool. The RoomSnapshot type wouldn't accept the full state anyway.
    game: room.game === null ? null : toPublicState(room.game),
    results: room.results,
    customItemCount: room.customItems === null ? null : room.customItems.length,
    resultId: room.resultId,
    bestOf: room.bestOf,
    series: room.series,
    hasPin: room.pin !== null,
    // Only these two fields: botFill and the bot list stay on the server (isBot is on each player).
    publicRoom:
      room.publicRoom === null
        ? null
        : {
            mode: room.publicRoom.mode,
            startsAt: room.publicRoom.startsAt,
            kickVotes: room.publicRoom.kickVotes.votes.map((vote) => ({
              targetId: vote.targetId,
              voterIds: vote.voterIds,
              needed: votesNeeded(kickVoters(room, vote.targetId).length),
              expiresAt: vote.expiresAt,
            })),
          },
    spy:
      room.spy === null
        ? null
        : {
            settings: room.spy.settings,
            // Always the public view: no secret word, no unrevealed roles.
            game: room.spy.game === null ? null : toSpyPublicState(room.spy.game),
            scoreboard: room.spy.scoreboard,
            customWordCount: room.spy.customWords === null ? null : room.spy.customWords.length,
          },
  };
}

export function toRoomInfo(room: Room): RoomInfo {
  return {
    code: room.code,
    gameType: room.gameType,
    // Spy rooms have no category (it would be a hint): their placeholder is "spy".
    categorySlug: room.settings.categorySlug,
    phase: roomPhase(room),
    playerCount: room.players.length,
    maxPlayers: maxPlayers(room),
    joinable: !hasStarted(room) && room.players.length < maxPlayers(room),
    watchable: hasStarted(room) && room.spectators.length < MAX_SPECTATORS,
    requiresPin: room.pin !== null,
  };
}

// Emoji reactions: one per player per second, so nobody can flood the screen.
// Returns an error message, or null if the reaction may be sent (and records it).
export function recordReaction(room: Room, playerId: string, now: number): string | null {
  if (!findRoomPlayer(room, playerId)) {
    return "You're not in this room";
  }
  const last = room.lastReactionAt[playerId];
  if (last !== undefined && now - last < REACTION_COOLDOWN_MS) {
    return "Slow down! One reaction per second.";
  }
  room.lastReactionAt[playerId] = now;
  return null;
}

let nextChatId = 1;

// After a restore: new messages get ids after the saved ones.
export function bumpChatIds(chat: ChatMessage[]): void {
  for (const message of chat) {
    nextChatId = Math.max(nextChatId, message.id + 1);
  }
}

// Lobby chat. Returns an error message, or null once the message is added.
// Spy: players still in the game talk it over in the chat during the discussion.
function inSpyDiscussion(room: Room, playerId: string): boolean {
  const game = room.spy?.game ?? null;
  return game !== null && game.phase === "discussion" && game.players.some((player) => player.id === playerId && player.alive);
}

export function addChatMessage(room: Room, playerId: string, text: string, now: number): string | null {
  const player = findRoomPlayer(room, playerId);
  if (!player) {
    return "You're not in this room";
  }
  if (hasStarted(room) && !inSpyDiscussion(room, playerId)) {
    return room.spy?.game ? "Chat opens during the discussion" : "Chat is only open in the lobby";
  }
  const last = room.lastChatAt[playerId];
  if (last !== undefined && now - last < CHAT_COOLDOWN_MS) {
    return "Slow down! One message per second.";
  }
  room.lastChatAt[playerId] = now;
  room.chat = [...room.chat, { id: nextChatId++, playerId, playerName: player.name, text }].slice(-CHAT_HISTORY);
  return null;
}
