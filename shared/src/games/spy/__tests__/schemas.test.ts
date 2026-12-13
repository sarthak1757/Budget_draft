import { describe, expect, it } from "vitest";
import { createRoomSchema } from "../../../schemas";
import { SPY_CATEGORY_SLUGS } from "../categories";
import { DEFAULT_SPY_SETTINGS } from "../constants";
import { seedSpyCategorySchema, spySettingsSchema, spyWordSchema } from "../schemas";

const CLUES = ["One", "Two", "Three", "Four", "Five"];
const MANGO = {
  word: "Mango",
  similar: ["Papaya", "Peach", "Apricot"],
  clues: ["Alphonso", "Summer", "Yellow", "Pulp", "Juicy"],
  hint: "Royal",
};

function words(count: number) {
  return Array.from({ length: count }, (_, index) => ({ word: `Word ${index}`, similar: ["A", "B", "C"], clues: CLUES, hint: "Vague" }));
}

describe("Spy schemas", () => {
  it("accept the default settings and reject odd timers", () => {
    expect(spySettingsSchema.safeParse(DEFAULT_SPY_SETTINGS).success).toBe(true);
    expect(spySettingsSchema.safeParse({ ...DEFAULT_SPY_SETTINGS, clueSeconds: 25 }).success).toBe(false);
    // There's no category to pick: an old client's categorySlug is just dropped.
    expect(spySettingsSchema.parse({ ...DEFAULT_SPY_SETTINGS, categorySlug: "fruits" })).not.toHaveProperty("categorySlug");
    expect(spySettingsSchema.safeParse({ ...DEFAULT_SPY_SETTINGS, spyCount: 5 }).success).toBe(true);
    expect(spySettingsSchema.safeParse({ ...DEFAULT_SPY_SETTINGS, spyCount: 6 }).success).toBe(false);
  });

  it("need 3+ different similar words, none of them the word itself", () => {
    expect(spyWordSchema.safeParse({ ...MANGO, similar: ["Papaya", "Peach"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, similar: ["Papaya", "Peach", "mango"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, similar: ["Papaya", "Peach", "papaya"] }).success).toBe(false);
    expect(spyWordSchema.safeParse(MANGO).success).toBe(true);
  });

  it("need 5–10 one-word clue words and a hint, none containing the word or naming a pack", () => {
    expect(spyWordSchema.safeParse({ ...MANGO, clues: MANGO.clues.slice(0, 4) }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, clues: [...CLUES, "Six", "Seven", "Eight", "Nine", "Ten", "Eleven"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, clues: [...MANGO.clues.slice(0, 4), "Mangoes"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, clues: [...MANGO.clues.slice(0, 4), "Two words"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, clues: [...MANGO.clues.slice(0, 4), "summer"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, clues: [...MANGO.clues.slice(0, 4), "Fruit"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, hint: "Fruits" }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, hint: "Indian Food" }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, hint: "mango" }).success).toBe(false);
    expect(spyWordSchema.safeParse({ ...MANGO, hint: "" }).success).toBe(false);
  });

  it("let the host turn word packs off, but not all of them", () => {
    expect(spySettingsSchema.parse({ ...DEFAULT_SPY_SETTINGS, excludedPacks: undefined }).excludedPacks).toEqual([]);
    expect(spySettingsSchema.parse({ ...DEFAULT_SPY_SETTINGS, excludedPacks: ["anime", "anime", "tech"] }).excludedPacks).toEqual([
      "anime",
      "tech",
    ]);
    expect(spySettingsSchema.safeParse({ ...DEFAULT_SPY_SETTINGS, excludedPacks: ["nope"] }).success).toBe(false);
    expect(spySettingsSchema.safeParse({ ...DEFAULT_SPY_SETTINGS, excludedPacks: [...SPY_CATEGORY_SLUGS] }).success).toBe(false);
  });

  it("need 50+ words per seed category, with no duplicates", () => {
    expect(seedSpyCategorySchema.safeParse({ slug: "fruits", words: words(49) }).success).toBe(false);
    expect(seedSpyCategorySchema.safeParse({ slug: "fruits", words: words(50) }).success).toBe(true);
    const duplicated = [...words(50), { word: "word 3", similar: ["A", "B", "C"], clues: CLUES, hint: "Vague" }];
    expect(seedSpyCategorySchema.safeParse({ slug: "fruits", words: duplicated }).success).toBe(false);
  });

  it("create Budget Draft rooms as before, or Spy rooms", () => {
    expect(createRoomSchema.safeParse({ categorySlug: "football" }).success).toBe(true);
    expect(createRoomSchema.safeParse({ gameType: "spy" }).success).toBe(true);
    expect(createRoomSchema.safeParse({ gameType: "chess" }).success).toBe(false);
  });
});
