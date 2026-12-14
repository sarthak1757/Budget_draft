import {
  addToSpyScoreboard,
  callEmergency,
  customWordEntries,
  endDiscussion,
  applySpyTimeout,
  castSpyVote,
  createSpyGame,
  getSpySetupError,
  DEFAULT_SPY_SETTINGS,
  spyClocksFor,
  submitClue,
  submitGuess,
  toSpyPrivateView,
  type OnlineTimers,
  type SpyClocks,
  type SpyGameState,
  type SpyResult,
  type SpyWordEntry,
  withUsedWord,
  wordsInPlay,
} from "@budget-draft/shared";
import { logger } from "../../logger";
import { seatSpectators, type Room } from "../../rooms/room";
import type { PlayerConnections } from "../../sockets/context";
import type { GameServer } from "../../sockets/types";
import { humanishDelay } from "../../sockets/gameRunner";
import { nextSpyBotAction, playSpyBot } from "./spyBots";

export interface SpyRunnerDeps {
  // Every word from every category: the secret word can be any of them.
  loadWords: () => Promise<SpyWordEntry[]>;
  now: () => number;
  connections: PlayerConnections;
  // Sends the room's public snapshot to everyone (and saves it). Spy's private
  // views go out separately, through sendPrivateViews.
  broadcastRoom: (room: Room) => void;
  // How long a Quick Play bot "thinks" before its move.
  botDelayMs?: () => number;
}

export type SpyRunnerResult = { ok: true } | { ok: false; error: string };

// Runs online Spy games. The full game (the secret word, everyone's role)
// stays here; everyone gets the public state in the room snapshot, and each
// player gets their own word or role in "spy:private", sent only to their sockets.
export class SpyRunner {
  private timers = new Map<string, NodeJS.Timeout>();
  private botTimers = new Map<string, NodeJS.Timeout>();
  // The words in play per room, for the bots' clues and guesses. Memory only:
  // after a restart they're loaded again the first time a bot needs them.
  private botWords = new Map<string, SpyWordEntry[]>();

  constructor(
    private readonly io: GameServer,
    private readonly deps: SpyRunnerDeps,
  ) {}

  // Each player's own view, to that player's sockets only. Spectators get nothing.
  // Called after every broadcast of a Spy room, so a reconnecting player gets theirs too.
  sendPrivateViews(room: Room): void {
    const game = room.spy?.game ?? null;
    for (const player of room.players) {
      const view = game === null ? null : toSpyPrivateView(game, player.id);
      for (const socketId of this.deps.connections.socketsOf(player.id)) {
        this.io.to(socketId).emit("spy:private", view);
      }
    }
  }

  async startGame(room: Room): Promise<SpyRunnerResult> {
    const spy = room.spy;
    if (spy === null) {
      return { ok: false, error: "This isn't a Spy room" };
    }
    if (spy.game !== null) {
      return { ok: false, error: "The game has already started" };
    }
    const seated = room.players.filter((player) => player.isConnected);
    const setupError = getSpySetupError(seated.length, spy.settings);
    if (setupError !== null) {
      return { ok: false, error: setupError };
    }
    // The host's own list, or every word from the database (packs are picked in the engine).
    const words = spy.customWords !== null ? customWordEntries(spy.customWords) : await this.deps.loadWords();
    if (words.length === 0) {
      return { ok: false, error: "There are no Spy words yet" };
    }
    // Something else may have started the game while we were loading words.
    if (spy.game !== null) {
      return { ok: false, error: "The game has already started" };
    }

    room.players = seated;
    room.chat = [];
    spy.game = createSpyGame({
      players: seated.map((player) => ({ id: player.id, name: player.name, avatar: player.avatar })),
      settings: spy.settings,
      words,
      clocks: this.clocksFor(room),
      now: this.deps.now(),
      usedWords: spy.usedWords,
    });
    spy.usedWords = withUsedWord(spy.usedWords, spy.game.secretWord, words, spy.settings);
    if (room.publicRoom !== null) {
      this.botWords.set(room.code, spy.customWords !== null ? words : wordsInPlay(words, spy.settings));
    }
    logger.info(
      {
        room: room.code,
        players: seated.length,
        spies: spy.settings.spyCount,
        undercover: spy.settings.undercover,
        customWords: spy.customWords?.length ?? null,
      },
      "spy game started",
    );
    this.afterChange(room);
    return { ok: true };
  }

  // Same room, same scoreboard, a new word and new spies. Spectators get a seat.
  async rematch(room: Room): Promise<SpyRunnerResult> {
    const spy = room.spy;
    const oldGame = spy?.game ?? null;
    if (spy === null || oldGame === null || oldGame.phase !== "finished") {
      return { ok: false, error: "You can only rematch after the game ends" };
    }
    const oldPlayers = room.players;
    const oldSpectators = room.spectators;
    room.players = [...room.players];
    seatSpectators(room);
    spy.game = null;
    const result = await this.startGame(room);
    if (!result.ok) {
      spy.game = oldGame;
      room.players = oldPlayers;
      room.spectators = oldSpectators;
    }
    return result;
  }

  handleClue(room: Room, playerId: string, text: string): SpyRunnerResult {
    return this.apply(room, (game) => submitClue(game, playerId, text, this.deps.now()));
  }

  handleVote(room: Room, playerId: string, targetId: string): SpyRunnerResult {
    return this.apply(room, (game) => castSpyVote(game, playerId, targetId, this.deps.now()));
  }

  handleEmergency(room: Room, playerId: string): SpyRunnerResult {
    return this.apply(room, (game) => callEmergency(game, playerId, this.deps.now()));
  }

  handleEndDiscussion(room: Room): SpyRunnerResult {
    return this.apply(room, (game) =>
      game.phase === "discussion"
        ? { ok: true, state: endDiscussion(game, this.deps.now()) }
        : { ok: false, error: "There's no discussion to end" },
    );
  }

  handleGuess(room: Room, playerId: string, word: string): SpyRunnerResult {
    return this.apply(room, (game) => submitGuess(game, playerId, word, this.deps.now()));
  }

  // After a restore: start the clock again.
  resumeTimers(room: Room): void {
    this.schedule(room);
    this.scheduleBot(room);
  }

  clearTimers(code: string): void {
    const timer = this.timers.get(code);
    if (timer) {
      clearTimeout(timer);
    }
    this.timers.delete(code);
    this.clearBotTimer(code);
  }

  // The room is gone for good.
  forgetRoom(code: string): void {
    this.clearTimers(code);
    this.botWords.delete(code);
  }

  clearAllTimers(): void {
    for (const code of new Set([...this.timers.keys(), ...this.botTimers.keys()])) {
      this.clearTimers(code);
    }
  }

  // A seat changed hands (a bot took over), or a player came or went: a bot may have something to do.
  wakeBots(room: Room): void {
    this.scheduleBot(room);
  }

  private clearBotTimer(code: string): void {
    const timer = this.botTimers.get(code);
    if (timer) {
      clearTimeout(timer);
    }
    this.botTimers.delete(code);
  }

  private scheduleBot(room: Room): void {
    this.clearBotTimer(room.code);
    const game = room.spy?.game ?? null;
    const botIds = room.publicRoom?.botIds ?? [];
    if (game === null || botIds.length === 0 || nextSpyBotAction(game, botIds) === null) {
      return;
    }
    const timer = setTimeout(
      () => {
        this.playBot(room).catch((error: unknown) => logger.error({ err: error, room: room.code }, "Spy bot move failed"));
      },
      (this.deps.botDelayMs ?? humanishDelay)(),
    );
    this.botTimers.set(room.code, timer);
  }

  // Works out the move on the state as it is now, so a change in between can't make it stale.
  private async playBot(room: Room): Promise<void> {
    this.botTimers.delete(room.code);
    const spy = room.spy;
    if (spy === null || spy.game === null || room.publicRoom === null) {
      return;
    }
    let words = this.botWords.get(room.code);
    if (words === undefined) {
      words = wordsInPlay(await this.deps.loadWords(), spy.settings);
      this.botWords.set(room.code, words);
    }
    const game = spy.game;
    if (game === null) {
      return;
    }
    const action = nextSpyBotAction(game, room.publicRoom.botIds);
    if (action === null) {
      return;
    }
    spy.game = playSpyBot(game, action, { words, difficulty: "medium", random: Math.random }, this.deps.now());
    this.afterChange(room);
  }

  private apply(room: Room, change: (game: SpyGameState) => SpyResult): SpyRunnerResult {
    const game = room.spy?.game ?? null;
    if (game === null || room.spy === null) {
      return { ok: false, error: "The game hasn't started" };
    }
    const result = change(game);
    if (!result.ok) {
      return result;
    }
    room.spy.game = result.state;
    this.afterChange(room);
    return { ok: true };
  }

  private afterChange(room: Room): void {
    const spy = room.spy;
    const game = spy?.game ?? null;
    if (spy === null || game === null) {
      return;
    }
    if (game.phase === "finished") {
      this.clearTimers(room.code);
      spy.scoreboard = addToSpyScoreboard(spy.scoreboard, game);
      logger.info({ room: room.code, winner: game.winner, rounds: game.round }, "spy game ended");
    } else {
      this.schedule(room);
      this.scheduleBot(room);
    }
    this.deps.broadcastRoom(room);
  }

  private schedule(room: Room): void {
    this.clearTimers(room.code);
    const game = room.spy?.game ?? null;
    if (game === null || game.deadline === null || game.phase === "finished") {
      return;
    }
    const deadline = game.deadline;
    const timer = setTimeout(() => this.onTimeout(room, deadline), Math.max(0, deadline - this.deps.now()));
    this.timers.set(room.code, timer);
  }

  private onTimeout(room: Room, deadline: number): void {
    const spy = room.spy;
    const game = spy?.game ?? null;
    // Only act if nothing happened since this timer was set.
    if (spy === null || game === null || game.deadline !== deadline) {
      return;
    }
    spy.game = applySpyTimeout(game, this.deps.now());
    this.afterChange(room);
  }

  // The host's clue timer; tests use the room's short timer override instead.
  // Speed Round's timers are part of its rules, so they always apply.
  private clocksFor(room: Room): SpyClocks {
    const settings = room.spy?.settings ?? DEFAULT_SPY_SETTINGS;
    const override: OnlineTimers | null = room.timerOverride;
    if (override !== null && !settings.speedRound) {
      return { clueMs: override.turnSeconds * 1000, voteMs: override.voteSeconds * 1000, guessMs: override.turnSeconds * 1000 };
    }
    return spyClocksFor(settings);
  }
}
