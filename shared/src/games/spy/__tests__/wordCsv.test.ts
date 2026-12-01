import { describe, expect, it } from "vitest";
import { parseSpyWordsCsv, spyWordsToCsv } from "../wordCsv";

describe("Spy word CSV", () => {
  it("round-trips words with their similar words", () => {
    const words = [
      { word: "Mango", similar: ["Papaya", "Peach", "Apricot"] },
      { word: "Dragon Fruit", similar: ["Kiwi", "Lychee", "Passion Fruit"] },
    ];
    const csv = spyWordsToCsv(words);
    expect(csv.split("\r\n")[1]).toBe("Mango,Papaya|Peach|Apricot");
    expect(parseSpyWordsCsv(csv)).toEqual({ ok: true, words });
  });

  it("lists every bad line, and imports nothing", () => {
    const result = parseSpyWordsCsv("word,similar\nMango,Papaya|Peach\nKiwi,Lime|Fig|Guava\nkiwi,A|B|C\n,A|B|C\n");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.line)).toEqual([2, 4, 5]);
      expect(result.errors[0]?.message).toMatch(/at least 3 similar/);
      expect(result.errors[1]?.message).toMatch(/already on line 3/);
    }
    expect(parseSpyWordsCsv("name,price\nA,1\n")).toMatchObject({ ok: false });
  });
});
