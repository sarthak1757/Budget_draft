import { describe, expect, it } from "vitest";
import { MIN_SIMILAR_WORDS, MIN_WORDS_PER_CATEGORY, SPY_CATEGORY_SLUGS } from "@budget-draft/shared";
import { listSpySeedFiles, loadAllSpySeedFiles, loadSpySeedFile } from "../spyWords";

const files = listSpySeedFiles();

describe("Spy seed folder", () => {
  it("has one file for every Spy category", () => {
    const slugs = loadAllSpySeedFiles().map((category) => category.slug);
    expect([...slugs].sort()).toEqual([...SPY_CATEGORY_SLUGS].sort());
  });

  it("never uses the same word in two categories", () => {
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
});
