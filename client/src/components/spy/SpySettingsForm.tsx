import {
  CLUE_SECONDS_OPTIONS,
  CLUES_PER_VOTE_OPTIONS,
  MAX_DISCUSSION_MINUTES,
  maxSpiesFor,
  MIN_DISCUSSION_MINUTES,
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

// The rules, for the pass-and-play setup and the online lobby. There's no
// category to pick: the word comes from every category, so it's no hint.
export function SpySettingsForm({ settings, onChange, playerCount, mode, disabled = false }: SpySettingsFormProps) {
  const maxSpies = Math.max(1, maxSpiesFor(playerCount));
  const update = (patch: Partial<SpySettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="grid gap-6">
      <p className="text-sm text-mist">The secret word can come from any category, and nobody is told which.</p>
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
