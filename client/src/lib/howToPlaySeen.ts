import type { GameType } from "@budget-draft/shared";

// Whether this browser has seen a game's how-to-play cards. Separate from the
// cards themselves, so checking it doesn't load them.
// Budget Draft keeps its original key, so returning players aren't shown the cards again.
const SEEN_KEYS: Record<GameType, string> = {
  "budget-draft": "budget-draft:seen-how-to-play",
  spy: "gameverse:spy:seen-how-to-play",
};

// `storage` is a parameter so tests can pass a fake one.
export function hasSeenHowToPlay(storage: Storage = localStorage, game: GameType = "budget-draft"): boolean {
  try {
    return storage.getItem(SEEN_KEYS[game]) === "true";
  } catch {
    return true; // storage blocked: don't pop up on every page load
  }
}

export function markHowToPlaySeen(storage: Storage = localStorage, game: GameType = "budget-draft"): void {
  try {
    storage.setItem(SEEN_KEYS[game], "true");
  } catch {
    // ignore
  }
}
