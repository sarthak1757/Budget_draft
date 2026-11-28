import type { AvatarId } from "./avatars";

// Series mode for online rooms: "Best of 3". A pure scoreboard kept next to
// the games; the games themselves are played exactly as before.
//
// Rules:
// - A game's winners are its stats winners (highest team score). In a tie,
//   every tied player gets a win.
// - The series ends as soon as someone has a majority of the games (2 of 3),
//   or once all the games have been played. The most wins takes it; a tie
//   for most wins is a shared series win.
// - Someone who gets a seat partway through (a spectator seated on Rematch)
//   starts on 0 wins.

export const SERIES_LENGTHS = [1, 3] as const;
export type SeriesLength = (typeof SERIES_LENGTHS)[number];

export interface SeriesPlayer {
  id: string;
  name: string;
  avatar?: AvatarId;
  wins: number;
}

export interface SeriesState {
  bestOf: SeriesLength;
  gamesPlayed: number;
  players: SeriesPlayer[]; // everyone who has played a game in this series, in the order they first played
  winnerIds: string[]; // empty until the series is over; more than one = shared
}

export interface SeriesGamePlayer {
  id: string;
  name: string;
  avatar?: AvatarId | undefined;
}

export function startSeries(bestOf: SeriesLength): SeriesState {
  return { bestOf, gamesPlayed: 0, players: [], winnerIds: [] };
}

// 2 for a best of 3.
export function winsNeeded(bestOf: SeriesLength): number {
  return Math.floor(bestOf / 2) + 1;
}

export function isSeriesOver(series: SeriesState): boolean {
  return series.winnerIds.length > 0;
}

// The game number about to be played (or being played), counting from 1.
export function currentGameNumber(series: SeriesState): number {
  return isSeriesOver(series) ? series.gamesPlayed : series.gamesPlayed + 1;
}

// Adds one finished game. Returns a new series; an already finished series is returned unchanged.
export function recordSeriesGame(series: SeriesState, players: SeriesGamePlayer[], statsWinnerIds: string[]): SeriesState {
  if (isSeriesOver(series)) {
    return series;
  }
  const byId = new Map<string, SeriesPlayer>();
  const ordered: SeriesPlayer[] = [];
  for (const player of series.players) {
    const copy = { ...player };
    byId.set(copy.id, copy);
    ordered.push(copy);
  }
  for (const player of players) {
    const existing = byId.get(player.id);
    if (existing) {
      // Names and avatars can change between games (the lobby avatar picker).
      existing.name = player.name;
      if (player.avatar !== undefined) existing.avatar = player.avatar;
      continue;
    }
    const added: SeriesPlayer = {
      id: player.id,
      name: player.name,
      wins: 0,
      ...(player.avatar === undefined ? {} : { avatar: player.avatar }),
    };
    byId.set(added.id, added);
    ordered.push(added);
  }
  for (const id of statsWinnerIds) {
    const winner = byId.get(id);
    if (winner) {
      winner.wins += 1;
    }
  }

  const gamesPlayed = series.gamesPlayed + 1;
  let mostWins = 0;
  for (const player of ordered) {
    mostWins = Math.max(mostWins, player.wins);
  }
  const decided = mostWins >= winsNeeded(series.bestOf) || gamesPlayed >= series.bestOf;
  const winnerIds = decided ? ordered.filter((player) => player.wins === mostWins).map((player) => player.id) : [];
  return { bestOf: series.bestOf, gamesPlayed, players: ordered, winnerIds };
}

// Best first; players with the same number of wins keep the order they joined in.
export function seriesStandings(series: SeriesState): SeriesPlayer[] {
  return [...series.players].sort((a, b) => b.wins - a.wins);
}
