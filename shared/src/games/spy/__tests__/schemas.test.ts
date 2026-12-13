import { describe, expect, it } from "vitest";
import { createRoomSchema } from "../../../schemas";
import { DEFAULT_SPY_SETTINGS } from "../constants";
import { seedSpyCategorySchema, spySettingsSchema, spyWordSchema } from "../schemas";

function words(count: number) {
  return Array.from({ length: count }, (_, index) => ({ word: `Word ${index}`, similar: ["A", "B", "C"] }));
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
    expect(spyWordSchema.safeParse({ word: "Mango", similar: ["Papaya", "Peach"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ word: "Mango", similar: ["Papaya", "Peach", "mango"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ word: "Mango", similar: ["Papaya", "Peach", "papaya"] }).success).toBe(false);
    expect(spyWordSchema.safeParse({ word: "Mango", similar: ["Papaya", "Peach", "Apricot"] }).success).toBe(true);
  });

  it("need 50+ words per seed category, with no duplicates", () => {
    expect(seedSpyCategorySchema.safeParse({ slug: "fruits", words: words(49) }).success).toBe(false);
    expect(seedSpyCategorySchema.safeParse({ slug: "fruits", words: words(50) }).success).toBe(true);
    const duplicated = [...words(50), { word: "word 3", similar: ["A", "B", "C"] }];
    expect(seedSpyCategorySchema.safeParse({ slug: "fruits", words: duplicated }).success).toBe(false);
  });

  it("create Budget Draft rooms as before, or Spy rooms", () => {
    expect(createRoomSchema.safeParse({ categorySlug: "football" }).success).toBe(true);
    expect(createRoomSchema.safeParse({ gameType: "spy" }).success).toBe(true);
    expect(createRoomSchema.safeParse({ gameType: "chess" }).success).toBe(false);
  });
});
