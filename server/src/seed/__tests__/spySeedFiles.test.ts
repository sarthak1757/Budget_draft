import { describe, expect, it } from "vitest";
import {
  findSpyCategory,
  isPackNameWord,
  MAX_CLUE_WORDS,
  MIN_CLUE_WORDS,
  MIN_SIMILAR_WORDS,
  MIN_TOTAL_WORDS,
  MIN_WORDS_PER_CATEGORY,
  sameWord,
  SPY_CATEGORY_SLUGS,
} from "@budget-draft/shared";
import { listSpySeedFiles, loadAllSpySeedFiles, loadSpySeedFile } from "../spyWords";

const files = listSpySeedFiles();

describe("Spy seed folder", () => {
  it("has one file for every Spy pack", () => {
    const slugs = loadAllSpySeedFiles().map((category) => category.slug);
    expect([...slugs].sort()).toEqual([...SPY_CATEGORY_SLUGS].sort());
  });

  it("has the new packs", () => {
    for (const slug of ["anime", "gaming", "superheroes", "movies", "music", "tech", "nostalgia", "cricket", "brands", "professions"]) {
      expect(findSpyCategory(slug), slug).toBeDefined();
    }
    expect(findSpyCategory("professions")?.name).toBe("Jobs");
  });

  it(`has ${MIN_TOTAL_WORDS}+ words in total`, () => {
    const total = loadAllSpySeedFiles().reduce((sum, category) => sum + category.words.length, 0);
    expect(total).toBeGreaterThanOrEqual(MIN_TOTAL_WORDS);
  });

  it("never uses the same word in two packs", () => {
    const seen = new Map<string, string>();
    for (const category of loadAllSpySeedFiles()) {
      for (const entry of category.words) {
        const key = entry.word.toLowerCase();
        expect(seen.get(key), `${entry.word} in ${category.slug}`).toBeUndefined();
        seen.set(key, category.slug);
      }
    }
  });
});

describe.each(files)("%s", (filePath) => {
  const category = loadSpySeedFile(filePath); // validates the schema

  it(`has ${MIN_WORDS_PER_CATEGORY}+ unique words`, () => {
    expect(category.words.length).toBeGreaterThanOrEqual(MIN_WORDS_PER_CATEGORY);
    const words = category.words.map((entry) => entry.word.toLowerCase());
    expect(new Set(words).size).toBe(words.length);
  });

  it(`gives every word ${MIN_SIMILAR_WORDS}+ different similar words`, () => {
    for (const entry of category.words) {
      const similar = new Set(entry.similar.map((word) => word.toLowerCase()));
      expect(similar.size, entry.word).toBeGreaterThanOrEqual(MIN_SIMILAR_WORDS);
      expect(similar.has(entry.word.toLowerCase()), entry.word).toBe(false);
    }
  });

  it(`gives every word ${MIN_CLUE_WORDS}–${MAX_CLUE_WORDS} clue words and a hint, none naming the word or a pack`, () => {
    for (const entry of category.words) {
      expect(entry.clues.length, entry.word).toBeGreaterThanOrEqual(MIN_CLUE_WORDS);
      expect(entry.clues.length, entry.word).toBeLessThanOrEqual(MAX_CLUE_WORDS);
      expect(entry.hint.length, entry.word).toBeGreaterThan(0);
      expect(sameWord(entry.hint, entry.word), entry.word).toBe(false);
      for (const word of [...entry.clues, entry.hint]) {
        expect(isPackNameWord(word), `${entry.word}: ${word}`).toBe(false);
      }
    }
  });
});
