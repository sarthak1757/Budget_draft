import {
  CLUE_SECONDS_OPTIONS,
  CLUES_PER_VOTE_OPTIONS,
  MAX_DISCUSSION_MINUTES,
  maxSpiesFor,
  MIN_DISCUSSION_MINUTES,
  RANDOM_CATEGORY,
  SPY_CATEGORIES,
  SPY_MAX_SPIES,
  type SpySettings,
} from "@budget-draft/shared";
import { Label } from "../brand/primitives";
import { Stepper } from "../Stepper";
import { Toggle } from "../Toggle";

interface SpySettingsFormProps {
  settings: SpySettings;
  onChange: (settings: SpySettings) => void;
  playerCount: number;
  mode: "local" | "online";
  disabled?: boolean;
}

const CHOICES = [{ slug: RANDOM_CATEGORY, name: "Random", nameHi: "कुछ भी", emoji: "🎲" }, ...SPY_CATEGORIES];

// Category and rules, for the pass-and-play setup and the online lobby.
export function SpySettingsForm({ settings, onChange, playerCount, mode, disabled = false }: SpySettingsFormProps) {
  const maxSpies = Math.max(1, maxSpiesFor(playerCount));
  const update = (patch: Partial<SpySettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="grid gap-6">
      <fieldset className="grid gap-3" disabled={disabled}>
        <legend className="mb-3">
          <Label>Category</Label>
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CHOICES.map((category) => {
            const selected = settings.categorySlug === category.slug;
            return (
              <button
                key={category.slug}
                type="button"
                aria-pressed={selected}
                onClick={() => update({ categorySlug: category.slug })}
                className={`flex min-w-0 items-center gap-2 rounded-2xl px-3 py-2 text-left transition disabled:opacity-60 ${selected ? "bg-ivory text-ink" : "bg-ink text-ivory ring-1 ring-mist/25 hover:ring-gold"}`}
              >
                <span aria-hidden className="text-xl">
                  {category.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm">{category.name}</span>
                  <span lang="hi" className={`block truncate text-xs ${selected ? "text-ink/60" : "text-mist"}`}>
                    {category.nameHi}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <Stepper
        label="Spies"
        value={Math.min(settings.spyCount, SPY_MAX_SPIES)}
        min={1}
        max={Math.min(SPY_MAX_SPIES, maxSpies)}
        onChange={(spyCount) => update({ spyCount })}
        disabled={disabled}
      />
      {settings.spyCount > maxSpies && (
        <p className="-mt-4 text-sm text-gold">
          {playerCount} players can have at most {maxSpies} {maxSpies === 1 ? "spy" : "spies"}.
        </p>
      )}
      <Toggle
        label="Undercover"
        description="Spies get a similar word instead, and don't know they're the spy."
        checked={settings.undercover}
        disabled={disabled}
        onChange={(undercover) => update({ undercover })}
      />
      <Stepper
        label="Clue rounds per vote"
        value={settings.cluesPerVote}
        min={CLUES_PER_VOTE_OPTIONS[0]}
        max={CLUES_PER_VOTE_OPTIONS[CLUES_PER_VOTE_OPTIONS.length - 1] ?? 3}
        onChange={(cluesPerVote) => update({ cluesPerVote })}
        disabled={disabled}
      />
      {mode === "online" && (
        <div className="flex items-center justify-between gap-4">
          <Label>Time per clue</Label>
          <div className="flex gap-1" role="radiogroup" aria-label="Time per clue">
            {CLUE_SECONDS_OPTIONS.map((seconds) => (
              <button
                key={seconds}
                type="button"
                role="radio"
                aria-checked={settings.clueSeconds === seconds}
                disabled={disabled}
                onClick={() => update({ clueSeconds: seconds })}
                className={`rounded-full px-3 py-1.5 text-sm transition disabled:opacity-60 ${settings.clueSeconds === seconds ? "bg-ivory text-ink" : "text-mist ring-1 ring-mist/40 hover:text-ivory"}`}
              >
                {seconds}s
              </button>
            ))}
          </div>
        </div>
      )}
      {mode === "local" && (
        <>
          <Toggle
            label="Discussion timer"
            description="A countdown to talk things over before each vote."
            checked={settings.discussionMinutes !== null}
            disabled={disabled}
            onChange={(on) => update({ discussionMinutes: on ? 3 : null })}
          />
          {settings.discussionMinutes !== null && (
            <Stepper
              label="Minutes"
              value={settings.discussionMinutes}
              min={MIN_DISCUSSION_MINUTES}
              max={MAX_DISCUSSION_MINUTES}
              onChange={(discussionMinutes) => update({ discussionMinutes })}
              disabled={disabled}
            />
          )}
        </>
      )}
    </div>
  );
}
