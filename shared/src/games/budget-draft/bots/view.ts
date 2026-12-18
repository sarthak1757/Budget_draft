import type { PublicItem } from "../../../types/item";
import type { GameState, PublicGameState, PublicPlayerState } from "../../../types/game";
import { minimumBid } from "../auction";
import { MAX_PRICE, MIN_PRICE } from "../constants";
import { toPublicState } from "../publicState";
import { canSpend, countEmptySlots } from "../rules";

// What a bot is allowed to know. Bots must play fair, so they never see the
// full GameState: they get the same public state a human gets, plus the
// category's items not revealed yet as a SORTED list. A careful human could
// work that list out from the category page. What stays secret is which of
// them this game drew (only `game.itemsRemaining` of them will come up) and
// the order they come in.
export interface UnseenItem {
  rating: number;
  price: number;
  tag: string;
}

export interface BotView {
  game: PublicGameState;
  botId: string;
  unseen: UnseenItem[]; // sorted by rating then price, so it says nothing about what comes next
}

export function makeBotView(state: GameState, botId: string): BotView {
  const unseen: UnseenItem[] = [];
  for (const item of [...state.itemPool, ...state.notDrawn]) {
    unseen.push({ rating: item.rating, price: item.price, tag: item.tag });
  }
  unseen.sort((a, b) => a.rating - b.rating || a.price - b.price);
  return { game: toPublicState(state), botId, unseen };
}

export function findBot(view: BotView): PublicPlayerState | undefined {
  for (const player of view.game.players) {
    if (player.id === view.botId) {
      return player;
    }
  }
  return undefined;
}

// What the bot would pay to take the current item right now:
// the listed price in Classic, the minimum bid in an auction.
export function currentPrice(view: BotView, item: PublicItem): number {
  if (view.game.auction !== null) {
    return minimumBid(view.game.auction);
  }
  return item.price;
}

// What a fairly priced item at this price is usually rated (seed prices
// follow ratings at roughly $1 per 5 points above 45). Used for mystery items.
export function guessRatingFromPrice(price: number): number {
  return 45 + 5 * price;
}

// The reverse: a fair price for a rating, between $1 and $10.
export function fairPriceForRating(rating: number): number {
  const price = Math.round((rating - 45) / 5);
  return Math.min(MAX_PRICE, Math.max(MIN_PRICE, price));
}

// The rating the bot believes the item has: a guess for mystery items.
export function believedRating(item: PublicItem): number {
  if (item.rating === null) {
    return guessRatingFromPrice(item.price);
  }
  return item.rating;
}

// True when there aren't enough items left to fill everyone's empty slots.
// Waiting for a bargain then just ends in rating-10 bench players.
export function itemsAreRunningOut(view: BotView): boolean {
  let emptySlotsAcrossAllPlayers = 0;
  for (const player of view.game.players) {
    emptySlotsAcrossAllPlayers += countEmptySlots(player);
  }
  const itemsLeftIncludingThisOne = view.game.itemsRemaining + 1;
  return itemsLeftIncludingThisOne <= emptySlotsAcrossAllPlayers;
}

// How many players are still trying to fill slots (including the bot).
export function countActiveDrafters(view: BotView): number {
  let active = 0;
  for (const player of view.game.players) {
    if (countEmptySlots(player) > 0) {
      active += 1;
    }
  }
  return Math.max(1, active);
}

// Last one left gets it: if the bot passes now and only one other player is
// still in the round (and nobody has bid), that player takes the item
// automatically, at its price in Classic or for $1 in an auction. Returns
// them and the price, or null when passing hands nothing over.
export function handOverIfBotPasses(view: BotView): { player: PublicPlayerState; price: number } | null {
  const { turnQueue, auction, currentItem } = view.game;
  if (currentItem === null || turnQueue[0] !== view.botId || turnQueue.length !== 2) {
    return null;
  }
  if (auction !== null && auction.highBidderId !== null) {
    return null; // a bid is on: passing lets the bidding decide, as always
  }
  const receiver = view.game.players.find((player) => player.id === turnQueue[1]);
  const price = auction === null ? currentItem.price : minimumBid(auction);
  if (!receiver || !canSpend(receiver, price)) {
    return null; // they couldn't take it, so it would just be discarded
  }
  return { player: receiver, price };
}
