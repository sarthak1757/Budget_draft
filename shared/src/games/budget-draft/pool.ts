import type { Item } from "../../types/item";
import { shuffle } from "./shuffle";

// The match pool: the items one game draws from its category. Only these are
// revealed, in random order, and everyone draws from the same pool.

export interface PoolSize {
  size: number; // how many items this game draws
  categorySize: number; // how many the category has
  raised: boolean; // true when the host's size was too small for everyone's slots
}

// The host picks 10, 20 or 30. Every slot must be fillable, so it's raised to
// players × slots when that's more, and it can't be more than the category has.
export function effectivePoolSize(poolSize: number, playerCount: number, slotCount: number, categorySize: number): PoolSize {
  const needed = playerCount * slotCount;
  const raised = needed > poolSize;
  const size = Math.min(categorySize, Math.max(poolSize, needed));
  return { size, categorySize, raised: raised && categorySize > poolSize };
}

// Draws this game's pool: `size` different items in random order. Uses the
// game's random, so a seeded game (the Daily Challenge, a server replay)
// always draws the same pool.
export function drawMatchPool(items: readonly Item[], size: number, random: () => number): Item[] {
  return shuffle(items, random).slice(0, size);
}
