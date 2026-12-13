import { useState } from "react";
import {
  CUSTOM_WORDS_MAX,
  CUSTOM_WORDS_MIN,
  CUSTOM_WORDS_SOLO_MIN_CLUES,
  customWordsMissingClues,
  parseCustomSpyWords,
  type CustomSpyWord,
} from "@budget-draft/shared";
import { Label, UrgentNote } from "../brand/primitives";
import { Toggle } from "../Toggle";
import { Button } from "../ui";

const EXAMPLE = `Mango
Chai: Ginger, Kettle, Cutting, Milk, Cardamom
Rickshaw: Three, Wheels, Meter, Honk`;

const MAX_ERRORS_SHOWN = 6;

interface CustomWordsFieldProps {
  activeCount: number | null; // how many custom words are in use, or null for the packs
  onApply: (words: CustomSpyWord[] | null) => Promise<boolean> | boolean | void;
  disabled?: boolean;
  needsClues?: boolean; // Solo vs AI: every word needs clue words
}

// The host's own words, for this room or this session only (never saved).
// One word per line, with optional clue words after a colon.
export function CustomWordsField({ activeCount, onApply, disabled = false, needsClues = false }: CustomWordsFieldProps) {
  const [open, setOpen] = useState(activeCount !== null);
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const lines = text.split("\n").filter((line) => line.trim() !== "" && !line.trim().startsWith("#")).length;

  async function apply() {
    const parsed = parseCustomSpyWords(text);
    if (!parsed.ok) {
      setErrors(parsed.errors.map((error) => error.message));
      return;
    }
    const missing = needsClues ? customWordsMissingClues(parsed.words) : [];
    if (missing.length > 0) {
      setErrors([
        `The AI players need ${CUSTOM_WORDS_SOLO_MIN_CLUES}+ clue words for every word. Missing: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}`,
      ]);
      return;
    }
    setErrors([]);
    await onApply(parsed.words);
  }

  const shown = errors.slice(0, MAX_ERRORS_SHOWN);
  return (
    <div className="grid gap-3">
      <Toggle
        label="Custom words"
        description={
          activeCount !== null
            ? `Your list of ${activeCount} words is in use instead of the packs. It isn't saved anywhere.`
            : `Paste your own ${CUSTOM_WORDS_MIN}–${CUSTOM_WORDS_MAX} words instead of the packs. Not saved.`
        }
        checked={open}
        disabled={disabled}
        onChange={(on) => {
          setOpen(on);
          setErrors([]);
          if (!on && activeCount !== null) {
            void onApply(null);
          }
        }}
      />
      {open && !disabled && (
        <div className="grid gap-2">
          <label htmlFor="spy-custom-words">
            <Label className="text-ivory">Your words</Label>
          </label>
          <p className="text-sm text-mist">
            One per line. Clue words are optional: add them after a colon, separated by commas
            {needsClues ? ` (the AI players need ${CUSTOM_WORDS_SOLO_MIN_CLUES}+ per word)` : ""}.
          </p>
          <textarea
            id="spy-custom-words"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={8}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={EXAMPLE}
            className="rounded-2xl border border-mist/40 bg-transparent px-3 py-2 font-mono text-base text-ivory outline-none placeholder:text-mist/50 focus:border-ivory"
          />
          <div className="flex items-center justify-between gap-3">
            <Label className="text-mist/80">{lines} words</Label>
            <Button variant="secondary" className="py-2" onClick={() => void apply()} disabled={text.trim() === ""}>
              {activeCount !== null ? "Replace the list" : "Use these words"}
            </Button>
          </div>
          {shown.length > 0 && (
            <ul role="alert" className="grid gap-2">
              {shown.map((message) => (
                <li key={message}>
                  <UrgentNote>{message}</UrgentNote>
                </li>
              ))}
              {errors.length > shown.length && <li className="text-sm text-mist">…and {errors.length - shown.length} more</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
