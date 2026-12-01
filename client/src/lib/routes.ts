import { gamePath, type GameType } from "@budget-draft/shared";

// Every game lives under its own path. Lobby pages (/join, /admin) are shared.
export const BD = gamePath("budget-draft");
export const SPY = gamePath("spy");

export function roomPath(gameType: GameType, code: string): string {
  return `${gamePath(gameType)}/room/${code}`;
}

// Which game a page belongs to, from its path, or null for the hub and shared pages.
export function gameFromPath(pathname: string): GameType | null {
  if (pathname === BD || pathname.startsWith(`${BD}/`)) {
    return "budget-draft";
  }
  if (pathname === SPY || pathname.startsWith(`${SPY}/`)) {
    return "spy";
  }
  return null;
}

// Paths Budget Draft used before GameVerse. Old links and installed apps
// still open them, so they redirect to the same page under /budget-draft.
export const LEGACY_BUDGET_DRAFT_PATHS = [
  "/new/*",
  "/play",
  "/results",
  "/room/:code",
  "/daily",
  "/leaderboard",
  "/stats",
  "/games",
  "/games/:id",
] as const;
