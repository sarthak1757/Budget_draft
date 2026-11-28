import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { GameStats } from "@budget-draft/shared";
import { createApp } from "../../app";
import { GameResultModel, type GameResultDoc, type TeamItemSnapshot } from "../../models/GameResult";
import { RoomStore } from "../../rooms/roomStore";
import { startMemoryMongo } from "../../test/memoryMongo";

let stopMongo: () => Promise<void>;
const app = createApp({ clientUrl: "http://localhost:5173", adminPassword: "test-admin-password", rooms: new RoomStore() });

beforeAll(async () => {
  stopMongo = await startMemoryMongo();
});

afterAll(async () => {
  await stopMongo();
});

function pick(name: string, price: number, rating: number): TeamItemSnapshot {
  return { name, price, rating, tag: "T", isBench: false };
}
const bench: TeamItemSnapshot = { name: "Bench Player", price: 0, rating: 10, tag: "Bench", isBench: true };

// A saved game with one human team per list of picks.
async function saveGame(categorySlug: string, teams: TeamItemSnapshot[][], countsForLeaderboard = true): Promise<void> {
  const doc: GameResultDoc = {
    mode: countsForLeaderboard ? "online" : "local",
    categorySlug,
    settings: { startingBudget: 20, slotCount: 5 },
    players: teams.map((team, index) => ({
      playerId: `p${index}`,
      name: `P${index}`,
      isBot: false,
      budgetLeft: 0,
      team,
      ratingTotal: 0,
      leftoverBonus: 0,
      total: 0,
      votesReceived: 0,
    })),
    statsWinnerIds: [],
    voteWinnerIds: [],
    votingHeld: false,
    countsForLeaderboard,
    playedAt: new Date(),
  };
  await GameResultModel.create(doc);
}

async function getStats(): Promise<GameStats> {
  const res = await request(app).get("/api/stats");
  expect(res.status).toBe(200);
  return res.body as GameStats;
}

describe("GET /api/stats", () => {
  beforeEach(async () => {
    await GameResultModel.deleteMany({});
  });

  it("is empty with no games", async () => {
    expect(await getStats()).toEqual({ gamesCounted: 0, mostBought: [], bestValue: [], popularCategories: [] });
  });

  it("counts ranked online games only and leaves out bench players", async () => {
    await saveGame("cricket", [[pick("Kohli", 8, 90), bench], [pick("Kohli", 6, 90)]]);
    await saveGame("cricket", [[pick("Kohli", 7, 90)], [pick("Dhoni", 5, 85)]]);
    await saveGame("football", [[pick("Messi", 9, 95)]]);
    // A pass-and-play game: saved, but not part of the stats.
    await saveGame("cricket", [[pick("Kohli", 1, 90), pick("Dhoni", 1, 85)]], false);

    const stats = await getStats();
    expect(stats.gamesCounted).toBe(3);
    expect(stats.mostBought[0]).toEqual({ name: "Kohli", categorySlug: "cricket", timesBought: 3, averagePrice: 7, averageRating: 90 });
    expect(stats.mostBought.map((item) => item.name)).not.toContain("Bench Player");
    expect(stats.popularCategories).toEqual([
      { categorySlug: "cricket", games: 2 },
      { categorySlug: "football", games: 1 },
    ]);
  });

  it("ranks best value by rating per dollar, among items bought often enough", async () => {
    await saveGame("cricket", [
      [pick("Kohli", 8, 90), pick("Pujara", 2, 64)],
      [pick("Kohli", 10, 90), pick("Pujara", 2, 64)],
    ]);
    await saveGame("cricket", [[pick("Kohli", 9, 90), pick("Pujara", 3, 64)], [pick("Steal", 1, 80)]]);

    const stats = await getStats();
    // "Steal" was bought once: too few times to count.
    expect(stats.bestValue.map((item) => item.name)).toEqual(["Pujara", "Kohli"]);
    expect(stats.bestValue[0]).toMatchObject({ timesBought: 3, averagePrice: 2.3, ratingPerDollar: 27.4 });
  });

  it("keeps items with the same name in different categories apart", async () => {
    await saveGame("anime", [[pick("Goku", 9, 95)]]);
    await saveGame("superheroes", [[pick("Goku", 4, 60)]]);
    const stats = await getStats();
    expect(stats.mostBought).toHaveLength(2);
  });
});
