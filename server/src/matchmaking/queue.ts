import { MATCH_MODES, MATCH_SIZES, gameOfMode, type MatchMode } from "@budget-draft/shared";

// The Quick Play queues as plain data, and the pure functions that change them.
// No sockets or timers in here, so every rule can be unit-tested on its own.
// The Matchmaker (matchmaker.ts) owns the one live copy and does the I/O.

export interface QueueEntry {
  socketId: string;
  nickname: string;
  joinedAt: number;
  botOffered: boolean; // the "play with bots?" offer was sent (once per wait)
}

// One first-come-first-served list per game and mode.
export type QueueState = Readonly<Record<MatchMode, readonly QueueEntry[]>>;

export function emptyQueues(): QueueState {
  const state = {} as Record<MatchMode, readonly QueueEntry[]>;
  for (const mode of MATCH_MODES) {
    state[mode] = [];
  }
  return state;
}

// Which queue a socket is in, if any. A socket is in at most one.
export function findEntry(state: QueueState, socketId: string): { mode: MatchMode; entry: QueueEntry } | null {
  for (const mode of MATCH_MODES) {
    const entry = state[mode].find((candidate) => candidate.socketId === socketId);
    if (entry) {
      return { mode, entry };
    }
  }
  return null;
}

// Adds the socket to the end of a queue. If it was already waiting
// somewhere (even in this same queue), that entry is dropped first:
// one entry per socket, always.
export function joinQueue(state: QueueState, mode: MatchMode, socketId: string, nickname: string, now: number): QueueState {
  const { state: without } = leaveQueue(state, socketId);
  return { ...without, [mode]: [...without[mode], { socketId, nickname, joinedAt: now, botOffered: false }] };
}

// Takes the socket out of whichever queue it is in. mode is null if it wasn't queued.
export function leaveQueue(state: QueueState, socketId: string): { state: QueueState; mode: MatchMode | null } {
  const found = findEntry(state, socketId);
  if (found === null) {
    return { state, mode: null };
  }
  return {
    state: { ...state, [found.mode]: state[found.mode].filter((entry) => entry.socketId !== socketId) },
    mode: found.mode,
  };
}

// A match from one queue: nothing until at least `min` are waiting, then the
// longest-waiting players, up to `max`. Everyone matched leaves the queue.
export function takeMatch(
  state: QueueState,
  mode: MatchMode,
  size: { min: number; max: number } = MATCH_SIZES[gameOfMode(mode)],
): { state: QueueState; matched: QueueEntry[] } {
  const waiting = state[mode];
  if (waiting.length < size.min) {
    return { state, matched: [] };
  }
  const matched = waiting.slice(0, size.max);
  return { state: { ...state, [mode]: waiting.slice(size.max) }, matched };
}

// Accepting the bot offer: that player, plus whoever else is waiting in the
// same queue (oldest first), up to `max`. Empty if the socket isn't queued.
export function takeWithBots(
  state: QueueState,
  socketId: string,
  max: number,
): { state: QueueState; mode: MatchMode | null; taken: QueueEntry[] } {
  const found = findEntry(state, socketId);
  if (found === null) {
    return { state, mode: null, taken: [] };
  }
  const others = state[found.mode].filter((entry) => entry.socketId !== socketId).slice(0, Math.max(0, max - 1));
  const taken = [found.entry, ...others];
  const takenIds = new Set(taken.map((entry) => entry.socketId));
  return {
    state: { ...state, [found.mode]: state[found.mode].filter((entry) => !takenIds.has(entry.socketId)) },
    mode: found.mode,
    taken,
  };
}

// Players who have waited at least `afterMs` and haven't had the bot offer
// yet. They're marked as offered, so each wait gets the offer once.
export function dueBotOffers(
  state: QueueState,
  now: number,
  afterMs: number,
): { state: QueueState; offers: { mode: MatchMode; socketId: string }[] } {
  const offers: { mode: MatchMode; socketId: string }[] = [];
  const next = {} as Record<MatchMode, readonly QueueEntry[]>;
  for (const mode of MATCH_MODES) {
    next[mode] = state[mode].map((entry) => {
      if (entry.botOffered || now - entry.joinedAt < afterMs) {
        return entry;
      }
      offers.push({ mode, socketId: entry.socketId });
      return { ...entry, botOffered: true };
    });
  }
  return { state: offers.length === 0 ? state : next, offers };
}

export function queueLength(state: QueueState, mode: MatchMode): number {
  return state[mode].length;
}
