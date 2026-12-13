import { describe, expect, it } from "vitest";
import { createSeededRandom } from "../../budget-draft/seededRandom";
import { DEFAULT_SPY_SETTINGS } from "../constants";
import {
  CUSTOM_WORDS_NAME,
  customSpyWordsSchema,
  customWordEntries,
  customWordsMissingClues,
  formatCustomSpyWords,
  parseCustomSpyWords,
} from "../customWords";
import { createSpyGame } from "../engine";

const TEN = ["Mango", "Chai", "Rickshaw", "Monsoon", "Cricket", "Diwali", "Samosa", "Bollywood", "Metro", "Kite"];

describe("custom Spy words", () => {
  it("reads one word per line, with optional clue words after a colon", () => {
    const text = `# my list\n${TEN.join("\n")}\n\nChai Latte: Milk, Foam, Cafe\n`;
    const parsed = parseCustomSpyWords(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.words).toHaveLength(11);
    expect(parsed.words[0]).toEqual({ word: "Mango", clues: [] });
    expect(parsed.words[10]).toEqual({ word: "Chai Latte", clues: ["Milk", "Foam", "Cafe"] });
    expect(parseCustomSpyWords(formatCustomSpyWords(parsed.words))).toEqual(parsed);
  });

  it("names every bad line, and needs 10–200 different words", () => {
    const bad = parseCustomSpyWords(`${TEN.join("\n")}\nmango\nTea: two words\nPani: Panipuri, Water\n${"x".repeat(41)}`);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.map((error) => error.line)).toEqual([11, 12, 13, 14]);
      expect(bad.errors[0]?.message).toMatch(/already on line 1/);
      expect(bad.errors[1]?.message).toMatch(/one word/);
      expect(bad.errors[2]?.message).toMatch(/can't contain the word/);
    }
    expect(parseCustomSpyWords(TEN.slice(0, 9).join("\n"))).toMatchObject({ ok: false, errors: [{ message: /at least 10/ }] });
    const many = Array.from({ length: 201 }, (_, i) => `Word ${i}`).join("\n");
    expect(parseCustomSpyWords(many)).toMatchObject({ ok: false, errors: [{ message: /At most 200/ }] });
    // The server checks the same rules on what the host sends.
    expect(customSpyWordsSchema.safeParse(TEN.map((word) => ({ word, clues: [] }))).success).toBe(true);
    expect(customSpyWordsSchema.safeParse(TEN.slice(0, 9).map((word) => ({ word, clues: [] }))).success).toBe(false);
    expect(customSpyWordsSchema.safeParse([...TEN, "mango"].map((word) => ({ word, clues: [] }))).success).toBe(false);
  });

  it("deals from the list only: Undercover gets another word from it, and the guess options come from it", () => {
    const words = customWordEntries(TEN.map((word) => ({ word, clues: [] })));
    for (let seed = 1; seed <= 10; seed++) {
      const game = createSpyGame({
        players: ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, name: id, avatar: "cat" as const })),
        settings: { ...DEFAULT_SPY_SETTINGS, spyCount: 2, undercover: true, imposterHint: true },
        words,
        clocks: null,
        now: 0,
        random: createSeededRandom(seed),
      });
      expect(TEN).toContain(game.secretWord);
      expect(game.categoryName).toBe(CUSTOM_WORDS_NAME);
      expect(game.hint).toBeNull();
      for (const spy of game.players.filter((player) => player.role === "spy")) {
        expect(TEN).toContain(spy.word);
        expect(spy.word).not.toBe(game.secretWord);
      }
      expect(game.guessOptions.every((option) => TEN.includes(option))).toBe(true);
    }
  });

  it("Solo vs AI: lists the words without enough clue words", () => {
    expect(
      customWordsMissingClues([
        { word: "Chai", clues: ["Milk", "Kettle", "Ginger"] },
        { word: "Mango", clues: ["Summer"] },
      ]),
    ).toEqual(["Mango"]);
  });
});
