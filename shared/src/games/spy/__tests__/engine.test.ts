import { describe, expect, it } from "vitest";
import { createSeededRandom } from "../../budget-draft/seededRandom";
import {
  DEFAULT_SPY_SETTINGS,
  maxSpiesFor,
  POINTS_CORRECT_VOTE,
  POINTS_SPY_GUESSED,
  POINTS_SPY_SURVIVED,
  SPEED_ROUND,
  SPY_NO_IMPOSTER,
  spyClocksFor,
  spyTimers,
} from "../constants";
import {
  addToSpyScoreboard,
  applySpyTimeout,
  buildGuessOptions,
  callEmergency,
  castSpyVote,
  createSpyGame,
  endDiscussion,
  getClueError,
  getCurrentClueGiver,
  getSpySetupError,
  normalizeScoreboardEntry,
  normalizeSpySettings,
  skipClue,
  submitClue,
  spySessionAwards,
  submitGuess,
  type SpyResult,
  withUsedWord,
  wordsInPlay,
} from "../engine";
import { SPY_CATEGORY_SLUGS } from "../categories";
import { toSpyPublicState } from "../views";
import type { SpyGameState, SpyScoreboardEntry, SpySettings, SpyWordEntry } from "../types";

const WORDS: SpyWordEntry[] = [
  { word: "Mango", categorySlug: "fruits", similar: ["Papaya", "Peach", "Apricot"], clues: [], hint: null },
  { word: "Banana", categorySlug: "fruits", similar: ["Plantain", "Mango", "Papaya"], clues: [], hint: null },
  { word: "Apple", categorySlug: "fruits", similar: ["Pear", "Guava", "Peach"], clues: [], hint: null },
  { word: "Grapes", categorySlug: "fruits", similar: ["Berries", "Cherry", "Olive"], clues: [], hint: null },
  { word: "Watermelon", categorySlug: "fruits", similar: ["Muskmelon", "Cucumber", "Pumpkin"], clues: [], hint: null },
  { word: "Orange", categorySlug: "fruits", similar: ["Lemon", "Tangerine", "Grapefruit"], clues: [], hint: null },
  { word: "Kiwi", categorySlug: "fruits", similar: ["Gooseberry", "Fig", "Lime"], clues: [], hint: null },
  { word: "Pineapple", categorySlug: "fruits", similar: ["Jackfruit", "Coconut", "Mango"], clues: [], hint: null },
  { word: "Jackfruit", categorySlug: "fruits", similar: ["Durian", "Breadfruit", "Pineapple"], clues: [], hint: null },
  { word: "Dragon Fruit", categorySlug: "fruits", similar: ["Lychee", "Pitaya", "Rambutan"], clues: [], hint: null },
];

// One word from each of 9 other categories, for the guess options.
const OTHER_WORDS: SpyWordEntry[] = [
  ["Tiger", "animals"],
  ["Pizza", "food"],
  ["Biryani", "indian-food"],
  ["Museum", "places"],
  ["Japan", "countries"],
  ["Mumbai", "indian-cities"],
  ["Cricket", "sports"],
  ["Umbrella", "objects"],
  ["Papaya", "food"], // a word similar to Mango: never an option for Mango
].map(([word, categorySlug]) => ({
  word: word as string,
  categorySlug: categorySlug as string,
  similar: ["A", "B", "C"],
  clues: [],
  hint: null,
}));

const SETTINGS: SpySettings = { ...DEFAULT_SPY_SETTINGS, spyCount: 1, cluesPerVote: 1, clueSeconds: 30 };

function players(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}`, name: `Player ${index + 1}`, avatar: "crown" as const }));
}

function newGame(count = 4, settings: Partial<SpySettings> = {}, seed = 7, clocks: SpyGameState["clocks"] = null): SpyGameState {
  return createSpyGame({
    players: players(count),
    settings: { ...SETTINGS, ...settings },
    words: WORDS,
    clocks,
    now: 1000,
    random: createSeededRandom(seed),
  });
}

function ok(result: SpyResult): SpyGameState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

// Everyone gives a harmless clue until the vote starts.
function playClues(state: SpyGameState): SpyGameState {
  let current = state;
  let guard = 0;
  while (current.phase === "clues" && guard++ < 100) {
    const playerId = getCurrentClueGiver(current);
    if (playerId === null) {
      break;
    }
    current = ok(submitClue(current, playerId, `clue${guard}`, 2000));
  }
  return current;
}

// Every alive player votes for `targetFor(voterId)`.
function voteAll(state: SpyGameState, targetFor: (voterId: string) => string): SpyGameState {
  let current = state;
  for (const player of state.players.filter((p) => p.alive)) {
    if (current.phase !== "voting") {
      break;
    }
    current = ok(castSpyVote(current, player.id, targetFor(player.id), 3000));
  }
  return current;
}

const spiesOf = (state: SpyGameState) => state.players.filter((p) => p.role === "spy");
const citizensOf = (state: SpyGameState) => state.players.filter((p) => p.role === "citizen");

describe("Spy setup", () => {
  it("allows at most a third of the players to be spies (1–5)", () => {
    expect([3, 4, 5, 6, 8, 9, 10, 12, 15, 18, 20].map(maxSpiesFor)).toEqual([1, 1, 1, 2, 2, 3, 3, 4, 5, 5, 5]);
  });

  it("deals only from the packs that are on, guess options included", () => {
    const words = [...WORDS, ...OTHER_WORDS];
    for (let seed = 1; seed <= 20; seed++) {
      const game = createSpyGame({
        players: players(4),
        settings: { ...SETTINGS, excludedPacks: ["fruits", "food"] },
        words,
        clocks: null,
        now: 0,
        random: createSeededRandom(seed),
      });
      expect(game.categorySlug).not.toBe("fruits");
      expect(game.categorySlug).not.toBe("food");
      const inPlay = new Set(wordsInPlay(words, game.settings).map((entry) => entry.word));
      expect(game.guessOptions.every((option) => inPlay.has(option))).toBe(true);
    }
    expect(getSpySetupError(4, { ...SETTINGS, excludedPacks: [...SPY_CATEGORY_SLUGS] })).toMatch(/at least one word pack/);
  });

  it("No repeats: deals every word once before any comes back", () => {
    const settings = { ...SETTINGS, noRepeats: true };
    let used: string[] = [];
    const dealt: string[] = [];
    for (let i = 0; i < WORDS.length; i++) {
      const game = createSpyGame({
        players: players(4),
        settings,
        words: WORDS,
        clocks: null,
        now: 0,
        random: createSeededRandom(i),
        usedWords: used,
      });
      dealt.push(game.secretWord);
      used = withUsedWord(used, game.secretWord, WORDS, settings);
    }
    expect(new Set(dealt).size).toBe(WORDS.length);
    // Every word has been dealt: the list starts over.
    expect(used).toEqual([]);
    // Off: the used list is ignored (the same seed deals the same word).
    const a = createSpyGame({ players: players(4), settings: SETTINGS, words: WORDS, clocks: null, now: 0, random: createSeededRandom(3) });
    const b = createSpyGame({
      players: players(4),
      settings: SETTINGS,
      words: WORDS,
      clocks: null,
      now: 0,
      random: createSeededRandom(3),
      usedWords: [a.secretWord],
    });
    expect(b.secretWord).toBe(a.secretWord);
  });

  it("fills in settings saved by an older version with the defaults", () => {
    expect(normalizeSpySettings({ spyCount: 2, undercover: true })).toEqual({ ...DEFAULT_SPY_SETTINGS, spyCount: 2, undercover: true });
    expect(normalizeSpySettings({ excludedPacks: ["anime", "gone"] }).excludedPacks).toEqual(["anime"]);
    expect(normalizeSpySettings(null)).toEqual(DEFAULT_SPY_SETTINGS);
  });

  it("checks the player count and the spy count", () => {
    expect(getSpySetupError(2, SETTINGS)).toMatch(/at least 3/);
    expect(getSpySetupError(20, SETTINGS)).toBeNull();
    expect(getSpySetupError(21, SETTINGS)).toMatch(/at most 20/);
    expect(getSpySetupError(5, { ...SETTINGS, spyCount: 2 })).toMatch(/only have 1 imposter/);
    expect(getSpySetupError(6, { ...SETTINGS, spyCount: 2 })).toBeNull();
    expect(getSpySetupError(9, { ...SETTINGS, spyCount: 4 })).toMatch(/1–3 imposters/);
    expect(getSpySetupError(20, { ...SETTINGS, spyCount: 5 })).toBeNull();
    expect(getSpySetupError(20, { ...SETTINGS, spyCount: 6 })).toMatch(/1–5 imposters/);
    expect(getSpySetupError(4, { ...SETTINGS, cluesPerVote: 4 })).toMatch(/1, 2 or 3/);
    expect(getSpySetupError(4, { ...SETTINGS, discussionMinutes: 6 })).toMatch(/1–5 minutes/);
    expect(getSpySetupError(4, { ...SETTINGS, discussionMinutes: 5 })).toBeNull();
  });

  it("deals the word to citizens and nothing to the spies", () => {
    const state = newGame(6, { spyCount: 2 });
    expect(spiesOf(state)).toHaveLength(2);
    for (const spy of spiesOf(state)) {
      expect(spy.word).toBeNull();
    }
    for (const citizen of citizensOf(state)) {
      expect(citizen.word).toBe(state.secretWord);
    }
    expect(WORDS.map((entry) => entry.word)).toContain(state.secretWord);
  });

  it("Undercover: spies get a similar word from the same category instead", () => {
    for (let seed = 1; seed < 20; seed++) {
      const state = newGame(6, { spyCount: 2, undercover: true }, seed);
      const entry = WORDS.find((word) => word.word === state.secretWord);
      for (const spy of spiesOf(state)) {
        expect(spy.word).not.toBe(state.secretWord);
        expect(entry?.similar).toContain(spy.word);
      }
    }
  });

  it("starts with a random player and goes round the table", () => {
    const starters = new Set<string>();
    for (let seed = 1; seed < 30; seed++) {
      const state = newGame(5, {}, seed);
      starters.add(state.starterId);
      const start = Number(state.starterId.slice(1)) - 1;
      expect(state.turnOrder).toEqual([0, 1, 2, 3, 4].map((offset) => `p${((start + offset) % 5) + 1}`));
    }
    expect(starters.size).toBeGreaterThan(2);
  });
});

describe("Speed Round", () => {
  it("is off by default, and plays one clue round on short clocks", () => {
    expect(DEFAULT_SPY_SETTINGS.speedRound).toBe(false);
    expect(spyTimers(DEFAULT_SPY_SETTINGS)).toEqual({ clueSeconds: 30, voteSeconds: 60, guessSeconds: 30, discussionSeconds: null });
    const speed = { ...DEFAULT_SPY_SETTINGS, speedRound: true, cluesPerVote: 3 };
    expect(spyTimers(speed)).toEqual({ clueSeconds: 10, voteSeconds: 15, guessSeconds: 15, discussionSeconds: 30 });
    expect(SPEED_ROUND.discussionSeconds).toBe(30);
    let game = newGame(4, { speedRound: true, cluesPerVote: 3 }, 7, spyClocksFor(speed));
    expect(game.settings.cluesPerVote).toBe(1);
    expect(game.deadline).toBe(1000 + 10_000);
    for (let i = 0; i < 4; i++) {
      game = skipClue(game, 2000);
    }
    expect(game.phase).toBe("discussion");
    expect(game.deadline).toBe(2000 + 30_000);
    game = applySpyTimeout(game, 32_000);
    expect(game.phase).toBe("voting");
    expect(game.deadline).toBe(32_000 + 15_000);
  });
});

describe("Chaos", () => {
  // A Chaos game with exactly this many spies (the count is random, so try seeds).
  function chaosGame(spies: number, count = 6): SpyGameState {
    for (let seed = 1; seed < 500; seed++) {
      const game = newGame(count, { chaos: true, spyCount: 1 }, seed);
      if (game.players.filter((player) => player.role === "spy").length === spies) return game;
    }
    throw new Error(`no seed gives ${spies} spies`);
  }
  function finishClues(game: SpyGameState): SpyGameState {
    let next = game;
    while (next.phase === "clues") next = skipClue(next, 0);
    return next;
  }
  function voteAll(game: SpyGameState, target: (voterId: string) => string): SpyGameState {
    let next = game;
    for (const player of game.players.filter((p) => p.alive)) {
      const result = castSpyVote(next, player.id, target(player.id), 0);
      if (!result.ok) throw new Error(result.error);
      next = result.state;
    }
    return next;
  }

  it("deals anywhere from no spies up to the most allowed, and ignores the spy count setting", () => {
    const counts = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const game = newGame(6, { chaos: true, spyCount: 1 }, seed);
      counts.add(game.players.filter((player) => player.role === "spy").length);
    }
    expect([...counts].sort()).toEqual([0, 1, 2]);
    expect(getSpySetupError(6, { ...SETTINGS, chaos: true, spyCount: 5 })).toBeNull();
  });

  it('0 spies: a "No imposter" vote is right, and the citizens win', () => {
    const game = voteAll(finishClues(chaosGame(0)), () => SPY_NO_IMPOSTER);
    expect(game.phase).toBe("finished");
    expect(game.winner).toBe("citizens");
    expect(game.voteResults[0]).toMatchObject({ noImposter: true, eliminatedId: null });
    expect(Object.values(game.scores).every((points) => points === POINTS_CORRECT_VOTE)).toBe(true);
  });

  it("0 spies: voting out a citizen means nobody wins", () => {
    const start = finishClues(chaosGame(0));
    const victim = start.players[0]?.id ?? "";
    const game = voteAll(start, (voter) => (voter === victim ? (start.players[1]?.id ?? "") : victim));
    expect(game.voteResults[0]?.eliminatedId).toBe(victim);
    expect(game.phase).toBe("finished");
    expect(game.winner).toBe("nobody");
  });

  it("0 spies: a tie goes on to the next round", () => {
    const start = finishClues(chaosGame(0, 4));
    const [a, b, c, d] = start.players.map((player) => player.id) as [string, string, string, string];
    const tied = voteAll(start, (voter) => ({ [a]: b, [b]: a, [c]: a, [d]: b })[voter] ?? "");
    expect(tied.phase).toBe("clues");
    expect(tied.round).toBe(2);
  });

  it('with spies in, a "No imposter" win is a win for the spies', () => {
    const game = voteAll(finishClues(chaosGame(2)), () => SPY_NO_IMPOSTER);
    expect(game.winner).toBe("spies");
    expect(game.voteResults[0]?.noImposter).toBe(true);
    // Citizens who said "No imposter" were wrong: no points for them.
    for (const player of game.players.filter((p) => p.role === "citizen")) {
      expect(game.scores[player.id]).toBe(0);
    }
  });

  it('the "No imposter" option is Chaos only, and no player can take its id', () => {
    const game = finishClues(newGame(4));
    expect(castSpyVote(game, "p1", SPY_NO_IMPOSTER, 0)).toEqual({ ok: false, error: "Vote for someone still in the game" });
    expect(() =>
      createSpyGame({
        players: [...players(3), { id: SPY_NO_IMPOSTER, name: "No-imposter", avatar: "cat" }],
        settings: SETTINGS,
        words: WORDS,
        clocks: null,
        now: 0,
      }),
    ).toThrow(/can't be called/);
  });

  it("never tells anyone how many spies there are", () => {
    for (const spies of [0, 1, 2]) {
      const game = chaosGame(spies);
      const view = toSpyPublicState(game);
      expect(view.spyCount).toBeNull();
      expect(view.chaos).toBe(true);
      expect(view.players.every((player) => player.revealedRole === null)).toBe(true);
    }
    expect(toSpyPublicState(newGame(6, { spyCount: 2 })).spyCount).toBe(2);
  });
});

describe("emergency meeting", () => {
  it("is off by default", () => {
    const game = submitClueOrThrow(newGame(4));
    expect(callEmergency(game, "p1", 0)).toEqual({ ok: false, error: "Emergency meetings are off in this game" });
  });

  it("once per game, after a clue: stops the clues and goes to the vote (or the discussion)", () => {
    const fresh = newGame(4, { emergencyMeeting: true });
    expect(callEmergency(fresh, "p2", 0)).toEqual({ ok: false, error: "Wait for the first clue of the round" });
    const game = submitClueOrThrow(fresh);
    const called = callEmergency(game, "p3", 0);
    if (!called.ok) throw new Error(called.error);
    expect(called.state.phase).toBe("voting");
    expect(called.state.emergency).toEqual({ playerId: "p3", round: 1 });
    expect(called.state.clues).toHaveLength(1);
    expect(toSpyPublicState(called.state).emergency).toEqual({ playerId: "p3", round: 1 });
    expect(callEmergency(called.state, "p1", 0)).toEqual({ ok: false, error: "The emergency meeting has already been called" });

    const withTalk = callEmergency(submitClueOrThrow(newGame(4, { emergencyMeeting: true, discussionMinutes: 1 })), "p1", 0);
    expect(withTalk.ok && withTalk.state.phase).toBe("discussion");
  });

  it("only from a player still in, and never twice, even in a later round", () => {
    let game = submitClueOrThrow(newGame(5, { emergencyMeeting: true }));
    expect(callEmergency(game, "nobody", 0)).toEqual({ ok: false, error: "Only players still in the game can call it" });
    const called = callEmergency(game, "p1", 0);
    if (!called.ok) throw new Error(called.error);
    game = called.state;
    // Vote out a citizen, so the game goes on to round 2.
    const citizen = game.players.find((player) => player.role === "citizen")?.id ?? "";
    for (const player of game.players) {
      const target = player.id === citizen ? (game.players.find((p) => p.id !== citizen)?.id ?? "") : citizen;
      const result = castSpyVote(game, player.id, target, 0);
      if (!result.ok) throw new Error(result.error);
      game = result.state;
    }
    expect(game.round).toBe(2);
    game = submitClueOrThrow(game);
    expect(callEmergency(game, "p2", 0)).toEqual({ ok: false, error: "The emergency meeting has already been called" });
  });
});

function submitClueOrThrow(game: SpyGameState): SpyGameState {
  const id = getCurrentClueGiver(game) ?? "";
  const result = submitClue(game, id, "Clue", 0);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe("discussion", () => {
  it("is off by default: the clues go straight to the vote", () => {
    let game = newGame(4);
    for (let i = 0; i < 4; i++) game = skipClue(game, 0);
    expect(game.phase).toBe("voting");
  });

  it("comes after the clues, timed even with no clocks, and ends on time or early", () => {
    let game = newGame(4, { discussionMinutes: 2 });
    for (let i = 0; i < 4; i++) game = skipClue(game, 5000);
    expect(game.phase).toBe("discussion");
    expect(game.deadline).toBe(5000 + 120_000);
    expect(castSpyVote(game, "p1", "p2", 6000)).toEqual({ ok: false, error: "It's not time to vote" });
    const early = endDiscussion(game, 6000);
    expect(early.phase).toBe("voting");
    expect(early.deadline).toBeNull(); // pass-and-play: no vote clock
    expect(applySpyTimeout(game, 125_000).phase).toBe("voting");
    expect(endDiscussion(early, 7000)).toBe(early);
  });

  it("is 1–5 minutes, and older saved settings are brought into range", () => {
    expect(getSpySetupError(4, { ...SETTINGS, discussionMinutes: 5 })).toBeNull();
    expect(getSpySetupError(4, { ...SETTINGS, discussionMinutes: 6 })).not.toBeNull();
    expect(normalizeSpySettings({ ...SETTINGS, discussionMinutes: 10 }).discussionMinutes).toBe(5);
  });
});

describe("clues", () => {
  it("must be one word of 1–20 characters", () => {
    expect(getClueError("  ", "Mango")).toMatch(/Type a clue/);
    expect(getClueError("two words", "Mango")).toMatch(/One word/);
    expect(getClueError("a".repeat(21), "Mango")).toMatch(/at most 20/);
    expect(getClueError("yellow", "Mango")).toBeNull();
    expect(getClueError("don't", "Mango")).toBeNull();
  });

  it("can't contain the player's own word, whatever the case or spacing", () => {
    expect(getClueError("MANGO", "Mango")).toMatch(/secret word/);
    expect(getClueError("mangoes", "Mango")).toMatch(/secret word/);
    expect(getClueError("dragon-fruit", "Dragon Fruit")).toMatch(/secret word/);
    expect(getClueError("dragon", "Dragon Fruit")).toBeNull();
  });

  it("never rejects a spy's clue for containing the word (that would give it away)", () => {
    expect(getClueError("Mango", null)).toBeNull();
  });

  it("goes in turn order, and only the current player can give one", () => {
    let state = newGame(4);
    const first = getCurrentClueGiver(state);
    const other = state.turnOrder[1] ?? "";
    expect(submitClue(state, other, "sweet", 1500)).toEqual({ ok: false, error: "It's not your turn" });
    state = ok(submitClue(state, first ?? "", "  sweet ", 1500));
    expect(state.clues).toEqual([{ playerId: first, text: "sweet", round: 1 }]);
    expect(getCurrentClueGiver(state)).toBe(other);
  });

  it("moves to the vote after the host's number of clue rounds", () => {
    expect(playClues(newGame(4)).clues).toHaveLength(4);
    const twoLaps = playClues(newGame(4, { cluesPerVote: 3 }));
    expect(twoLaps.phase).toBe("voting");
    expect(twoLaps.clues).toHaveLength(12);
  });

  it("records a missed clue as empty and moves on", () => {
    const state = skipClue(newGame(4), 1500);
    expect(state.clues[0]?.text).toBeNull();
    expect(state.turnIndex).toBe(1);
  });
});

describe("voting", () => {
  it("can't vote for yourself or twice", () => {
    const state = playClues(newGame(4));
    expect(castSpyVote(state, "p1", "p1", 3000)).toEqual({ ok: false, error: "You can't vote for yourself" });
    const voted = ok(castSpyVote(state, "p1", "p2", 3000));
    expect(castSpyVote(voted, "p1", "p3", 3000)).toEqual({ ok: false, error: "You've already voted" });
  });

  it("a tie eliminates nobody, and the next round starts with the next player", () => {
    const state = playClues(newGame(4));
    // p1->p2, p2->p1, p3->p1, p4->p2: 2 votes each.
    const targets: Record<string, string> = { p1: "p2", p2: "p1", p3: "p1", p4: "p2" };
    const after = voteAll(state, (voter) => targets[voter] ?? "");
    expect(after.voteResults[0]?.eliminatedId).toBeNull();
    expect(after.phase).toBe("clues");
    expect(after.round).toBe(2);
    expect(after.players.every((p) => p.alive)).toBe(true);
    expect(after.turnOrder[0]).not.toBe(state.turnOrder[0]);
  });

  it("citizens win when the only spy is out and misses the guess", () => {
    const state = playClues(newGame(4));
    const spy = spiesOf(state)[0]?.id ?? "";
    const someCitizen = citizensOf(state)[0]?.id ?? "";
    const afterVote = voteAll(state, (voter) => (voter === spy ? someCitizen : spy));
    expect(afterVote.phase).toBe("guess");
    expect(afterVote.guess?.playerId).toBe(spy);

    const wrong = afterVote.guessOptions.find((option) => option !== state.secretWord) ?? "";
    expect(submitGuess(afterVote, someCitizen, wrong, 4000)).toEqual({ ok: false, error: "Only the imposter who was voted out can guess" });
    const done = ok(submitGuess(afterVote, spy, wrong, 4000));
    expect(done.phase).toBe("finished");
    expect(done.winner).toBe("citizens");
    // Each citizen voted for the spy: +1 each. The spy didn't survive the vote.
    for (const citizen of citizensOf(state)) {
      expect(done.scores[citizen.id]).toBe(POINTS_CORRECT_VOTE);
    }
    expect(done.scores[spy]).toBe(0);
  });

  it("spies win when the voted-out spy guesses the word (+3)", () => {
    const state = playClues(newGame(4));
    const spy = spiesOf(state)[0]?.id ?? "";
    const afterVote = voteAll(state, (voter) => (voter === spy ? (citizensOf(state)[0]?.id ?? "") : spy));
    const done = ok(submitGuess(afterVote, spy, state.secretWord, 4000));
    expect(done.winner).toBe("spies");
    expect(done.guess?.correct).toBe(true);
    expect(done.scores[spy]).toBe(POINTS_SPY_GUESSED);
  });

  it("spies win once they're as many as the citizens left", () => {
    const state = playClues(newGame(3));
    const spy = spiesOf(state)[0]?.id ?? "";
    const [victim, other] = citizensOf(state);
    // Both the spy and the other citizen vote out a citizen: 1 spy vs 1 citizen left.
    const done = voteAll(state, (voter) => (voter === victim?.id ? spy : (victim?.id ?? "")));
    expect(done.voteResults[0]?.eliminatedId).toBe(victim?.id);
    expect(done.phase).toBe("finished");
    expect(done.winner).toBe("spies");
    expect(done.scores[spy]).toBe(POINTS_SPY_SURVIVED);
    expect(done.scores[other?.id ?? ""]).toBe(0);
  });

  it("with 2 spies, the game goes on after the first one is caught", () => {
    let state = playClues(newGame(7, { spyCount: 2 }, 3));
    const [first, second] = spiesOf(state);
    state = voteAll(state, (voter) => (voter === first?.id ? (citizensOf(state)[0]?.id ?? "") : (first?.id ?? "")));
    const wrong = state.guessOptions.find((option) => option !== state.secretWord) ?? "";
    state = ok(submitGuess(state, first?.id ?? "", wrong, 4000));
    expect(state.phase).toBe("clues");
    expect(state.round).toBe(2);
    expect(state.turnOrder).not.toContain(first?.id);
    // The second spy survived round 1.
    expect(state.scores[second?.id ?? ""]).toBe(POINTS_SPY_SURVIVED);
  });

  it("a vote timeout counts only the votes cast", () => {
    let state = playClues(newGame(4, {}, 7, { clueMs: 30_000, voteMs: 60_000, guessMs: 30_000 }));
    expect(state.deadline).toBe(2000 + 60_000);
    const spy = spiesOf(state)[0]?.id ?? "";
    const citizen = citizensOf(state)[0]?.id ?? "";
    state = ok(castSpyVote(state, citizen, spy, 3000));
    state = applySpyTimeout(state, 70_000);
    expect(state.voteResults[0]?.eliminatedId).toBe(spy);
    expect(state.voteResults[0]?.votes).toMatchObject({ [citizen]: spy });
    expect(state.phase).toBe("guess");
    // The spy's guess runs out too: a miss.
    state = applySpyTimeout(state, 100_000);
    expect(state.winner).toBe("citizens");
    expect(state.guess?.guessed).toBeNull();
  });
});

describe("guess options", () => {
  it("are the real word and 7 words from 7 other categories, so they don't give the category away", () => {
    const entry = WORDS[0] as SpyWordEntry;
    const all = [...WORDS, ...OTHER_WORDS];
    const categoryOf = new Map(all.map((word) => [word.word, word.categorySlug]));
    for (const seed of [1, 2, 3, 4, 5]) {
      const options = buildGuessOptions(entry, all, createSeededRandom(seed));
      expect(options).toHaveLength(8);
      expect(options).toContain("Mango");
      expect(options).not.toContain("Papaya"); // similar to the secret
      const categories = options.map((word) => categoryOf.get(word));
      expect(new Set(categories).size).toBe(8); // one word per category, the secret's included
    }
    // Shuffled: the real word isn't always in the same place.
    const places = new Set([1, 2, 3, 4, 5, 6].map((seed) => buildGuessOptions(entry, all, createSeededRandom(seed)).indexOf("Mango")));
    expect(places.size).toBeGreaterThan(1);
  });

  it("are dealt from every word: the secret can come from any category", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const state = createSpyGame({
        players: players(4),
        settings: SETTINGS,
        words: [...WORDS, ...OTHER_WORDS],
        clocks: null,
        now: 0,
        random: createSeededRandom(seed),
      });
      seen.add(state.categorySlug);
      expect(state.guessOptions).toContain(state.secretWord);
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe("session scoreboard", () => {
  it("adds every game's points, highest first", () => {
    const state = playClues(newGame(4));
    const spy = spiesOf(state)[0]?.id ?? "";
    const afterVote = voteAll(state, (voter) => (voter === spy ? (citizensOf(state)[0]?.id ?? "") : spy));
    const done = ok(submitGuess(afterVote, spy, state.secretWord, 4000));
    const board = addToSpyScoreboard(addToSpyScoreboard([], done), done);
    expect(board[0]).toMatchObject({ playerId: spy, points: 2 * POINTS_SPY_GUESSED, games: 2 });
    expect(board).toHaveLength(4);
  });

  it("keeps session stats: games and wins as imposter, right votes, and votes received", () => {
    const state = playClues(newGame(4));
    const spy = spiesOf(state)[0]?.id ?? "";
    const victim = citizensOf(state)[0]?.id ?? "";
    // Round 1: the spy votes for a citizen, the citizens all vote for the spy. The spy guesses right.
    const afterVote = voteAll(state, (voter) => (voter === spy ? victim : spy));
    const done = ok(submitGuess(afterVote, spy, state.secretWord, 4000));
    const board = addToSpyScoreboard([], done);
    const of = (id: string) => board.find((entry) => entry.playerId === id);
    expect(of(spy)).toMatchObject({ imposterGames: 1, imposterWins: 1, correctVotes: 0, votesReceived: 3 });
    expect(of(victim)).toMatchObject({ imposterGames: 0, imposterWins: 0, correctVotes: 1, votesReceived: 1 });
    const awards = spySessionAwards(board);
    expect(awards.bestImposter?.playerId).toBe(spy);
    expect(awards.mostSuspected?.playerId).toBe(spy);
    expect(awards.bestDetective?.correctVotes).toBe(1);
  });

  it("gives no award while its stat is 0, and reads scoreboards saved before the stats", () => {
    expect(spySessionAwards([])).toEqual({ bestImposter: null, bestDetective: null, mostSuspected: null });
    const old = { playerId: "a", name: "Asha", points: 3, games: 2 } as SpyScoreboardEntry;
    expect(normalizeScoreboardEntry(old)).toEqual({ ...old, imposterGames: 0, imposterWins: 0, correctVotes: 0, votesReceived: 0 });
    expect(spySessionAwards([old])).toEqual({ bestImposter: null, bestDetective: null, mostSuspected: null });
  });
});
