import type { SpyPhase } from "../games/spy/types";
import type { GameType } from "../lobby/gameTypes";
import type { AvatarId } from "../games/budget-draft/avatars";
import type { CsvLineError } from "../games/budget-draft/itemCsv";
import type { DraftStyle, GameMode, Phase } from "./game";

// Response shapes for the REST API, shared so the client and server agree.

export interface ApiError {
  error: string;
  lineErrors?: CsvLineError[]; // CSV import: every problem, by line
}

// POST /api/admin/categories/:slug/import
export interface ImportItemsPayload {
  csv: string;
}
export interface ImportItemsResponse {
  added: number;
  updated: number;
}

export interface CreateRoomResponse {
  code: string;
}

export interface RoomInfo {
  code: string;
  gameType: GameType;
  categorySlug: string;
  phase: "lobby" | Phase | SpyPhase;
  playerCount: number;
  maxPlayers: number;
  joinable: boolean; // false once the game has started or the room is full
  watchable: boolean; // the game has started and there's room to watch it
  requiresPin: boolean; // private room: newcomers need the host's PIN
}

// A finished game as stored on the server, for "My games".
export interface SavedGamePlayer {
  playerId: string;
  name: string;
  isBot: boolean;
  avatar?: AvatarId;
  budgetLeft: number;
  team: { name: string; price: number; rating: number; tag: string; isBench: boolean }[];
  ratingTotal: number;
  leftoverBonus: number;
  total: number;
  votesReceived: number;
}

export interface SavedGame {
  id: string;
  mode: GameMode;
  categorySlug: string;
  draftStyle: DraftStyle;
  playedAt: string; // ISO date
  players: SavedGamePlayer[];
  statsWinnerIds: string[];
  voteWinnerIds: string[];
  votingHeld: boolean;
}

export interface SaveResultResponse {
  ok: true;
  id: string;
}

export interface LeaderboardEntry {
  name: string;
  wins: number;
  gamesPlayed: number;
  bestScore: number | null; // Classic games with no extras only; null if none played
}

// GET /api/stats: what people pick in ranked online games.
export interface ItemStat {
  name: string;
  categorySlug: string;
  timesBought: number;
  averagePrice: number; // what was paid, after auctions and discounts; 1 decimal
  averageRating: number; // 1 decimal
}

export interface BestValueStat extends ItemStat {
  ratingPerDollar: number; // averageRating / averagePrice; 1 decimal
}

export interface CategoryStat {
  categorySlug: string;
  games: number;
}

export interface GameStats {
  gamesCounted: number;
  mostBought: ItemStat[];
  bestValue: BestValueStat[]; // only items bought at least STATS_MIN_PICKS times
  popularCategories: CategoryStat[];
}

export interface DailyResultResponse {
  total: number;
  rank: number; // 1 = best score so far today
  players: number; // how many have played this daily
}

export interface DailyLeaderboardEntry {
  name: string;
  total: number;
  beatBot: boolean;
}

export interface DailyLeaderboard {
  dateKey: string;
  number: number; // "Budget Draft #12"
  entries: DailyLeaderboardEntry[];
}
