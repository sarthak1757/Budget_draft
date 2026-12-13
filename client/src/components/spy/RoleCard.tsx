import { m, useReducedMotion } from "motion/react";
import { EyeOff, Hand, VenetianMask } from "lucide-react";
import { ICON_STROKE, Label } from "../brand/primitives";

export interface RoleCardSecret {
  word: string | null; // null: the spy, with no word (and no category: that would be a hint)
  role: "spy" | "citizen" | null; // null: Undercover, nobody knows their role
  hint?: string | null; // Imposter hint: one vague word, for the spy only
}

interface RoleCardProps {
  secret: RoleCardSecret;
  shown: boolean;
  onToggle: () => void;
}

// The secret card: tap to flip it over and read it, tap again to hide it.
// The back is only rendered while it's face up, so it can't be read from the page.
export function RoleCard({ secret, shown, onToggle }: RoleCardProps) {
  const reduce = useReducedMotion() === true;
  const isSpy = secret.word === null;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={shown}
      aria-label={shown ? "Hide your card" : "Tap to see your card"}
      className="mx-auto block aspect-[3/4] w-full max-w-[18rem] [perspective:1200px]"
    >
      <m.span
        className="relative block size-full [transform-style:preserve-3d]"
        animate={{ rotateY: shown ? 180 : 0 }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 24 }}
      >
        <span className="absolute inset-0 grid place-items-center gap-3 rounded-[1.75rem] bg-ink-raised p-6 ring-1 ring-mist/30 [backface-visibility:hidden]">
          <span className="grid justify-items-center gap-4 text-center">
            <Hand size={40} strokeWidth={ICON_STROKE} className="text-gold" aria-hidden />
            <span className="display-serif text-4xl text-ivory">Tap to reveal</span>
            <Label className="text-mist/80">Only you should look</Label>
          </span>
        </span>
        <span
          className={`absolute inset-0 grid place-items-center rounded-[1.75rem] p-6 [backface-visibility:hidden] [transform:rotateY(180deg)] ${isSpy ? "bg-gold text-ink" : "bg-ivory text-ink"}`}
        >
          {shown && (
            <span className="grid justify-items-center gap-3 text-center">
              {isSpy ? (
                <>
                  <VenetianMask size={48} strokeWidth={ICON_STROKE} aria-hidden />
                  <span className="display-serif text-5xl leading-none">You are the imposter</span>
                </>
              ) : (
                <>
                  <Label className="text-ink/60">Your word</Label>
                  <span className="display-serif text-5xl leading-none break-words">{secret.word}</span>
                </>
              )}
              {isSpy && secret.hint && (
                <span className="grid justify-items-center gap-1">
                  <Label className="text-ink/60">Your hint</Label>
                  <span className="display-serif text-3xl leading-none">{secret.hint}</span>
                </span>
              )}
              {isSpy && <span className="text-sm text-ink/80">Blend in. Work out the word from everyone's clues.</span>}
              {secret.role === "citizen" && !isSpy && (
                <span className="text-sm text-ink/80">Find the imposter without giving the word away.</span>
              )}
              <span className="mt-2 flex items-center gap-1.5 text-sm text-ink/70">
                <EyeOff size={16} aria-hidden /> Tap to hide
              </span>
            </span>
          )}
        </span>
      </m.span>
    </button>
  );
}
