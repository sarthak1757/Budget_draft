import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { PIN_LOCK_MS, PIN_MAX_TRIES } from "@budget-draft/shared";

// Private rooms. The room keeps only a salted hash of its PIN, so the PIN
// itself never appears in a room snapshot, the database or the logs.
// (Four digits are easy to guess offline from a hash; the hash is there so
// the PIN isn't sitting around in plain text, the guard below is what stops guessing.)

export interface PinHash {
  salt: string;
  hash: string;
}

function digest(pin: string, salt: string): Buffer {
  return createHash("sha256").update(`${salt}:${pin}`).digest();
}

export function hashPin(pin: string): PinHash {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: digest(pin, salt).toString("hex") };
}

export function pinMatches(stored: PinHash, pin: string): boolean {
  return timingSafeEqual(digest(pin, stored.salt), Buffer.from(stored.hash, "hex"));
}

interface Attempts {
  failures: number;
  lockedUntil: number | null;
  lastFailureAt: number;
}

// Counts wrong PINs per network (IP) per room. After PIN_MAX_TRIES wrong
// guesses that network waits PIN_LOCK_MS before trying that room again,
// which makes guessing all 10,000 PINs take weeks.
export class PinGuard {
  private attempts = new Map<string, Attempts>();

  constructor(
    private readonly maxTries: number = PIN_MAX_TRIES,
    private readonly lockMs: number = PIN_LOCK_MS,
  ) {}

  private key(code: string, ip: string): string {
    return `${code}|${ip}`;
  }

  // An error message while locked out, otherwise null.
  lockedMessage(code: string, ip: string, now: number): string | null {
    const entry = this.attempts.get(this.key(code, ip));
    if (!entry || entry.lockedUntil === null) {
      return null;
    }
    if (now >= entry.lockedUntil) {
      this.attempts.delete(this.key(code, ip));
      return null;
    }
    const minutes = Math.ceil((entry.lockedUntil - now) / 60_000);
    return `Too many wrong PINs. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
  }

  recordFailure(code: string, ip: string, now: number): void {
    this.prune(now);
    const key = this.key(code, ip);
    const entry = this.attempts.get(key) ?? { failures: 0, lockedUntil: null, lastFailureAt: now };
    entry.failures += 1;
    entry.lastFailureAt = now;
    if (entry.failures >= this.maxTries) {
      entry.lockedUntil = now + this.lockMs;
      entry.failures = 0;
    }
    this.attempts.set(key, entry);
  }

  recordSuccess(code: string, ip: string): void {
    this.attempts.delete(this.key(code, ip));
  }

  // Forget networks that haven't guessed wrong for a while, so the map stays small.
  private prune(now: number): void {
    for (const [key, entry] of this.attempts) {
      const quietFor = now - entry.lastFailureAt;
      const unlocked = entry.lockedUntil === null || now >= entry.lockedUntil;
      if (unlocked && quietFor > this.lockMs) {
        this.attempts.delete(key);
      }
    }
  }
}
