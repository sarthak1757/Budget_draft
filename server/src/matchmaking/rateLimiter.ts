// A sliding-window limit per key (a socket id): at most `actions` within
// `windowMs`. Used for queue joins and leaves, so a script can't spin the
// matchmaker by joining and leaving in a loop.
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly actions: number,
    private readonly windowMs: number,
  ) {}

  // True (and counted) if the key may act now; false if it's over the limit.
  allow(key: string, now: number): boolean {
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < this.windowMs);
    if (recent.length >= this.actions) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  // The socket went away: nothing to remember.
  forget(key: string): void {
    this.hits.delete(key);
  }
}
