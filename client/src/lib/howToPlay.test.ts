import { describe, expect, it } from "vitest";
import { hasSeenHowToPlay, HOW_TO_PLAY_BY_GAME, HOW_TO_PLAY_CARDS, markHowToPlaySeen, SPY_HOW_TO_PLAY_CARDS } from "./howToPlay";

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => data.delete(key),
    setItem: (key, value) => data.set(key, value),
  };
}

describe("how to play", () => {
  it("has 4 short cards that use the real rule numbers", () => {
    expect(HOW_TO_PLAY_CARDS).toHaveLength(4);
    expect(HOW_TO_PLAY_CARDS[0]?.title).toBe("$20 for 5 slots");
    expect(HOW_TO_PLAY_CARDS[0]?.text).toContain("draws 20 random items");
    expect(HOW_TO_PLAY_CARDS[1]?.text).toContain("Last one left gets it");
    expect(HOW_TO_PLAY_CARDS[3]?.text).toContain("rated 10");
    for (const card of HOW_TO_PLAY_CARDS) {
      expect(card.text.length).toBeLessThan(160);
    }
  });

  it("has Spy cards with the real player counts and points", () => {
    expect(HOW_TO_PLAY_BY_GAME.spy).toBe(SPY_HOW_TO_PLAY_CARDS);
    expect(SPY_HOW_TO_PLAY_CARDS[0]?.text).toContain("3–20 players");
    expect(SPY_HOW_TO_PLAY_CARDS[0]?.text).toContain("never the category");
    expect(SPY_HOW_TO_PLAY_CARDS[3]?.text).toContain("+3 for a correct guess");
    for (const card of SPY_HOW_TO_PLAY_CARDS) {
      expect(card.text.length).toBeLessThan(200);
      expect(card.title.length).toBeLessThan(42);
    }
  });

  it("has a Spy card for every mode and every setting, with the real numbers", () => {
    const byTitle = new Map(SPY_HOW_TO_PLAY_CARDS.map((card) => [card.title, card]));
    for (const title of ["Pass & play", "Online", "Solo vs AI"]) {
      expect(byTitle.get(title)?.section).toBe("Mode");
    }
    for (const title of [
      "Speed Round",
      "Discussion",
      "Chaos",
      "Undercover",
      "Imposter hint",
      "Emergency meeting",
      "Word packs & No repeats",
      "Custom words",
    ]) {
      expect(byTitle.get(title)?.section).toBe("Setting");
    }
    expect(byTitle.get("Solo vs AI")?.text).toContain("2–7 AI players, at easy, medium, hard");
    expect(byTitle.get("Speed Round")?.text).toContain("10s for each clue, 30s to talk, 15s to vote");
    expect(byTitle.get("Discussion")?.text).toContain("1–5 minutes");
    expect(byTitle.get("Custom words")?.text).toContain("10–200 words");
    expect(byTitle.get("Chaos")?.text).toContain('"No imposter"');
    expect(byTitle.get("The session table")?.text).toContain("best detective");
  });

  it("is shown until the player has seen it once", () => {
    const storage = fakeStorage();
    expect(hasSeenHowToPlay(storage)).toBe(false);
    markHowToPlaySeen(storage);
    expect(hasSeenHowToPlay(storage)).toBe(true);
  });
});
