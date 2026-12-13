import { Label } from "../brand/primitives";

// The voted-out spy's last chance: pick the secret word from 8.
export function GuessPicker({
  options,
  onGuess,
  disabled = false,
}: {
  options: string[];
  onGuess: (word: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-4">
      <Label className="text-center text-gold">Guess the secret word. Get it right and the imposters win.</Label>
      <ul className="grid grid-cols-2 gap-2" aria-label="Guess the word">
        {options.map((word) => (
          <li key={word}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onGuess(word)}
              className="display-serif min-h-14 w-full rounded-2xl bg-ink-raised px-3 py-3 text-xl text-ivory ring-1 ring-mist/30 transition hover:ring-gold disabled:opacity-50"
            >
              {word}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
