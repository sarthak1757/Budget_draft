import {
  applyAction,
  castVote,
  computeResults,
  createGame,
  decideBotMoveAt,
  endVoting,
  getCurrentPlayerId,
  isSeriesOver,
  peekNextItem,
  recordSeriesGame,
  startSeries,
  toPublicItem,
  toPublicState,
  type GameResults,
  type GameState,
  type Item,
  type NewPlayer,
  type PlayerAction,
  type PublicItem,
  type TurnActionPayload,
} from "@budget-draft/shared";
import { isBotSeat, seatSpectators, settingsForGame, toRoomSnapshot, type Room } from "../rooms/room";
import { logger } from "../logger";
import type { GameServer } from "./types";

export interface GameRunnerDeps {
  loadCategory: (categorySlug: string) => Promise<{ items: Item[]; roles: string[] } | null>;
  saveResult: (state: GameState, results: GameResults, roomCode: string) => Promise<string>; // the saved id
  now: () => number;
  // Called after every change to a room, so its snapshot can be saved.
  onRoomChange?: (room: Room) => void;
  // How long a Quick Play bot "thinks" before its move.
  botDelayMs?: () => number;
}

// Bots wait a moment before acting: instant moves feel robotic and are hard to follow.
export function humanishDelay(): number {
  return 700 + Math.random() * 600;
}

export type RunnerResult = { ok: true } | { ok: false; error: string };

interface RoomTimers {
  turn: NodeJS.Timeout | null;
  vote: NodeJS.Timeout | null;
  bot: NodeJS.Timeout | null; // a Quick Play bot's next move
}

// Runs online games: applies player actions with the shared engine, sends
// updates to everyone in the room, and owns the turn and vote timers.
// The server is the only place the real GameState lives; clients just get copies.
export class GameRunner {
  private timers = new Map<string, RoomTimers>();
  private broadcastListeners: ((room: Room) => void)[] = [];

  constructor(
    private readonly io: GameServer,
    private readonly deps: GameRunnerDeps,
  ) {}

  broadcastRoom(room: Room): void {
    this.io.to(room.code).emit("room:update", toRoomSnapshot(room));
    this.deps.onRoomChange?.(room);
    for (const listener of this.broadcastListeners) {
      listener(room);
    }
  }

  // Runs after every room broadcast (Spy sends each player's private view here).
  onBroadcast(listener: (room: Room) => void): void {
    this.broadcastListeners.push(listener);
  }

  // After a restore: start the turn or vote clock again.
  resumeTimers(room: Room): void {
    if (room.game !== null && room.game.phase !== "finished") {
      this.scheduleTimers(room);
    }
  }

  async startGame(room: Room): Promise<RunnerResult> {
    if (room.game !== null) {
      return { ok: false, error: "The game has already started" };
    }

    // Players who dropped out of the lobby don't get a seat.
    const seated: NewPlayer[] = [];
    for (const player of room.players) {
      if (player.isConnected) {
        seated.push({ id: player.id, name: player.name, isBot: isBotSeat(room, player.id), avatar: player.avatar });
      }
    }
    if (seated.length < 2) {
      return { ok: false, error: "You need at least 2 players to start" };
    }

    // A custom list has no roles, so Balanced team is switched off for it.
    const category =
      room.customItems !== null ? { items: room.customItems, roles: [] } : await this.deps.loadCategory(room.settings.categorySlug);
    if (category === null || category.items.length === 0) {
      return { ok: false, error: "That category has no items" };
    }
    // Something else may have started the game while we were loading items.
    if (room.game !== null) {
      return { ok: false, error: "The game has already started" };
    }

    room.players = room.players.filter((player) => player.isConnected);
    // Chat is for the lobby; nobody needs it during the game.
    room.chat = [];
    // Best of 3: the first game (or the first after a finished series) starts a new series.
    if (room.bestOf === 1) {
      room.series = null;
    } else if (room.series === null || isSeriesOver(room.series)) {
      room.series = startSeries(room.bestOf);
    }
    room.game = createGame({
      mode: "online",
      settings: settingsForGame(room),
      players: seated,
      items: category.items,
      roles: category.roles,
      now: this.deps.now(),
    });
    logger.info(
      {
        room: room.code,
        players: seated.length,
        category: room.settings.categorySlug,
        draftStyle: room.settings.draftStyle,
        series: room.series?.bestOf ?? 1,
      },
      "game started",
    );
    this.broadcastRoom(room);
    this.afterChange(room, 0);
    return { ok: true };
  }

  // Same room, same (connected) players, same settings, new shuffle.
  // If the new game can't start, the old results stay on screen.
  async rematch(room: Room): Promise<RunnerResult> {
    const oldGame = room.game;
    if (oldGame === null || oldGame.phase !== "finished") {
      return { ok: false, error: "You can only rematch after the game ends" };
    }
    const oldResults = room.results;
    const oldResultSaved = room.resultSaved;
    const oldResultId = room.resultId;
    const oldPlayers = room.players;
    const oldSpectators = room.spectators;
    // People who watched this game get a seat in the next one.
    room.players = [...room.players];
    seatSpectators(room);
    room.game = null;
    room.results = null;
    room.resultSaved = false;
    room.resultId = null;
    const result = await this.startGame(room);
    if (!result.ok) {
      room.game = oldGame;
      room.players = oldPlayers;
      room.spectators = oldSpectators;
      room.results = oldResults;
      room.resultSaved = oldResultSaved;
      room.resultId = oldResultId;
    }
    return result;
  }

  handleAction(room: Room, playerId: string, payload: TurnActionPayload): RunnerResult {
    const game = room.game;
    if (game === null) {
      return { ok: false, error: "The game hasn't started" };
    }
    // A click from an earlier round (e.g. a slow network) must not act on the new item.
    if (payload.roundNumber !== game.roundNumber) {
      return { ok: false, error: "That item is gone. Too slow!" };
    }
    const result = applyAction(game, toPlayerAction(payload, playerId), this.deps.now());
    if (!result.ok) {
      return result;
    }
    room.game = result.state;
    this.afterChange(room, game.roundNumber);
    return { ok: true };
  }

  // Peek power-up: the item goes back to this player only (in the socket ack).
  // Everyone else just gets a state where the peek is marked as used.
  handlePeek(room: Room, playerId: string, roundNumber: number): { ok: true; item: PublicItem } | { ok: false; error: string } {
    const game = room.game;
    if (game === null) {
      return { ok: false, error: "The game hasn't started" };
    }
    if (roundNumber !== game.roundNumber) {
      return { ok: false, error: "That item is gone. Too slow!" };
    }
    const result = peekNextItem(game, playerId);
    if (!result.ok) {
      return result;
    }
    room.game = result.state;
    this.afterChange(room, game.roundNumber);
    // Still drafting, so a mystery item's rating stays hidden even from the peeker.
    return { ok: true, item: toPublicItem(result.nextItem, true) };
  }

  handleVote(room: Room, voterId: string, targetId: string): RunnerResult {
    if (room.game === null) {
      return { ok: false, error: "The game hasn't started" };
    }
    const result = castVote(room.game, voterId, targetId, this.deps.now());
    if (!result.ok) {
      return result;
    }
    const previousRound = room.game.roundNumber;
    room.game = result.state;
    this.afterChange(room, previousRound);
    return { ok: true };
  }

  clearTimers(code: string): void {
    const timers = this.timers.get(code);
    if (timers) {
      if (timers.turn) clearTimeout(timers.turn);
      if (timers.vote) clearTimeout(timers.vote);
      if (timers.bot) clearTimeout(timers.bot);
    }
    this.timers.delete(code);
  }

  clearAllTimers(): void {
    for (const code of [...this.timers.keys()]) {
      this.clearTimers(code);
    }
  }

  // Called after every change to a room's game: tells clients and resets timers.
  private afterChange(room: Room, previousRound: number): void {
    const game = room.game;
    if (game === null) {
      return;
    }
    this.deps.onRoomChange?.(room);

    if (game.phase === "finished") {
      this.finish(room, game);
      return;
    }

    const publicState = toPublicState(game);
    // Send the public copy of the item, never game.currentItem: a mystery item's rating must stay hidden.
    if (publicState.currentItem !== null && game.roundNumber !== previousRound) {
      this.io.to(room.code).emit("item:reveal", { item: publicState.currentItem, state: publicState });
    } else {
      this.io.to(room.code).emit("game:state", publicState);
    }
    this.scheduleTimers(room);
  }

  private finish(room: Room, game: GameState): void {
    this.clearTimers(room.code);
    const results = computeResults(game);
    room.results = results;
    if (!room.resultSaved) {
      logger.info(
        { room: room.code, players: game.players.length, winners: results.statsWinnerIds.length, votingHeld: results.votingHeld },
        "game ended",
      );
    }
    this.io.to(room.code).emit("game:end", { state: toPublicState(game), results });

    // Count it and save it once, even if something calls finish twice.
    if (!room.resultSaved) {
      room.resultSaved = true;
      if (room.series !== null) {
        room.series = recordSeriesGame(room.series, game.players, results.statsWinnerIds);
        // The scoreboard (and the series winner) come with the room snapshot.
        this.broadcastRoom(room);
      }
      this.deps
        .saveResult(game, results, room.code)
        .then((resultId) => {
          // Only if these results are still on screen (no rematch since).
          if (room.results === results) {
            room.resultId = resultId;
            this.broadcastRoom(room);
          }
        })
        .catch((error: unknown) => {
          // The players already saw their results; a failed save only affects the leaderboard.
          logger.error({ err: error, room: room.code }, "Could not save the game result");
        });
    }
  }

  private scheduleTimers(room: Room): void {
    this.clearTimers(room.code);
    const game = room.game;
    if (game === null) {
      return;
    }
    const timers: RoomTimers = { turn: null, vote: null, bot: null };
    const now = this.deps.now();

    if (game.phase === "drafting" && game.turnDeadline !== null) {
      const deadline = game.turnDeadline;
      const playerId = getCurrentPlayerId(game);
      timers.turn = setTimeout(() => this.onTurnTimeout(room, deadline, playerId), Math.max(0, deadline - now));
    }
    if (game.phase === "voting" && game.voteDeadline !== null) {
      timers.vote = setTimeout(() => this.onVoteTimeout(room), Math.max(0, game.voteDeadline - now));
    }
    const botId = getCurrentPlayerId(game);
    if (botId !== null && game.players.some((player) => player.id === botId && player.isBot)) {
      const key = turnKey(game);
      timers.bot = setTimeout(() => this.playBot(room, key, botId), (this.deps.botDelayMs ?? humanishDelay)());
    }
    this.timers.set(room.code, timers);
  }

  // A seat changed hands (a bot took over): if it's that seat's turn, the bot plays it.
  wakeBots(room: Room): void {
    if (room.game !== null && room.game.phase !== "finished") {
      this.scheduleTimers(room);
    }
  }

  // Quick Play bots play the same medium bot as bot mode, through the same engine.
  private playBot(room: Room, expectedKey: string, botId: string): void {
    const game = room.game;
    // Only if it's still the same turn. (Someone going offline copies the state, but isn't a move.)
    if (game === null || turnKey(game) !== expectedKey || getCurrentPlayerId(game) !== botId) {
      return;
    }
    const move = decideBotMoveAt(game, botId, "medium");
    const result = applyAction(game, { ...move, playerId: botId }, this.deps.now());
    const next = result.ok ? result : applyAction(game, { type: "pass", playerId: botId, auto: true }, this.deps.now());
    if (next.ok) {
      room.game = next.state;
      this.afterChange(room, game.roundNumber);
    }
  }

  private onTurnTimeout(room: Room, deadline: number, playerId: string | null): void {
    const game = room.game;
    // Only act if nothing happened since this timer was set.
    if (game === null || playerId === null || game.turnDeadline !== deadline) {
      return;
    }
    const result = applyAction(game, { type: "pass", playerId, auto: true }, this.deps.now());
    if (result.ok) {
      room.game = result.state;
      this.afterChange(room, game.roundNumber);
    }
  }

  private onVoteTimeout(room: Room): void {
    if (room.game === null || room.game.phase !== "voting") {
      return;
    }
    const previousRound = room.game.roundNumber;
    room.game = endVoting(room.game);
    this.afterChange(room, previousRound);
  }
}

// Identifies one turn: the round, who's up, the clock and the auction so far.
function turnKey(game: GameState): string {
  return JSON.stringify([game.roundNumber, game.turnQueue, game.turnDeadline, game.auction]);
}

// The socket payload says what the player wants; the player id comes from
// the socket (never the payload), so it's added here.
function toPlayerAction(payload: TurnActionPayload, playerId: string): PlayerAction {
  if (payload.action === "bid") {
    return { type: "bid", playerId, amount: payload.amount };
  }
  return { type: payload.action, playerId };
}
