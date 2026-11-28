import { describe, expect, it } from "vitest";
import { currentGameNumber, isSeriesOver, recordSeriesGame, seriesStandings, startSeries, winsNeeded } from "../series";

const ana = { id: "ana", name: "Ana" };
const ben = { id: "ben", name: "Ben" };
const cal = { id: "cal", name: "Cal" };

describe("best of 3", () => {
  it("needs 2 wins", () => {
    expect(winsNeeded(3)).toBe(2);
    expect(winsNeeded(1)).toBe(1);
  });

  it("ends 2-0 after two games", () => {
    let series = startSeries(3);
    expect(currentGameNumber(series)).toBe(1);
    series = recordSeriesGame(series, [ana, ben], ["ana"]);
    expect(isSeriesOver(series)).toBe(false);
    expect(currentGameNumber(series)).toBe(2);
    series = recordSeriesGame(series, [ana, ben], ["ana"]);
    expect(series.winnerIds).toEqual(["ana"]);
    expect(series.gamesPlayed).toBe(2);
    expect(currentGameNumber(series)).toBe(2);
  });

  it("goes to a third game at 1-1", () => {
    let series = startSeries(3);
    series = recordSeriesGame(series, [ana, ben], ["ana"]);
    series = recordSeriesGame(series, [ana, ben], ["ben"]);
    expect(isSeriesOver(series)).toBe(false);
    series = recordSeriesGame(series, [ana, ben], ["ben"]);
    expect(series.winnerIds).toEqual(["ben"]);
    expect(seriesStandings(series).map((p) => [p.id, p.wins])).toEqual([
      ["ben", 2],
      ["ana", 1],
    ]);
  });

  it("gives every tied player a win", () => {
    let series = startSeries(3);
    series = recordSeriesGame(series, [ana, ben], ["ana", "ben"]);
    expect(series.players.map((p) => p.wins)).toEqual([1, 1]);
    // Both reach 2 in the same tied game: a shared series win.
    series = recordSeriesGame(series, [ana, ben], ["ana", "ben"]);
    expect(series.winnerIds).toEqual(["ana", "ben"]);
  });

  it("stops after 3 games even if nobody has 2 wins", () => {
    let series = startSeries(3);
    series = recordSeriesGame(series, [ana, ben, cal], ["ana"]);
    series = recordSeriesGame(series, [ana, ben, cal], ["ben"]);
    series = recordSeriesGame(series, [ana, ben, cal], ["cal"]);
    expect(series.gamesPlayed).toBe(3);
    expect(series.winnerIds).toEqual(["ana", "ben", "cal"]);
  });

  it("starts a player seated partway through on 0", () => {
    let series = startSeries(3);
    series = recordSeriesGame(series, [ana, ben], ["ana"]);
    series = recordSeriesGame(series, [ana, ben, cal], ["cal"]);
    expect(series.players.map((p) => [p.id, p.wins])).toEqual([
      ["ana", 1],
      ["ben", 0],
      ["cal", 1],
    ]);
  });

  it("ignores games after the series is over", () => {
    let series = startSeries(3);
    series = recordSeriesGame(series, [ana, ben], ["ana"]);
    series = recordSeriesGame(series, [ana, ben], ["ana"]);
    expect(recordSeriesGame(series, [ana, ben], ["ben"])).toBe(series);
  });

  it("doesn't change the series it was given", () => {
    const series = startSeries(3);
    const after = recordSeriesGame(series, [ana, ben], ["ana"]);
    expect(series.players).toEqual([]);
    expect(after.players[0]?.wins).toBe(1);
  });

  it("a best of 1 ends after one game", () => {
    const series = recordSeriesGame(startSeries(1), [ana, ben], ["ben"]);
    expect(series.winnerIds).toEqual(["ben"]);
  });
});
