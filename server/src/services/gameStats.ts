import { STATS_LIST_LENGTH, STATS_MIN_PICKS, type GameStats } from "@budget-draft/shared";
import { GameResultModel } from "../models/GameResult";

// Rounds to 1 decimal place inside the pipeline.
function round1(expression: unknown) {
  return { $round: [expression, 1] };
}

// The stats page, in one aggregation over ranked online games
// (countsForLeaderboard: online, not a custom list). Bench players are
// left out: nobody picked them.
export async function getGameStats(): Promise<GameStats> {
  const [result] = await GameResultModel.aggregate<{
    games: { count: number }[];
    items: GameStats["mostBought"];
    bestValue: GameStats["bestValue"];
    popularCategories: GameStats["popularCategories"];
  }>([
    { $match: { countsForLeaderboard: true } },
    {
      $facet: {
        games: [{ $count: "count" }],
        popularCategories: [
          { $group: { _id: "$categorySlug", games: { $sum: 1 } } },
          { $sort: { games: -1, _id: 1 } },
          { $limit: STATS_LIST_LENGTH },
          { $project: { _id: 0, categorySlug: "$_id", games: 1 } },
        ],
        items: [
          { $unwind: "$players" },
          { $unwind: "$players.team" },
          { $match: { "players.team.isBench": false } },
          {
            $group: {
              _id: { categorySlug: "$categorySlug", name: "$players.team.name" },
              timesBought: { $sum: 1 },
              averagePrice: { $avg: "$players.team.price" },
              averageRating: { $avg: "$players.team.rating" },
            },
          },
          { $sort: { timesBought: -1, averageRating: -1, "_id.name": 1 } },
          { $limit: STATS_LIST_LENGTH },
          {
            $project: {
              _id: 0,
              name: "$_id.name",
              categorySlug: "$_id.categorySlug",
              timesBought: 1,
              averagePrice: round1("$averagePrice"),
              averageRating: round1("$averageRating"),
            },
          },
        ],
        bestValue: [
          { $unwind: "$players" },
          { $unwind: "$players.team" },
          { $match: { "players.team.isBench": false, "players.team.price": { $gt: 0 } } },
          {
            $group: {
              _id: { categorySlug: "$categorySlug", name: "$players.team.name" },
              timesBought: { $sum: 1 },
              averagePrice: { $avg: "$players.team.price" },
              averageRating: { $avg: "$players.team.rating" },
            },
          },
          { $match: { timesBought: { $gte: STATS_MIN_PICKS } } },
          { $addFields: { ratingPerDollar: { $divide: ["$averageRating", "$averagePrice"] } } },
          { $sort: { ratingPerDollar: -1, timesBought: -1, "_id.name": 1 } },
          { $limit: STATS_LIST_LENGTH },
          {
            $project: {
              _id: 0,
              name: "$_id.name",
              categorySlug: "$_id.categorySlug",
              timesBought: 1,
              averagePrice: round1("$averagePrice"),
              averageRating: round1("$averageRating"),
              ratingPerDollar: round1("$ratingPerDollar"),
            },
          },
        ],
      },
    },
  ]);

  return {
    gamesCounted: result?.games[0]?.count ?? 0,
    mostBought: result?.items ?? [],
    bestValue: result?.bestValue ?? [],
    popularCategories: result?.popularCategories ?? [],
  };
}
