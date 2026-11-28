import { describe, expect, it } from "vitest";
import { itemsToCsv, parseCsv, parseItemsCsv } from "./itemCsv";

describe("parseCsv", () => {
  it("handles quotes, commas, line breaks and blank lines", () => {
    const rows = parseCsv('a,b\r\n"x, y","say ""hi"""\n\n"two\nlines",z\n');
    expect(rows).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 2, cells: ["x, y", 'say "hi"'] },
      { line: 4, cells: ["two\nlines", "z"] },
    ]);
  });

  it("ignores Excel's byte order mark", () => {
    expect(parseCsv("﻿name\nChess")[0]?.cells).toEqual(["name"]);
  });
});

describe("parseItemsCsv", () => {
  it("reads items, in any column order, with an optional emoji", () => {
    const result = parseItemsCsv("tag,name,rating,price,emoji\nStrategy,Chess,95,9,♟️\nParty,Charades,60,2,\n");
    expect(result).toEqual({
      ok: true,
      items: [
        { name: "Chess", price: 9, rating: 95, tag: "Strategy", emoji: "♟️" },
        { name: "Charades", price: 2, rating: 60, tag: "Party" },
      ],
    });
  });

  it("lists every problem with its line number", () => {
    const result = parseItemsCsv(
      "name,price,rating,tag\nChess,9,95,Strategy\n,3,50,Party\nGo,11,90,Strategy\nchess,4,70,Strategy\nRisk,4,abc,War\n",
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((error) => error.line)).toEqual([3, 4, 5, 6]);
    expect(result.errors[1]?.message).toMatch(/^price:/);
    expect(result.errors[2]?.message).toBe('"chess" is already on line 2');
  });

  it("checks tags against the category's roles", () => {
    const result = parseItemsCsv("name,price,rating,tag\nKohli,9,95,Batter\nBumrah,9,94,Pacer\n", ["Batter", "Bowler"]);
    expect(result).toEqual({ ok: false, errors: [{ line: 3, message: 'tag: "Pacer" must be one of: Batter, Bowler' }] });
  });

  it("needs a header with the columns", () => {
    const result = parseItemsCsv("Chess,9,95,Strategy\n");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.message).toMatch(/missing/);
    expect(parseItemsCsv("").ok).toBe(false);
  });

  it("imports its own export unchanged, formula guard included", () => {
    const items = [
      { name: 'The "Big" One, really', price: 5, rating: 70, tag: "Misc" },
      { name: "=SUM(A1)", price: 1, rating: 10, tag: "-Odd", emoji: "🎲" },
    ];
    const csv = itemsToCsv(items);
    expect(csv).toContain("'=SUM(A1)");
    expect(parseItemsCsv(csv)).toEqual({ ok: true, items });
  });
});
