import { describe, expect, it } from "vitest";
import { createSeededRandom } from "../../budget-draft/seededRandom";
import { castSpyVote, createSpyGame, getCurrentClueGiver, submitClue } from "../engine";
import type { SpyGameState, SpyWordEntry } from "../types";
import { toSpyPrivateView, toSpyPublicState } from "../views";

const WORDS: SpyWordEntry[] = [
  { word: "Mango", categorySlug: "fruits", similar: ["Papaya", "Peach", "Apricot"] },
  { word: "Banana", categorySlug: "fruits", similar: ["Plantain", "Papaya", "Fig"] },
  { word: "Apple", categorySlug: "fruits", similar: ["Pear", "Guava", "Quince"] },
  { word: "Grapes", categorySlug: "fruits", similar: ["Berries", "Cherry", "Olive"] },
];

function game(undercover: boolean): SpyGameState {
  return createSpyGame({
    players: ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, name: id.toUpperCase(), avatar: "cat" as const })),
    settings: { categorySlug: "fruits", spyCount: 2, undercover, cluesPerVote: 1, clueSeconds: 30, discussionMinutes: null },
    words: WORDS,
    categoryName: "Fruits",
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

describe("toSpyPrivateView", () => {
  it("tells a spy only that they're the spy, and the category", () => {
    const state = game(false);
    const spy = state.players.find((player) => player.role === "spy");
    const citizen = state.players.find((player) => player.role === "citizen");
    expect(toSpyPrivateView(state, spy?.id ?? "")).toEqual({
      word: null,
      categoryName: "Fruits",
      role: "spy",
      guessOptions: null,
      myVote: null,
    });
    expect(toSpyPrivateView(state, citizen?.id ?? "")).toMatchObject({ word: state.secretWord, role: "citizen" });
    expect(toSpyPrivateView(state, "nobody")).toBeNull();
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
