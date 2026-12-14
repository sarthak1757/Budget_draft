import { MATCH_MODES, QUEUE_RATE_LIMIT, type MatchMode, type QueueStatus } from "@budget-draft/shared";
import type { GameServer } from "../sockets/types";
import { emptyQueues, findEntry, joinQueue, leaveQueue, queueLength, type QueueState } from "./queue";
import { RateLimiter } from "./rateLimiter";

export interface MatchmakerDeps {
  io: GameServer;
  now: () => number;
}

// Owns the live Quick Play queues (in memory, this process only) and tells
// the waiting players how many are in their queue.
export class Matchmaker {
  private queues: QueueState = emptyQueues();
  private limiter = new RateLimiter(QUEUE_RATE_LIMIT.actions, QUEUE_RATE_LIMIT.windowMs);

  constructor(private readonly deps: MatchmakerDeps) {}

  // Counts one join or leave. False when this socket is going too fast.
  allowAction(socketId: string): boolean {
    return this.limiter.allow(socketId, this.deps.now());
  }

  join(socketId: string, mode: MatchMode, nickname: string): QueueStatus {
    const before = findEntry(this.queues, socketId);
    this.queues = joinQueue(this.queues, mode, socketId, nickname, this.deps.now());
    if (before !== null && before.mode !== mode) {
      this.sendStatus(before.mode);
    }
    this.sendStatus(mode);
    return this.status(mode);
  }

  leave(socketId: string): void {
    const { state, mode } = leaveQueue(this.queues, socketId);
    this.queues = state;
    if (mode !== null) {
      this.sendStatus(mode);
    }
  }

  // The socket closed: out of the queue, and its rate limit is forgotten.
  disconnected(socketId: string): void {
    this.leave(socketId);
    this.limiter.forget(socketId);
  }

  isQueued(socketId: string): boolean {
    return findEntry(this.queues, socketId) !== null;
  }

  status(mode: MatchMode): QueueStatus {
    return { mode, inQueue: queueLength(this.queues, mode) };
  }

  counts(): Record<MatchMode, number> {
    const counts = {} as Record<MatchMode, number>;
    for (const mode of MATCH_MODES) {
      counts[mode] = queueLength(this.queues, mode);
    }
    return counts;
  }

  // Everyone waiting in this queue hears the new count.
  private sendStatus(mode: MatchMode): void {
    const status = this.status(mode);
    for (const entry of this.queues[mode]) {
      this.deps.io.to(entry.socketId).emit("queue:status", status);
    }
  }
}
