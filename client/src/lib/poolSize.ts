import { effectivePoolSize } from "@budget-draft/shared";

export interface PoolSummary {
  summary: string; // "Pool: 20 of 48 items"
  note: string | null; // why it isn't the size the host picked, if it isn't
}

// What the lobby and setup page say about the match pool. categorySize is
// null while the category is still loading.
export function describePool(poolSize: number, playerCount: number, slotCount: number, categorySize: number | null): PoolSummary {
  if (categorySize === null) {
    return { summary: `Pool: ${poolSize} items`, note: null };
  }
  const { size, raised } = effectivePoolSize(poolSize, playerCount, slotCount, categorySize);
  const needed = playerCount * slotCount;
  let note: string | null = null;
  if (raised) {
    note = `Raised from ${poolSize} to ${size}: ${playerCount} players × ${slotCount} slots need ${needed} items.`;
  }
  if (categorySize < needed) {
    note = `This category only has ${categorySize} items for ${needed} slots, so some slots will get a $0 bench player.`;
  }
  return { summary: `Pool: ${size} of ${categorySize} items`, note };
}
