import type { GameState } from "../../types/game";
import { pricePaid, type Item } from "../../types/item";
import { POOL_BLOCK_SIZE, POOL_PER_ROLE } from "./constants";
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
// always draws the same pool. With Balanced team on (`roles` not empty) the
// pool is built in blocks of 10, so every role turns up often enough.
export function drawMatchPool(items: readonly Item[], size: number, random: () => number, roles: readonly string[] = []): Item[] {
  if (roles.length === 0) {
    return shuffle(items, random).slice(0, size);
  }
  return shuffle(buildBalancedBlocks(items, size, random, roles).flat(), random);
}

// Balanced team: each block of 10 has 2 items of every role (cricket: 2
// wicket-keepers, 2 batters, 2 bowlers, 2 all-rounders) plus random items
// from any role to make 10. With 5 roles that's 2 each and none random; with
// more than 5, 1 each. A pool raised to a size that isn't a multiple of 10
// ends with a smaller block: as many random items as its share, the rest
// one per role, going round the roles in random order. No item is drawn
// twice, and when a role runs out, a random item takes its place.
export function buildBalancedBlocks(items: readonly Item[], size: number, random: () => number, roles: readonly string[]): Item[][] {
  const shuffled = shuffle(items, random);
  const used = new Set<string>();
  const take = (candidates: readonly Item[]): Item | undefined => {
    const item = candidates.find((candidate) => !used.has(candidate.id));
    if (item !== undefined) {
      used.add(item.id);
    }
    return item;
  };
  const takeRandom = () => take(shuffled);
  const takeRole = (role: string) => take(shuffled.filter((item) => item.tag === role)) ?? takeRandom();

  const perRole = Math.min(POOL_PER_ROLE, Math.floor(POOL_BLOCK_SIZE / roles.length));
  const randomPerBlock = POOL_BLOCK_SIZE - perRole * roles.length;
  const blocks: Item[][] = [];
  for (let start = 0; start < Math.min(size, items.length); start += POOL_BLOCK_SIZE) {
    const blockSize = Math.min(POOL_BLOCK_SIZE, size - start, items.length - start);
    const picks: (Item | undefined)[] = [];
    if (blockSize === POOL_BLOCK_SIZE) {
      for (const role of roles) {
        for (let copy = 0; copy < perRole; copy++) {
          picks.push(takeRole(role));
        }
      }
      for (let extra = 0; extra < randomPerBlock; extra++) {
        picks.push(takeRandom());
      }
    } else {
      const randomCount = Math.floor((blockSize * randomPerBlock) / POOL_BLOCK_SIZE);
      const roleOrder = shuffle(roles, random);
      for (let pick = 0; pick < blockSize - randomCount; pick++) {
        picks.push(takeRole(roleOrder[pick % roleOrder.length] as string));
      }
      for (let extra = 0; extra < randomCount; extra++) {
        picks.push(takeRandom());
      }
    }
    blocks.push(picks.filter((item): item is Item => item !== undefined));
  }
  return blocks;
}

// What happened to each item of the pool, for the results. In the order they
// came up; the ones after the last revealed item were never reached.
export interface PoolEntry {
  item: Item;
  outcome: "bought" | "discarded" | "not-reached"; // discarded includes vetoed
  playerId: string | null; // who got it
  paidPrice: number | null; // what they paid
}

export function summarizeMatchPool(state: Pick<GameState, "matchPool" | "itemPool" | "currentItem" | "players">): PoolEntry[] {
  const owners = new Map<string, { playerId: string; paidPrice: number }>();
  for (const player of state.players) {
    for (const item of player.team) {
      if (item !== null && item.isBench !== true) {
        owners.set(item.id, { playerId: player.id, paidPrice: pricePaid(item) });
      }
    }
  }
  const revealed = state.matchPool.length - state.itemPool.length - (state.currentItem === null ? 0 : 1);
  return state.matchPool.map((item, index) => {
    const owner = owners.get(item.id);
    if (owner) {
      return { item, outcome: "bought", playerId: owner.playerId, paidPrice: owner.paidPrice };
    }
    return { item, outcome: index < revealed ? "discarded" : "not-reached", playerId: null, paidPrice: null };
  });
}
