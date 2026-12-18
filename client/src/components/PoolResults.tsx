import { Gift } from "lucide-react";
import type { PoolEntry, PublicPlayerState } from "@budget-draft/shared";
import { describeOutcome, describePoolMix } from "../lib/poolSize";
import { ICON_STROKE, Label } from "./brand/primitives";

interface PoolResultsProps {
  pool: PoolEntry[];
  players: PublicPlayerState[];
  categorySize: number;
  requiredRoles: string[]; // Balanced team's roles, for the pool's mix; empty when it was off
}

// The whole match pool, revealed at the end: every item in the order it came
// up, and who got it.
export function PoolResults({ pool, players, categorySize, requiredRoles }: PoolResultsProps) {
  const mix = describePoolMix(pool, requiredRoles);
  return (
    <section className="grid gap-4" aria-labelledby="pool-results-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="pool-results-heading" className="display-serif text-4xl text-ivory">
          The pool
        </h2>
        <Label className="text-mist/80">
          {pool.length} of {categorySize} items, in the order they came up
        </Label>
      </div>
      {mix !== null && <p className="text-sm text-mist">{mix}</p>}
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-x-8 sm:grid-cols-2">
        {pool.map((entry, index) => {
          const outcome = describeOutcome(entry, players);
          return (
            <li key={entry.item.id} className="flex items-center gap-3 border-t border-mist/15 py-2">
              <span className="w-6 shrink-0 text-sm text-mist/70 tabular-nums">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${entry.outcome === "bought" ? "text-ivory" : "text-mist"}`}>{entry.item.name}</span>
                <Label className="text-mist/80">
                  {entry.item.tag} · ${entry.item.price} · {entry.item.rating}
                </Label>
              </span>
              {entry.item.isMystery === true && (
                <Gift size={15} strokeWidth={ICON_STROKE} className="shrink-0 text-gold" aria-label="Was a mystery item" />
              )}
              <span
                className={`max-w-[45%] shrink-0 truncate text-right text-sm ${entry.outcome === "bought" ? "text-gold" : "text-mist/70"}`}
              >
                {outcome}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
