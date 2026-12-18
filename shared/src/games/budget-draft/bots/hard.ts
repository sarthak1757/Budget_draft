import type { PublicItem } from "../../../types/item";
import { BALANCED_TEAM_BONUS } from "../constants";
import type { TurnMove } from "../engine";
import { findMissingRoles } from "../roles";
import { canSpend, countEmptySlots, maxSpendable } from "../rules";
import type { PublicPlayerState } from "../../../types/game";
import { buildPlanTable, itemsTheBotMightGet, planValue, type PlanTable } from "./planning";
import { believedRating, countActiveDrafters, currentPrice, findBot, handOverIfBotPasses, type BotView } from "./view";

// Hard: plans its budget across all its empty slots.
//
// For the current item it asks: "Is (this item now + the best plan for my
// other slots with the money left) better than (the best plan for all my
// slots, skipping this item)?" The plans use the items still to come,
// thinned out because other players will take some of them.
//
// In an auction the same comparison gives the most it should ever pay:
// it bids the minimum while the minimum is still worth it.
// With Balanced team on it values items that cover a role it still needs.
export function decideHard(view: BotView): TurnMove {
  const item = view.game.currentItem;
  const bot = findBot(view);
  if (item === null || !bot) {
    return { type: "pass" };
  }
  const price = currentPrice(view, item);
  if (!canSpend(bot, price)) {
    return { type: "pass" };
  }

  const highestWorthwhilePrice = findHighestWorthwhilePrice(view, item);
  if (price > highestWorthwhilePrice) {
    return { type: "pass" };
  }
  if (view.game.auction !== null) {
    return { type: "bid", amount: price };
  }
  return { type: "buy" };
}

// The most the bot should pay for this item (0 if it isn't worth taking at all).
//
// Last one left gets it: when passing would hand the item to one other
// player, passing isn't free. The bot adds what the item is worth to them
// (against their own plan): a good item it would rather take than give away,
// a poor one it happily leaves them to be stuck with.
export function findHighestWorthwhilePrice(view: BotView, item: PublicItem): number {
  const bot = findBot(view);
  if (!bot) {
    return 0;
  }
  const mine = makePlan(view, bot);
  let handOverCost = 0;
  const handOver = handOverIfBotPasses(view);
  if (handOver !== null) {
    const theirs = makePlan(view, handOver.player);
    const opponents = Math.max(1, countActiveDrafters(view) - 1);
    handOverCost = gainFromTaking(view, theirs, item, handOver.price) / opponents;
  }

  let highest = 0;
  const limit = maxSpendable(bot);
  for (let price = 1; price <= limit; price++) {
    if (gainFromTaking(view, mine, item, price) + handOverCost >= 0) {
      highest = price;
    } else {
      break; // paying more only makes it worse
    }
  }
  return highest;
}

interface Plan {
  player: PublicPlayerState;
  emptySlots: number;
  table: PlanTable;
  skipValue: number; // the best plan for all empty slots, without this item
}

// A player's best plan for their empty slots from what's likely still to come.
function makePlan(view: BotView, player: PublicPlayerState): Plan {
  const emptySlots = countEmptySlots(player);
  const candidates = itemsTheBotMightGet(view.unseen, countActiveDrafters(view), view.game.itemsRemaining);
  const table = buildPlanTable(candidates, emptySlots, player.budget);
  return { player, emptySlots, table, skipValue: planValue(table, emptySlots, player.budget) };
}

// How much better off the player is taking the item at this price than
// planning without it (negative: worse off).
function gainFromTaking(view: BotView, plan: Plan, item: PublicItem, price: number): number {
  const itemValue = believedRating(item) + roleAdjustment(view, plan.player, item.tag);
  const takeValue = itemValue - price + planValue(plan.table, plan.emptySlots - 1, plan.player.budget - price);
  return takeValue - plan.skipValue;
}

// Balanced team: an item that covers a missing role is worth a share of the
// bonus. An item that doesn't, when every remaining slot is needed for the
// missing roles, would make the bonus impossible, so it costs the bonus.
function roleAdjustment(view: BotView, player: PublicPlayerState, tag: string): number {
  const requiredRoles = view.game.requiredRoles;
  if (requiredRoles.length === 0) {
    return 0;
  }
  const missing = findMissingRoles(player.team, requiredRoles);
  const emptySlots = countEmptySlots(player);
  if (missing.length === 0 || missing.length > emptySlots) {
    return 0; // already earned, or already impossible
  }
  if (missing.includes(tag)) {
    return BALANCED_TEAM_BONUS / missing.length;
  }
  if (missing.length === emptySlots) {
    return -BALANCED_TEAM_BONUS;
  }
  return 0;
}
