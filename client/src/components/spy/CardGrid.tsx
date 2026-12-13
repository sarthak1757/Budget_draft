import { m, useReducedMotion } from "motion/react";
import { Sparkle } from "lucide-react";
import { ICON_STROKE } from "../brand/primitives";

// Pick-a-card: the face-down cards. Used cards fade out; any other can be picked.
// Nothing about a card says what's on it: the role comes from who picks it.
export function CardGrid({ count, used, onPick }: { count: number; used: readonly number[]; onPick: (card: number) => void }) {
  const reduce = useReducedMotion() === true;
  const columns = count <= 4 ? "grid-cols-2 sm:grid-cols-4" : count <= 9 ? "grid-cols-3" : "grid-cols-4 sm:grid-cols-5";
  return (
    <ul className={`grid ${columns} mx-auto w-full max-w-md gap-2 sm:gap-3`} aria-label="Face-down cards">
      {Array.from({ length: count }, (_, card) => {
        const gone = used.includes(card);
        return (
          <li key={card}>
            <m.button
              type="button"
              disabled={gone}
              onClick={() => onPick(card)}
              aria-label={gone ? `Card ${card + 1}, taken` : `Pick card ${card + 1}`}
              className="grid aspect-[3/4] w-full place-items-center rounded-2xl bg-ink-raised ring-1 ring-mist/30 transition-shadow hover:ring-gold focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-default"
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={gone ? { opacity: 0.12, scale: 0.9, y: 0 } : { opacity: 1, scale: 1, y: 0 }}
              whileTap={gone || reduce ? undefined : { scale: 0.94 }}
              transition={{ duration: reduce ? 0 : 0.35, delay: reduce ? 0 : Math.min(card * 0.03, 0.4) }}
            >
              <span className="grid size-[70%] place-items-center rounded-xl ring-1 ring-gold/40 card-back-pattern">
                <Sparkle size={22} strokeWidth={ICON_STROKE} className="text-gold" aria-hidden />
              </span>
            </m.button>
          </li>
        );
      })}
    </ul>
  );
}
