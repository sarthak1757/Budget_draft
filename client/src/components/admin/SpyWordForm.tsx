import { useState, type FormEvent } from "react";
import { spyWordSchema, type SpyAdminWord, type SpyWordPayload } from "@budget-draft/shared";
import { validateForm, type FieldErrors } from "../../lib/formErrors";
import { UrgentNote } from "../brand/primitives";
import { Button } from "../ui";
import { Field } from "./Field";

interface SpyWordFormProps {
  initial?: SpyAdminWord; // editing when set, creating otherwise
  onSave: (values: SpyWordPayload) => Promise<void>;
  onCancel?: () => void;
}

// Similar words and clue words are each typed as one comma-separated list.
function splitList(text: string): string[] {
  return text
    .split(/[,|]/)
    .map((word) => word.trim())
    .filter((word) => word !== "");
}

export function SpyWordForm({ initial, onSave, onCancel }: SpyWordFormProps) {
  const isEditing = initial !== undefined;
  const [word, setWord] = useState(initial?.word ?? "");
  const [similar, setSimilar] = useState(initial?.similar.join(", ") ?? "");
  const [clues, setClues] = useState(initial?.clues.join(", ") ?? "");
  const [hint, setHint] = useState(initial?.hint ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = validateForm(spyWordSchema, { word, similar: splitList(similar), clues: splitList(clues), hint });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave(result.data);
      if (!isEditing) {
        setWord("");
        setSimilar("");
        setClues("");
        setHint("");
      }
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "Couldn't save" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
        <Field label="Word" value={word} onChange={setWord} error={errors.word} placeholder="Mango" />
        <Field
          label="Similar words (comma-separated)"
          value={similar}
          onChange={setSimilar}
          error={errors.similar}
          placeholder="Papaya, Peach, Apricot"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Field
          label="Clue words, 5–10 (comma-separated)"
          value={clues}
          onChange={setClues}
          error={errors.clues}
          placeholder="Alphonso, Summer, Yellow, Pulp, Juicy"
        />
        <Field label="Imposter hint (one vague word)" value={hint} onChange={setHint} error={errors.hint} placeholder="Royal" />
      </div>
      {errors.form && (
        <p role="alert">
          <UrgentNote>{errors.form}</UrgentNote>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving} className="py-2">
          {saving ? "Saving…" : isEditing ? "Save word" : "Add word"}
        </Button>
        {onCancel && (
          <Button variant="ghost" className="py-2" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
