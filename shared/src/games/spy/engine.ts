import { shuffle } from "../budget-draft/shuffle";
import { findSpyCategory, SPY_CATEGORY_SLUGS } from "./categories";
import { CUSTOM_WORDS_NAME, CUSTOM_WORDS_SLUG } from "./customWords";
import type { SpyScoreboardEntry, SpySessionAwards } from "./types";
import {
  CLUE_MAX_LENGTH,
  CLUES_PER_VOTE_OPTIONS,
  GUESS_OPTION_COUNT,
  discussionMsFor,
  MAX_DISCUSSION_MINUTES,
  MIN_DISCUSSION_MINUTES,
  DEFAULT_SPY_SETTINGS,
  POINTS_CORRECT_VOTE,
  POINTS_SPY_GUESSED,
  POINTS_SPY_SURVIVED,
  SPY_MAX_PLAYERS,
  SPY_MIN_PLAYERS,
  maxSpiesFor,
  SPY_NO_IMPOSTER,
} from "./constants";
import { containsWord, isOneWord, sameWord } from "./words";
import type { SpyClocks, SpyGameState, SpyNewPlayer, SpyPlayer, SpySettings, SpyVoteResult, SpyWinner, SpyWordEntry } from "./types";

// Spy ("find the impostor"), as pure functions: each takes a state and returns
// a new one, so the server, pass-and-play and the tests all run the same rules.
// `random` and `now` are parameters so tests are repeatable.

export type SpyResult = { ok: true; state: SpyGameState } | { ok: false; error: string };

function fail(error: string): SpyResult {
  return { ok: false, error };
}

// ---- Setup ----

// Returns why these settings can't start a game with this many players, or null.
export function getSpySetupError(playerCount: number, settings: SpySettings): string | null {
  if (playerCount < SPY_MIN_PLAYERS) {
    return `Spy needs at least ${SPY_MIN_PLAYERS} players`;
  }
  if (playerCount > SPY_MAX_PLAYERS) {
    return `Spy takes at most ${SPY_MAX_PLAYERS} players`;
  }
  const maxSpies = maxSpiesFor(playerCount);
  // Chaos picks its own number of spies, so the setting doesn't matter then.
  if (!settings.chaos && (!Number.isInteger(settings.spyCount) || settings.spyCount < 1 || settings.spyCount > maxSpies)) {
    return maxSpies === 1 ? `${playerCount} players can only have 1 imposter` : `${playerCount} players can have 1–${maxSpies} imposters`;
  }
  if (!(CLUES_PER_VOTE_OPTIONS as readonly number[]).includes(settings.cluesPerVote)) {
    return "Clue rounds per vote must be 1, 2 or 3";
  }
  if (
    settings.discussionMinutes !== null &&
    (!Number.isInteger(settings.discussionMinutes) ||
      settings.discussionMinutes < MIN_DISCUSSION_MINUTES ||
      settings.discussionMinutes > MAX_DISCUSSION_MINUTES)
  ) {
    return `The discussion timer must be ${MIN_DISCUSSION_MINUTES}–${MAX_DISCUSSION_MINUTES} minutes`;
  }
  if (SPY_CATEGORY_SLUGS.every((slug) => settings.excludedPacks.includes(slug))) {
    return "Turn on at least one word pack";
  }
  return null;
}

// Settings saved by an older version (on a phone, or in a saved room) miss
// the newer fields: fill them in with the defaults, which play as before.
export function normalizeSpySettings(saved: Partial<SpySettings> | null | undefined): SpySettings {
  const settings: SpySettings = { ...DEFAULT_SPY_SETTINGS, ...saved };
  const discussion = settings.discussionMinutes;
  return {
    ...settings,
    discussionMinutes:
      discussion === null ? null : Math.min(MAX_DISCUSSION_MINUTES, Math.max(MIN_DISCUSSION_MINUTES, Math.round(discussion))),
    excludedPacks: (settings.excludedPacks ?? []).filter((slug) => SPY_CATEGORY_SLUGS.includes(slug)),
  };
}

// The session's dealt words after a game with `secret`. Kept whether or not
// No repeats is on, so turning it on mid-session counts earlier games too.
// Once every word in play has been dealt, the list starts over.
export function withUsedWord(used: readonly string[], secret: string, words: readonly SpyWordEntry[], settings: SpySettings): string[] {
  const next = [...used.filter((word) => !sameWord(word, secret)), secret];
  const allDealt = wordsInPlay(words, settings).every((entry) => next.some((word) => sameWord(word, entry.word)));
  return allDealt ? [] : next;
}

// The words a game can be dealt from: those in the packs the host left on.
export function wordsInPlay(words: readonly SpyWordEntry[], settings: SpySettings): SpyWordEntry[] {
  return words.filter((entry) => !settings.excludedPacks.includes(entry.categorySlug));
}

function pick<T>(items: readonly T[], random: () => number): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) {
    throw new Error("pick() from an empty list");
  }
  return item;
}

// The undercover word: one of the secret's similar words (one that isn't the
// secret itself). Custom words have none: another word from the list stands in.
function undercoverWordFor(entry: SpyWordEntry, pool: readonly SpyWordEntry[], random: () => number): string {
  const similar = entry.similar.filter((word) => !sameWord(word, entry.word));
  if (similar.length > 0) {
    return pick(similar, random);
  }
  const others = pool.filter((other) => !sameWord(other.word, entry.word)).map((other) => other.word);
  return others.length > 0 ? pick(others, random) : entry.word;
}

function packName(slug: string): string {
  return slug === CUSTOM_WORDS_SLUG ? CUSTOM_WORDS_NAME : (findSpyCategory(slug)?.name ?? slug);
}

export interface NewSpyGame {
  players: SpyNewPlayer[]; // seat order
  settings: SpySettings;
  words: SpyWordEntry[]; // every word from every pack (the host's packs are picked here)
  clocks: SpyClocks | null;
  now: number;
  random?: () => number;
  usedWords?: readonly string[]; // words dealt earlier this session (see withUsedWord)
}

// Deals a new game: picks the word, the spies and who starts.
export function createSpyGame(input: NewSpyGame): SpyGameState {
  const random = input.random ?? Math.random;
  const error = getSpySetupError(input.players.length, input.settings);
  if (error !== null) {
    throw new Error(error);
  }
  // Only the packs that are on: for the secret, and for the guess options too
  // (a word from a pack that's off would be an option the spy could rule out).
  const pool = wordsInPlay(input.words, input.settings);
  if (pool.length === 0) {
    throw new Error("There are no words in the packs that are on");
  }
  // No repeats: skip words dealt earlier this session (withUsedWord starts
  // the list over once every word in play has been dealt).
  const used = input.settings.noRepeats ? (input.usedWords ?? []) : [];
  const fresh = pool.filter((candidate) => !used.some((word) => sameWord(word, candidate.word)));
  const entry = pick(fresh.length > 0 ? fresh : pool, random);
  if (input.players.some((player) => player.id === SPY_NO_IMPOSTER)) {
    throw new Error(`A player can't be called "${SPY_NO_IMPOSTER}"`);
  }
  // Chaos: any number of spies from none up to the most allowed, all equally likely.
  const spyCount = input.settings.chaos ? Math.floor(random() * (maxSpiesFor(input.players.length) + 1)) : input.settings.spyCount;
  const spyIds = new Set(
    shuffle(input.players, random)
      .slice(0, spyCount)
      .map((player) => player.id),
  );
  const undercoverWord = input.settings.undercover ? undercoverWordFor(entry, pool, random) : null;

  const players: SpyPlayer[] = input.players.map((player) => {
    const isSpy = spyIds.has(player.id);
    return {
      ...player,
      role: isSpy ? "spy" : "citizen",
      word: isSpy ? undercoverWord : entry.word,
      alive: true,
      isConnected: true,
    };
  });
  const starter = pick(players, random);
  const scores: Record<string, number> = {};
  for (const player of players) {
    scores[player.id] = 0;
  }

  const state: SpyGameState = {
    phase: "clues",
    // Speed Round: one clue round before each vote, whatever the setting says.
    settings: input.settings.speedRound ? { ...input.settings, cluesPerVote: 1 } : input.settings,
    categorySlug: entry.categorySlug,
    categoryName: packName(entry.categorySlug),
    secretWord: entry.word,
    // Undercover spies get a word instead (a hint would tell them they're the spy).
    hint: input.settings.imposterHint && !input.settings.undercover ? entry.hint : null,
    guessOptions: buildGuessOptions(entry, pool, random),
    players,
    round: 1,
    lap: 1,
    starterId: starter.id,
    turnOrder: [],
    turnIndex: 0,
    clues: [],
    votes: {},
    voteResults: [],
    guess: null,
    emergency: null,
    winner: null,
    scores,
    clocks: input.clocks,
    deadline: null,
  };
  return withDeadline({ ...state, turnOrder: turnOrderFrom(state, starter.id) }, input.now);
}

// Alive players, going round the table from `startId` (or the next alive player after it).
function turnOrderFrom(state: SpyGameState, startId: string): string[] {
  const seats = state.players;
  const start = Math.max(
    0,
    seats.findIndex((player) => player.id === startId),
  );
  const order: string[] = [];
  for (let offset = 0; offset < seats.length; offset++) {
    const player = seats[(start + offset) % seats.length];
    if (player && player.alive) {
      order.push(player.id);
    }
  }
  return order;
}

// Sets the deadline for the phase the game is now in (online only, except
// the discussion, which is timed everywhere).
function withDeadline(state: SpyGameState, now: number): SpyGameState {
  if (state.phase === "discussion") {
    const ms = discussionMsFor(state.settings);
    return { ...state, deadline: ms === null ? null : now + ms };
  }
  if (state.clocks === null || state.phase === "finished") {
    return { ...state, deadline: null };
  }
  const ms = state.phase === "clues" ? state.clocks.clueMs : state.phase === "voting" ? state.clocks.voteMs : state.clocks.guessMs;
  return { ...state, deadline: now + ms };
}

// ---- Queries ----

export function getSpyPlayer(state: SpyGameState, playerId: string): SpyPlayer | undefined {
  return state.players.find((player) => player.id === playerId);
}

export function getCurrentClueGiver(state: SpyGameState): string | null {
  if (state.phase !== "clues") {
    return null;
  }
  return state.turnOrder[state.turnIndex] ?? null;
}

export function alivePlayers(state: SpyGameState): SpyPlayer[] {
  return state.players.filter((player) => player.alive);
}

function countAlive(state: SpyGameState): { spies: number; citizens: number } {
  let spies = 0;
  let citizens = 0;
  for (const player of alivePlayers(state)) {
    if (player.role === "spy") {
      spies += 1;
    } else {
      citizens += 1;
    }
  }
  return { spies, citizens };
}

// ---- Clues ----

// Returns why this clue isn't allowed, or null. `ownWord` is the word this
// player was given: a clue may not contain it. A spy has no word, so nothing
// they type can be rejected for "containing the word" (that would leak it).
export function getClueError(text: string, ownWord: string | null): string | null {
  const clue = text.trim();
  if (clue.length === 0) {
    return "Type a clue first";
  }
  if (clue.length > CLUE_MAX_LENGTH) {
    return `Clues are at most ${CLUE_MAX_LENGTH} characters`;
  }
  if (!isOneWord(clue)) {
    return "One word only: letters and numbers, no spaces";
  }
  if (ownWord !== null && containsWord(clue, ownWord)) {
    return "Your clue can't contain the secret word";
  }
  return null;
}

export function submitClue(state: SpyGameState, playerId: string, text: string, now: number): SpyResult {
  if (state.phase !== "clues") {
    return fail("It's not time for clues");
  }
  if (getCurrentClueGiver(state) !== playerId) {
    return fail("It's not your turn");
  }
  const player = getSpyPlayer(state, playerId);
  if (!player) {
    return fail("You're not in this game");
  }
  const error = getClueError(text, player.word);
  if (error !== null) {
    return fail(error);
  }
  return { ok: true, state: advanceClue(state, { playerId, text: text.trim(), round: state.round }, now) };
}

// Pass-and-play (clues said out loud) and online timeouts: move on without a written clue.
export function skipClue(state: SpyGameState, now: number): SpyGameState {
  const playerId = getCurrentClueGiver(state);
  if (playerId === null) {
    return state;
  }
  return advanceClue(state, { playerId, text: null, round: state.round }, now);
}

function advanceClue(state: SpyGameState, clue: SpyGameState["clues"][number], now: number): SpyGameState {
  const clues = [...state.clues, clue];
  const nextIndex = state.turnIndex + 1;
  if (nextIndex < state.turnOrder.length) {
    return withDeadline({ ...state, clues, turnIndex: nextIndex }, now);
  }
  if (state.lap < state.settings.cluesPerVote) {
    return withDeadline({ ...state, clues, turnIndex: 0, lap: state.lap + 1 }, now);
  }
  return toDiscussionOrVote({ ...state, clues }, now);
}

// After the clues: a timed discussion if it's on, else straight to the vote.
function toDiscussionOrVote(state: SpyGameState, now: number): SpyGameState {
  const phase = discussionMsFor(state.settings) === null ? "voting" : "discussion";
  return withDeadline({ ...state, phase, votes: {} }, now);
}

// ---- Emergency meeting ----

export function getEmergencyError(state: SpyGameState, playerId: string): string | null {
  if (!state.settings.emergencyMeeting) {
    return "Emergency meetings are off in this game";
  }
  if ((state.emergency ?? null) !== null) {
    return "The emergency meeting has already been called";
  }
  if (state.phase !== "clues") {
    return "Call it while the clues are going round";
  }
  const player = getSpyPlayer(state, playerId);
  if (!player || !player.alive) {
    return "Only players still in the game can call it";
  }
  if (!state.clues.some((clue) => clue.round === state.round)) {
    return "Wait for the first clue of the round";
  }
  return null;
}

// Once per game: stop the clues and go to the discussion (if it's on) or the vote now.
export function callEmergency(state: SpyGameState, playerId: string, now: number): SpyResult {
  const error = getEmergencyError(state, playerId);
  if (error !== null) {
    return fail(error);
  }
  return { ok: true, state: toDiscussionOrVote({ ...state, emergency: { playerId, round: state.round } }, now) };
}

// ---- Discussion ----

// The discussion ends (its time ran out, or the host started the vote early).
export function endDiscussion(state: SpyGameState, now: number): SpyGameState {
  if (state.phase !== "discussion") {
    return state;
  }
  return withDeadline({ ...state, phase: "voting", votes: {} }, now);
}

// ---- Voting ----

export function getVoteError(state: SpyGameState, voterId: string, targetId: string): string | null {
  if (state.phase !== "voting") {
    return "It's not time to vote";
  }
  const voter = getSpyPlayer(state, voterId);
  if (!voter || !voter.alive) {
    return "Only players still in the game can vote";
  }
  if (state.votes[voterId] !== undefined) {
    return "You've already voted";
  }
  if (voterId === targetId) {
    return "You can't vote for yourself";
  }
  if (targetId === SPY_NO_IMPOSTER) {
    return state.settings.chaos ? null : "Vote for someone still in the game";
  }
  const target = getSpyPlayer(state, targetId);
  if (!target || !target.alive) {
    return "Vote for someone still in the game";
  }
  return null;
}

export function castSpyVote(state: SpyGameState, voterId: string, targetId: string, now: number): SpyResult {
  const error = getVoteError(state, voterId, targetId);
  if (error !== null) {
    return fail(error);
  }
  const next = { ...state, votes: { ...state.votes, [voterId]: targetId } };
  const everyoneVoted = alivePlayers(next).every((player) => next.votes[player.id] !== undefined);
  return { ok: true, state: everyoneVoted ? resolveVote(next, now) : next };
}

// The vote timer ran out: whoever hasn't voted doesn't count.
export function closeVoting(state: SpyGameState, now: number): SpyGameState {
  if (state.phase !== "voting") {
    return state;
  }
  return resolveVote(state, now);
}

function addPoints(scores: Record<string, number>, playerId: string, points: number): void {
  scores[playerId] = (scores[playerId] ?? 0) + points;
}

// Counts the votes. The single most-voted player is out; a tie (or no votes) means nobody is.
function resolveVote(state: SpyGameState, now: number): SpyGameState {
  const tally: Record<string, number> = {};
  for (const target of Object.values(state.votes)) {
    tally[target] = (tally[target] ?? 0) + 1;
  }
  let top = 0;
  let leaders: string[] = [];
  for (const [playerId, count] of Object.entries(tally)) {
    if (count > top) {
      top = count;
      leaders = [playerId];
    } else if (count === top) {
      leaders.push(playerId);
    }
  }
  const winnerId = leaders.length === 1 ? (leaders[0] ?? null) : null;
  // Chaos: "No imposter" can top the vote, which ends the game (see below).
  const noImposter = winnerId === SPY_NO_IMPOSTER;
  const eliminated = winnerId === null || noImposter ? undefined : getSpyPlayer(state, winnerId);
  const hadSpies = state.players.some((player) => player.role === "spy");

  const votes: Record<string, string | null> = {};
  for (const player of alivePlayers(state)) {
    votes[player.id] = state.votes[player.id] ?? null;
  }
  const result: SpyVoteResult = {
    round: state.round,
    votes,
    tally,
    eliminatedId: eliminated?.id ?? null,
    eliminatedRole: eliminated?.role ?? null,
    noImposter,
  };

  // Scores: +1 to each citizen who voted for a spy (or, with no spies at all,
  // for "No imposter"), +2 to each spy still in afterwards.
  const scores = { ...state.scores };
  for (const [voterId, targetId] of Object.entries(state.votes)) {
    const voter = getSpyPlayer(state, voterId);
    const target = getSpyPlayer(state, targetId);
    const right = targetId === SPY_NO_IMPOSTER ? !hadSpies : target?.role === "spy";
    if (voter?.role === "citizen" && right) {
      addPoints(scores, voterId, POINTS_CORRECT_VOTE);
    }
  }
  const players = state.players.map((player) => (player.id === eliminated?.id ? { ...player, alive: false } : player));
  for (const player of players) {
    if (player.role === "spy" && player.alive) {
      addPoints(scores, player.id, POINTS_SPY_SURVIVED);
    }
  }

  const next: SpyGameState = { ...state, players, scores, votes: {}, voteResults: [...state.voteResults, result] };

  // "No imposter" wins the vote: right if there really are none, and a win
  // for the spies if there are.
  if (noImposter) {
    return finish(next, countAlive(next).spies === 0 ? "citizens" : "spies");
  }
  if (eliminated?.role === "spy") {
    return withDeadline(
      { ...next, phase: "guess", guess: { playerId: eliminated.id, options: state.guessOptions, guessed: null, correct: null } },
      now,
    );
  }
  // Chaos with no spies at all: voting out a citizen means nobody wins.
  if (!hadSpies) {
    return eliminated ? finish(next, "nobody") : startNextRound(next, now);
  }
  return afterElimination(next, now);
}

// ---- The eliminated spy's guess ----

// The 8 options: the real word and 7 others, each from a different category
// (never the secret's own), so the options don't point at the category. Words
// similar to the secret (an Undercover spy's word among them) are left out.
export function buildGuessOptions(secret: SpyWordEntry, allWords: readonly SpyWordEntry[], random: () => number = Math.random): string[] {
  const options: string[] = [secret.word];
  const taken = (word: string) => options.some((option) => sameWord(option, word));
  const near = (word: string) => secret.similar.some((similar) => sameWord(similar, word));
  const candidates = shuffle(
    allWords.filter((entry) => !taken(entry.word) && !near(entry.word)),
    random,
  );
  const otherCategories = candidates.filter((entry) => entry.categorySlug !== secret.categorySlug);
  const usedCategories = new Set<string>();
  for (const entry of otherCategories) {
    if (options.length < GUESS_OPTION_COUNT && !usedCategories.has(entry.categorySlug) && !taken(entry.word)) {
      usedCategories.add(entry.categorySlug);
      options.push(entry.word);
    }
  }
  // Only with very few categories (tests, an almost empty database): fill up
  // from other categories, then from anywhere.
  for (const entry of [...otherCategories, ...candidates]) {
    if (options.length < GUESS_OPTION_COUNT && !taken(entry.word)) {
      options.push(entry.word);
    }
  }
  return shuffle(options, random);
}

export function submitGuess(state: SpyGameState, playerId: string, word: string, now: number): SpyResult {
  if (state.phase !== "guess" || state.guess === null) {
    return fail("There's no guess to make");
  }
  if (state.guess.playerId !== playerId) {
    return fail("Only the imposter who was voted out can guess");
  }
  if (!state.guess.options.some((option) => option === word)) {
    return fail("Pick one of the options");
  }
  return { ok: true, state: finishGuess(state, word, now) };
}

// The guess timer ran out: it counts as a wrong guess.
export function skipGuess(state: SpyGameState, now: number): SpyGameState {
  if (state.phase !== "guess") {
    return state;
  }
  return finishGuess(state, null, now);
}

function finishGuess(state: SpyGameState, word: string | null, now: number): SpyGameState {
  const guess = state.guess;
  if (guess === null) {
    return state;
  }
  const correct = word !== null && sameWord(word, state.secretWord);
  const next: SpyGameState = { ...state, guess: { ...guess, guessed: word, correct } };
  if (correct) {
    const scores = { ...state.scores };
    addPoints(scores, guess.playerId, POINTS_SPY_GUESSED);
    return finish({ ...next, scores }, "spies");
  }
  return afterElimination(next, now);
}

// ---- Winning and the next round ----

function finish(state: SpyGameState, winner: SpyWinner): SpyGameState {
  return { ...state, phase: "finished", winner, deadline: null };
}

// Citizens win when every spy is out. Spies win once they're as many as the citizens.
function afterElimination(state: SpyGameState, now: number): SpyGameState {
  const { spies, citizens } = countAlive(state);
  if (spies === 0) {
    return finish(state, "citizens");
  }
  if (spies >= citizens) {
    return finish(state, "spies");
  }
  return startNextRound(state, now);
}

// The next round starts with the next alive player round the table.
function startNextRound(state: SpyGameState, now: number): SpyGameState {
  const seats = state.players;
  const lastStarter = state.turnOrder[0] ?? state.starterId;
  const lastIndex = seats.findIndex((player) => player.id === lastStarter);
  let nextStarter = lastStarter;
  for (let offset = 1; offset <= seats.length; offset++) {
    const player = seats[(lastIndex + offset) % seats.length];
    if (player && player.alive) {
      nextStarter = player.id;
      break;
    }
  }
  const next: SpyGameState = { ...state, phase: "clues", round: state.round + 1, lap: 1, turnIndex: 0, guess: null };
  return withDeadline({ ...next, turnOrder: turnOrderFrom(next, nextStarter) }, now);
}

// ---- Connection and timers ----

export function setSpyPlayerConnected(state: SpyGameState, playerId: string, isConnected: boolean): SpyGameState {
  return {
    ...state,
    players: state.players.map((player) => (player.id === playerId ? { ...player, isConnected } : player)),
  };
}

// The clock ran out on whatever the game was waiting for.
export function applySpyTimeout(state: SpyGameState, now: number): SpyGameState {
  if (state.phase === "clues") {
    return skipClue(state, now);
  }
  if (state.phase === "discussion") {
    return endDiscussion(state, now);
  }
  if (state.phase === "voting") {
    return closeVoting(state, now);
  }
  if (state.phase === "guess") {
    return skipGuess(state, now);
  }
  return state;
}

// ---- Session scoreboard (across rematches) ----

// A saved entry from before the session stats: the missing counts are 0.
export function normalizeScoreboardEntry(
  entry: Partial<SpyScoreboardEntry> & Pick<SpyScoreboardEntry, "playerId" | "name">,
): SpyScoreboardEntry {
  return {
    playerId: entry.playerId,
    name: entry.name,
    points: entry.points ?? 0,
    games: entry.games ?? 0,
    imposterGames: entry.imposterGames ?? 0,
    imposterWins: entry.imposterWins ?? 0,
    correctVotes: entry.correctVotes ?? 0,
    votesReceived: entry.votesReceived ?? 0,
  };
}

export function addToSpyScoreboard(board: readonly SpyScoreboardEntry[], state: SpyGameState): SpyScoreboardEntry[] {
  const hadSpies = state.players.some((player) => player.role === "spy");
  const next = board.map(normalizeScoreboardEntry);
  for (const player of state.players) {
    let entry = next.find((existing) => existing.playerId === player.id);
    if (!entry) {
      entry = normalizeScoreboardEntry({ playerId: player.id, name: player.name });
      next.push(entry);
    }
    entry.name = player.name;
    entry.points += state.scores[player.id] ?? 0;
    entry.games += 1;
    if (player.role === "spy") {
      entry.imposterGames += 1;
      if (state.winner === "spies") {
        entry.imposterWins += 1;
      }
    }
    for (const result of state.voteResults) {
      const target = result.votes[player.id] ?? null;
      const targetRole = target === null ? null : getSpyPlayer(state, target)?.role;
      const right = target === SPY_NO_IMPOSTER ? !hadSpies : targetRole === "spy";
      if (player.role === "citizen" && right) {
        entry.correctVotes += 1;
      }
      entry.votesReceived += Object.values(result.votes).filter((voted) => voted === player.id).length;
    }
  }
  return next.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}

// The session's awards. Each goes to whoever leads that stat (ties: more
// points, then the name), and to nobody while the stat is still 0.
export function spySessionAwards(board: readonly SpyScoreboardEntry[]): SpySessionAwards {
  const leader = (stat: (entry: SpyScoreboardEntry) => number): SpyScoreboardEntry | null => {
    const ranked = board
      .map(normalizeScoreboardEntry)
      .filter((entry) => stat(entry) > 0)
      .sort((a, b) => stat(b) - stat(a) || b.points - a.points || a.name.localeCompare(b.name));
    return ranked[0] ?? null;
  };
  return {
    bestImposter: leader((entry) => entry.imposterWins),
    bestDetective: leader((entry) => entry.correctVotes),
    mostSuspected: leader((entry) => entry.votesReceived),
  };
}
