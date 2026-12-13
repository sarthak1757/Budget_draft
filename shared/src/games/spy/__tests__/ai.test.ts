import { describe, expect, it } from "vitest";
import { createSeededRandom } from "../../budget-draft/seededRandom";
import {
  aiClueFor,
  aiGuessFor,
  aiVoteFor,
  chooseCitizenClue,
  chooseGuess,
  chooseImposterClue,
  clueFit,
  rankWords,
  suspicion,
  type SpyAiDifficulty,
} from "../ai";
import { DEFAULT_SPY_SETTINGS, SPY_NO_IMPOSTER } from "../constants";
import { castSpyVote, createSpyGame, getClueError, getCurrentClueGiver, submitClue, submitGuess } from "../engine";
import type { SpyGameState } from "../types";
import { AI_TEST_WORDS as WORDS } from "./aiFixture";

const entry = (word: string) => {
  const found = WORDS.find((candidate) => candidate.word === word);
  if (!found) throw new Error(`no ${word}`);
  return found;
};

describe("clueFit", () => {
  it("scores clue words, similar words, the hint and near matches", () => {
    const dog = entry("Dog");
    expect(clueFit("bark", dog)).toBe(1);
    expect(clueFit("Wolf", dog)).toBe(0.6);
    expect(clueFit("Loyal", dog)).toBe(0.6);
    expect(clueFit("Puppies", dog)).toBe(0.4);
    expect(clueFit("Spaceship", dog)).toBe(0);
    expect(clueFit("Dog", entry("Hot Dog"))).toBe(1);
  });

  it("ranks the right word first from a few clues", () => {
    expect(rankWords(["Bark", "Leash", "Fetch"], WORDS)[0]?.entry.word).toBe("Dog");
    expect(rankWords(["Gotham", "Cave"], WORDS)[0]?.entry.word).toBe("Batman");
  });
});

describe("AI clues", () => {
  it("a citizen hints at its word with a clue from the list, never the word or a clue already said", () => {
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        const random = createSeededRandom(seed);
        const mango = entry("Mango");
        const clue = chooseCitizenClue(mango, ["Summer"], WORDS, difficulty, random);
        expect(mango.clues).toContain(clue);
        expect(clue).not.toBe("Summer");
        expect(getClueError(clue, "Mango")).toBeNull();
        // Medium and hard never use the most obvious clue (the first in the list).
        if (difficulty !== "easy") {
          expect(clue).not.toBe(mango.clues[0]);
        }
      }
    }
  });

  it("the imposter picks a clue that fits the clues already given", () => {
    const given = ["Bark", "Leash", "Kennel"];
    for (const difficulty of ["medium", "hard"] as const) {
      for (let seed = 1; seed <= 10; seed++) {
        const clue = chooseImposterClue(given, given, WORDS, null, difficulty, createSeededRandom(seed));
        expect(clueFit(clue, entry("Dog")), clue).toBeGreaterThan(0);
        expect(given).not.toContain(clue);
      }
    }
  });

  it("the imposter's hint narrows its guess", () => {
    const withHint = rankWords([], WORDS, "Loyal");
    expect(withHint[0]?.entry.hint).toBe("Loyal");
  });

  it("a caught imposter guesses the word the same way", () => {
    const options = ["Dog", "Pizza", "Batman", "Guitar", "Tokyo Ghoul", "Chair", "Rocket", "Kabaddi"];
    expect(chooseGuess(options, ["Bark", "Leash", "Fetch"], WORDS, null, "hard", createSeededRandom(1))).toBe("Dog");
  });

  it("the imposter never says a word it thinks might be the secret, even when another word lists it as a clue", () => {
    const remote = {
      word: "Remote",
      categorySlug: "objects",
      similar: ["Phone", "Key", "Controller"],
      clues: ["Buttons", "Channel"],
      hint: "Lost",
    };
    const tv = {
      word: "Television",
      categorySlug: "objects",
      similar: ["Radio", "Laptop", "Monitor"],
      clues: ["Remote", "Screen", "Channel"],
      hint: "Glow",
    };
    const words = [remote, tv];
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      for (let seed = 1; seed <= 30; seed++) {
        const clue = chooseImposterClue(["Buttons", "Channel"], ["Buttons", "Channel"], words, null, difficulty, createSeededRandom(seed));
        expect(clue, `${difficulty} #${seed}`).not.toMatch(/remote|television/i);
      }
    }
  });

  it("a citizen out of clue words uses a similar word or the hint before a vague word", () => {
    const remote = {
      word: "Remote",
      categorySlug: "objects",
      similar: ["Phone", "Key", "Controller"],
      clues: ["Buttons", "Channel"],
      hint: "Lost",
    };
    for (let seed = 1; seed <= 10; seed++) {
      const clue = chooseCitizenClue(remote, ["Buttons", "Channel"], [remote], "hard", createSeededRandom(seed));
      expect(["Phone", "Key", "Controller", "Lost"]).toContain(clue);
    }
  });

  it("a citizen suspects whoever said the secret word most of all", () => {
    const random = createSeededRandom(3);
    let state = createSpyGame({
      players: ["a", "b", "c", "d"].map((id) => ({ id, name: id, avatar: "cat" as const })),
      settings: DEFAULT_SPY_SETTINGS,
      words: [entry("Dog"), entry("Pizza")],
      clocks: null,
      now: 0,
      random,
    });
    const spy = state.players.find((player) => player.role === "spy")?.id ?? "";
    const word = entry(state.secretWord);
    while (state.phase === "clues") {
      const id = getCurrentClueGiver(state) ?? "";
      // The spy says the word itself (it's allowed to: it doesn't have it); everyone else gives a good clue.
      const text =
        id === spy
          ? state.secretWord.replace(/\s+/g, "")
          : (word.clues.find((clue) => !state.clues.some((c) => c.text === clue)) ?? "Classic");
      const result = submitClue(state, id, text, 0);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    expect(suspicion(state, spy, word)).toBe(1);
    for (const citizen of state.players.filter((player) => player.role === "citizen")) {
      expect(aiVoteFor(state, citizen.id, { words: [entry("Dog"), entry("Pizza")], difficulty: "hard", random })).toBe(spy);
    }
  });
});

interface Skills {
  citizens: SpyAiDifficulty;
  spies: SpyAiDifficulty;
}

// Plays a whole game with only AI players; returns the finished state.
function playAll(seed: number, skills: Skills, settings = DEFAULT_SPY_SETTINGS): SpyGameState {
  const random = createSeededRandom(seed);
  let state = createSpyGame({
    players: ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id, avatar: "cat" as const })),
    settings,
    words: WORDS,
    clocks: null,
    now: 0,
    random,
  });
  const ctx = (id: string) => {
    const role = state.players.find((player) => player.id === id)?.role;
    return { words: WORDS, difficulty: role === "spy" ? skills.spies : skills.citizens, random };
  };
  for (let guard = 0; guard < 200 && state.phase !== "finished"; guard++) {
    if (state.phase === "clues") {
      const id = getCurrentClueGiver(state) ?? "";
      const clue = aiClueFor(state, id, ctx(id));
      expect(getClueError(clue, state.players.find((player) => player.id === id)?.word ?? null)).toBeNull();
      const result = submitClue(state, id, clue, 0);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    } else if (state.phase === "voting") {
      const voters = state.players.filter((player) => player.alive).map((player) => player.id);
      for (const id of voters) {
        if (state.phase !== "voting") break;
        const result = castSpyVote(state, id, aiVoteFor(state, id, ctx(id)) ?? "", 0);
        if (!result.ok) throw new Error(result.error);
        state = result.state;
      }
    } else if (state.phase === "guess") {
      const id = state.guess?.playerId ?? "";
      const result = submitGuess(state, id, aiGuessFor(state, id, ctx(id)), 0);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
  }
  return state;
}

const GAMES = 40;
function stats(skills: Skills) {
  const games = Array.from({ length: GAMES }, (_, i) => playAll(100 + i, skills));
  const caught = games.filter((state) => state.voteResults.some((result) => result.eliminatedRole === "spy"));
  let citizenVotes = 0;
  let onSpy = 0;
  for (const state of games) {
    for (const result of state.voteResults) {
      for (const [voter, target] of Object.entries(result.votes)) {
        if (state.players.find((player) => player.id === voter)?.role !== "citizen") continue;
        citizenVotes += 1;
        if (state.players.find((player) => player.id === target)?.role === "spy") onSpy += 1;
      }
    }
  }
  return {
    voteAccuracy: onSpy / Math.max(1, citizenVotes),
    caught: caught.length,
    guessedRight: caught.filter((state) => state.guess?.correct === true).length,
  };
}

describe("AI players", () => {
  it("play whole games to the end at every difficulty, with Undercover and the hint too", () => {
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      const skills = { citizens: difficulty, spies: difficulty };
      for (let seed = 1; seed <= 4; seed++) {
        expect(playAll(seed, skills).phase).toBe("finished");
        expect(playAll(seed, skills, { ...DEFAULT_SPY_SETTINGS, undercover: true }).phase).toBe("finished");
        expect(playAll(seed, skills, { ...DEFAULT_SPY_SETTINGS, imposterHint: true }).phase).toBe("finished");
        expect(playAll(seed, skills, { ...DEFAULT_SPY_SETTINGS, chaos: true }).phase).toBe("finished");
      }
    }
  });

  it("harder AI is better: hard citizens vote for the spy more, and a hard spy hides and guesses better", () => {
    const easyCitizens = stats({ citizens: "easy", spies: "medium" });
    const hardCitizens = stats({ citizens: "hard", spies: "medium" });
    expect(hardCitizens.voteAccuracy).toBeGreaterThan(easyCitizens.voteAccuracy);
    const easySpy = stats({ citizens: "medium", spies: "easy" });
    const hardSpy = stats({ citizens: "medium", spies: "hard" });
    expect(hardSpy.caught).toBeLessThan(easySpy.caught);
    expect(hardSpy.guessedRight / Math.max(1, hardSpy.caught)).toBeGreaterThan(easySpy.guessedRight / Math.max(1, easySpy.caught));
  });

  it('Chaos: AI citizens vote "No imposter" when every clue fits the word', () => {
    const random = createSeededRandom(2);
    for (let seed = 1; seed < 300; seed++) {
      const start = createSpyGame({
        players: ["a", "b", "c", "d"].map((id) => ({ id, name: id, avatar: "cat" as const })),
        settings: { ...DEFAULT_SPY_SETTINGS, chaos: true },
        words: [entry("Dog"), entry("Pizza")],
        clocks: null,
        now: 0,
        random: createSeededRandom(seed),
      });
      if (start.players.some((player) => player.role === "spy")) continue;
      // No spies: everyone gives a clue straight from the word's list.
      let state = start;
      const word = entry(state.secretWord);
      while (state.phase === "clues") {
        const id = getCurrentClueGiver(state) ?? "";
        const text = word.clues.find((clue) => !state.clues.some((given) => given.text === clue)) ?? "Classic";
        const result = submitClue(state, id, text, 0);
        if (!result.ok) throw new Error(result.error);
        state = result.state;
      }
      expect(aiVoteFor(state, "a", { words: [entry("Dog"), entry("Pizza")], difficulty: "hard", random })).toBe(SPY_NO_IMPOSTER);
      return;
    }
    throw new Error("no seed without spies");
  });

  it("vote for the player whose clue fits the word least", () => {
    const random = createSeededRandom(5);
    let state = createSpyGame({
      players: ["a", "b", "c", "d"].map((id) => ({ id, name: id, avatar: "cat" as const })),
      settings: DEFAULT_SPY_SETTINGS,
      words: [entry("Dog"), entry("Pizza")],
      clocks: null,
      now: 0,
      random,
    });
    const spy = state.players.find((player) => player.role === "spy")?.id ?? "";
    const word = entry(state.secretWord);
    const offTopic = state.secretWord === "Dog" ? "Spaceship" : "Leash";
    while (state.phase === "clues") {
      const id = getCurrentClueGiver(state) ?? "";
      const text = id === spy ? offTopic : (word.clues.find((clue) => !state.clues.some((c) => c.text === clue)) ?? "Classic");
      const result = submitClue(state, id, text, 0);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    const citizen = state.players.find((player) => player.role === "citizen")?.id ?? "";
    expect(aiVoteFor(state, citizen, { words: [entry("Dog"), entry("Pizza")], difficulty: "hard", random })).toBe(spy);
  });
});
