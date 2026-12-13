import { describe, expect, it } from "vitest";
import { parseSpyWordsCsv, spyWordsToCsv } from "../wordCsv";

describe("Spy word CSV", () => {
  it("round-trips words with their similar words, clue words and hint", () => {
    const words = [
      { word: "Mango", similar: ["Papaya", "Peach", "Apricot"], clues: ["Alphonso", "Summer", "Yellow", "Pulp", "Juicy"], hint: "Royal" },
      {
        word: "Dragon Fruit",
        similar: ["Kiwi", "Lychee", "Passion Fruit"],
        clues: ["Pink", "Seeds", "Exotic", "Scales", "Cactus"],
        hint: "Exotic",
      },
    ];
    const csv = spyWordsToCsv(words);
    expect(csv.split("\r\n")[0]).toBe("word,similar,clues,hint");
    expect(csv.split("\r\n")[1]).toBe("Mango,Papaya|Peach|Apricot,Alphonso|Summer|Yellow|Pulp|Juicy,Royal");
    expect(parseSpyWordsCsv(csv)).toEqual({ ok: true, words });
  });

  it("lists every bad line, and imports nothing", () => {
    const clues = "Green|Fuzzy|Seeds|Brown|Tangy";
    const result = parseSpyWordsCsv(
      `word,similar,clues,hint\nMango,Papaya|Peach,${clues},Royal\nKiwi,Lime|Fig|Guava,${clues},Fuzzy\nkiwi,A|B|C,${clues},Fuzzy\n,A|B|C,${clues},Fuzzy\n`,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.line)).toEqual([2, 4, 5]);
      expect(result.errors[0]?.message).toMatch(/at least 3 similar/);
      expect(result.errors[1]?.message).toMatch(/already on line 3/);
    }
    expect(parseSpyWordsCsv("name,price\nA,1\n")).toMatchObject({ ok: false });
    // An old two-column file is refused with a clear message.
    expect(parseSpyWordsCsv("word,similar\nKiwi,Lime|Fig|Guava\n")).toMatchObject({
      ok: false,
      errors: [{ message: "The first line must name the columns: word,similar,clues,hint" }],
    });
  });
});
