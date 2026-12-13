import { describe, expect, it } from "vitest";
import { createSeededRandom } from "../../budget-draft/seededRandom";
import { DEFAULT_SPY_SETTINGS } from "../constants";
import { castSpyVote, createSpyGame, getCurrentClueGiver, submitClue } from "../engine";
import type { SpyGameState, SpyWordEntry } from "../types";
import { toSpyPrivateView, toSpyPublicState } from "../views";

const WORDS: SpyWordEntry[] = [
  { word: "Mango", categorySlug: "fruits", similar: ["Papaya", "Peach", "Apricot"], clues: [], hint: "Royal" },
  { word: "Banana", categorySlug: "fruits", similar: ["Plantain", "Papaya", "Fig"], clues: [], hint: "Curved" },
  { word: "Apple", categorySlug: "fruits", similar: ["Pear", "Guava", "Quince"], clues: [], hint: "Crunchy" },
  { word: "Grapes", categorySlug: "fruits", similar: ["Berries", "Cherry", "Olive"], clues: [], hint: "Cluster" },
];

function game(undercover: boolean, imposterHint = false): SpyGameState {
  return createSpyGame({
    players: ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, name: id.toUpperCase(), avatar: "cat" as const })),
    settings: { ...DEFAULT_SPY_SETTINGS, spyCount: 2, undercover, imposterHint },
    words: WORDS,
    clocks: null,
    now: 0,
    random: createSeededRandom(11),
  });
}

describe("toSpyPublicState", () => {
  it("never carries the secret word, the undercover word or an unrevealed role", () => {
    for (const undercover of [false, true]) {
      const state = game(undercover);
      const json = JSON.stringify(toSpyPublicState(state));
      expect(json).not.toContain(state.secretWord);
      for (const player of state.players) {
        if (player.word !== null) {
          expect(json).not.toContain(`"${player.word}"`);
        }
      }
      expect(json).not.toContain('"spy"');
      expect(json).not.toContain('"citizen"');
    }
  });

  it("shows who has voted, but not for whom, until everyone has", () => {
    let state = game(false);
    while (state.phase === "clues") {
      const id = getCurrentClueGiver(state) ?? "";
      const result = submitClue(state, id, "round", 1);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    const result = castSpyVote(state, "a", "b", 2);
    if (!result.ok) throw new Error(result.error);
    const view = toSpyPublicState(result.state);
    expect(view.votedIds).toEqual(["a"]);
    expect(JSON.stringify(view)).not.toContain('"a":"b"');
    expect(view.voteResults).toEqual([]);
  });
});

describe("the category", () => {
  it("is hidden from everyone during the game, and shown with the word at the end", () => {
    const state = game(false);
    const during = toSpyPublicState(state);
    expect(during.categoryName).toBeNull();
    expect(during.categorySlug).toBeNull();
    expect(JSON.stringify(during).toLowerCase()).not.toContain("fruits");
    for (const player of state.players) {
      expect(JSON.stringify(toSpyPrivateView(state, player.id)).toLowerCase()).not.toContain("fruits");
    }
    const after = toSpyPublicState({ ...state, phase: "finished", winner: "citizens" });
    expect(after).toMatchObject({ categoryName: "Fruits", categorySlug: "fruits", secretWord: state.secretWord });
  });
});

describe("toSpyPrivateView", () => {
  it("tells a spy only that they're the spy: no word, no category", () => {
    const state = game(false);
    const spy = state.players.find((player) => player.role === "spy");
    const citizen = state.players.find((player) => player.role === "citizen");
    expect(toSpyPrivateView(state, spy?.id ?? "")).toEqual({
      word: null,
      role: "spy",
      hint: null,
      guessOptions: null,
      myVote: null,
    });
    expect(toSpyPrivateView(state, citizen?.id ?? "")).toMatchObject({ word: state.secretWord, role: "citizen" });
    expect(toSpyPrivateView(state, "nobody")).toBeNull();
  });

  it("Imposter hint: only spies get the hint word, never citizens or the public state", () => {
    const state = game(false, true);
    expect(state.hint).not.toBeNull();
    const hint = state.hint ?? "";
    for (const player of state.players) {
      const view = toSpyPrivateView(state, player.id);
      expect(view?.hint).toBe(player.role === "spy" ? hint : null);
      if (player.role === "citizen") {
        expect(JSON.stringify(view)).not.toContain(JSON.stringify(hint));
      }
    }
    expect(JSON.stringify(toSpyPublicState(state))).not.toContain(JSON.stringify(hint));
    // Off by default; and never with Undercover (it would tell a spy they're the spy).
    expect(game(false).hint).toBeNull();
    const undercover = game(true, true);
    expect(undercover.hint).toBeNull();
    expect(undercover.players.every((player) => toSpyPrivateView(undercover, player.id)?.hint === null)).toBe(true);
  });

  it("Undercover: a spy's view looks exactly like a citizen's, with no role", () => {
    const state = game(true);
    const spy = state.players.find((player) => player.role === "spy");
    const citizen = state.players.find((player) => player.role === "citizen");
    const spyView = toSpyPrivateView(state, spy?.id ?? "");
    const citizenView = toSpyPrivateView(state, citizen?.id ?? "");
    expect(spyView?.role).toBeNull();
    expect(citizenView?.role).toBeNull();
    expect(spyView?.word).not.toBe(state.secretWord);
    expect(Object.keys(spyView ?? {})).toEqual(Object.keys(citizenView ?? {}));
  });
});
