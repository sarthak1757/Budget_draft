import { BENCH_RATING } from "../constants";
import type { UnseenItem } from "./view";

// Planning for the Hard bot.
//
// A pick is worth (rating − price): at the end every $1 left over is worth
// 1 point, so spending $1 costs exactly 1 point. A "plan" is the best set of
// future picks for the bot's empty slots that it can afford.
//
// This is a small knapsack: choose up to `maxSlots` items, total price no
// more than the budget, for the highest total value. The table answers that
// question for EVERY slot count and budget at once, so the bot can compare
// "buy now at $p" with "wait" for every p from one table.

export interface PlanTable {
  // best[slots][budget] = best total value using exactly `slots` items costing at most `budget`.
  // -Infinity means "not possible".
  best: number[][];
  candidateCount: number;
}

export function buildPlanTable(candidates: UnseenItem[], maxSlots: number, maxBudget: number): PlanTable {
  const best: number[][] = [];
  for (let slots = 0; slots <= maxSlots; slots++) {
    const row: number[] = [];
    for (let budget = 0; budget <= maxBudget; budget++) {
      row.push(slots === 0 ? 0 : -Infinity);
    }
    best.push(row);
  }

  for (const item of candidates) {
    const value = item.rating - item.price;
    // Go downwards so each item is used at most once (classic 0/1 knapsack).
    for (let slots = maxSlots; slots >= 1; slots--) {
      const row = best[slots] as number[];
      const smaller = best[slots - 1] as number[];
      for (let budget = maxBudget; budget >= item.price; budget--) {
        const withItem = (smaller[budget - item.price] as number) + value;
        if (withItem > (row[budget] as number)) {
          row[budget] = withItem;
        }
      }
    }
  }
  return { best, candidateCount: candidates.length };
}

// The value of the best plan to fill `slots` slots with `budget` dollars.
// Slots it can't fill with candidates it can afford become bench players
// (rating 10, free): too few candidates, or too little money for them.
export function planValue(table: PlanTable, slots: number, budget: number): number {
  if (slots <= 0) {
    return 0;
  }
  if (budget < 0) {
    return -Infinity;
  }
  let bestValue = -Infinity;
  for (let realPicks = 0; realPicks <= Math.min(slots, table.candidateCount); realPicks++) {
    const row = table.best[realPicks];
    if (row === undefined) {
      continue;
    }
    const cappedBudget = Math.min(budget, row.length - 1);
    const value = (row[cappedBudget] as number) + (slots - realPicks) * BENCH_RATING;
    if (value > bestValue) {
      bestValue = value;
    }
  }
  return bestValue;
}

// Other players want the good items too, so the bot can't plan on getting
// all of them. Of the `itemsLeft` items still to come it expects about one in
// every `share` (share = number of players still drafting), like taking turns
// in a draft. It doesn't know which unseen items are in the pool, so it
// spreads those picks evenly over everything unseen, best value first.
export function itemsTheBotMightGet(unseen: UnseenItem[], share: number, itemsLeft = unseen.length): UnseenItem[] {
  const byValue = [...unseen];
  byValue.sort((a, b) => b.rating - b.price - (a.rating - a.price));
  const count = Math.ceil(Math.min(itemsLeft, byValue.length) / share);
  const mine: UnseenItem[] = [];
  const step = byValue.length / Math.max(1, count);
  for (let pick = 0; pick < count; pick++) {
    mine.push(byValue[Math.floor(pick * step)] as UnseenItem);
  }
  return mine;
}
