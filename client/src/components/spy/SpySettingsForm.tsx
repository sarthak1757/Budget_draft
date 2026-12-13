import {
  CLUE_SECONDS_OPTIONS,
  CLUES_PER_VOTE_OPTIONS,
  DEFAULT_DISCUSSION_MINUTES,
  MAX_DISCUSSION_MINUTES,
  maxSpiesFor,
  MIN_DISCUSSION_MINUTES,
  SPY_CATEGORIES,
  SPEED_ROUND,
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
  mode: "local" | "online" | "solo";
  disabled?: boolean;
  customWordCount?: number | null; // the host's own list replaces the packs
}

// The rules, for the pass-and-play setup and the online lobby. The host turns
// word packs on or off here; this is the only place pack names show before a
// game ends, and nobody is ever told which pack the secret came from.
export function SpySettingsForm({ settings, onChange, playerCount, mode, disabled = false, customWordCount = null }: SpySettingsFormProps) {
  const maxSpies = Math.max(1, maxSpiesFor(playerCount));
  const update = (patch: Partial<SpySettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="grid gap-6">
      {customWordCount === null ? (
        <WordPacks settings={settings} onChange={update} disabled={disabled} />
      ) : (
        <p className="flex items-baseline justify-between gap-4">
          <Label>Word list</Label>
          <span className="display-serif text-2xl text-ivory">Custom · {customWordCount} words</span>
        </p>
      )}
      <Stepper
        label="Imposters"
        value={Math.min(settings.spyCount, SPY_MAX_SPIES)}
        min={1}
        max={Math.min(SPY_MAX_SPIES, maxSpies)}
        onChange={(spyCount) => update({ spyCount })}
        disabled={disabled || settings.chaos}
      />
      <Toggle
        label="Chaos"
        description={`A random number of imposters, from none up to ${maxSpies}. Nobody is told how many, and the vote gets a "No imposter" option.`}
        checked={settings.chaos}
        disabled={disabled}
        onChange={(chaos) => update({ chaos })}
      />
      {!settings.chaos && settings.spyCount > maxSpies && (
        <p className="-mt-4 text-sm text-gold">
          {playerCount} players can have at most {maxSpies} {maxSpies === 1 ? "imposter" : "imposters"}.
        </p>
      )}
      <Toggle
        label="Undercover"
        description="Imposters get a similar word instead, and don't know they're the imposter."
        checked={settings.undercover}
        disabled={disabled}
        onChange={(undercover) => update({ undercover })}
      />
      <Toggle
        label="Imposter hint"
        description={
          settings.undercover
            ? "Off while Undercover is on: imposters get a similar word instead."
            : customWordCount !== null
              ? "The imposter gets one vague hint word. Custom words have no hints, so it stays empty."
              : "The imposter gets one vague hint word. Never the pack name."
        }
        checked={settings.imposterHint && !settings.undercover}
        disabled={disabled || settings.undercover}
        onChange={(imposterHint) => update({ imposterHint })}
      />
      <Toggle
        label="No repeats"
        description="Words dealt earlier this session aren't picked again until every word has had a turn."
        checked={settings.noRepeats}
        disabled={disabled}
        onChange={(noRepeats) => update({ noRepeats })}
      />
      <Toggle
        label="Emergency meeting"
        description="Once per game, anyone still in can stop the clues and call an early vote."
        checked={settings.emergencyMeeting}
        disabled={disabled}
        onChange={(emergencyMeeting) => update({ emergencyMeeting })}
      />
      <Toggle
        label="Speed Round"
        description={`${SPEED_ROUND.clueSeconds}-second clues, a ${SPEED_ROUND.discussionSeconds}-second talk, ${SPEED_ROUND.voteSeconds}-second votes, and one clue round before each vote.`}
        checked={settings.speedRound}
        disabled={disabled}
        onChange={(speedRound) => update({ speedRound })}
      />
      <Stepper
        label="Clue rounds per vote"
        value={settings.speedRound ? 1 : settings.cluesPerVote}
        min={CLUES_PER_VOTE_OPTIONS[0]}
        max={CLUES_PER_VOTE_OPTIONS[CLUES_PER_VOTE_OPTIONS.length - 1] ?? 3}
        onChange={(cluesPerVote) => update({ cluesPerVote })}
        disabled={disabled || settings.speedRound}
      />
      {mode === "online" && !settings.speedRound && (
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
      {mode !== "solo" && !settings.speedRound && (
        <>
          <Toggle
            label="Discussion"
            description={
              mode === "online"
                ? "A timed chat after the clues, before each vote. The host can start the vote early."
                : "A countdown to talk things over after the clues, before each vote."
            }
            checked={settings.discussionMinutes !== null}
            disabled={disabled}
            onChange={(on) => update({ discussionMinutes: on ? DEFAULT_DISCUSSION_MINUTES : null })}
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

function WordPacks({
  settings,
  onChange,
  disabled,
}: {
  settings: SpySettings;
  onChange: (patch: Partial<SpySettings>) => void;
  disabled: boolean;
}) {
  const on = SPY_CATEGORIES.filter((pack) => !settings.excludedPacks.includes(pack.slug));
  const toggle = (slug: string) => {
    const excluded = settings.excludedPacks.includes(slug)
      ? settings.excludedPacks.filter((other) => other !== slug)
      : [...settings.excludedPacks, slug];
    // At least one pack stays on.
    if (excluded.length < SPY_CATEGORIES.length) {
      onChange({ excludedPacks: excluded });
    }
  };
  return (
    <div className="grid gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <Label>Word packs</Label>
        <span className="text-xs text-mist">
          {on.length === SPY_CATEGORIES.length ? "All on" : `${on.length} of ${SPY_CATEGORIES.length} on`}
        </span>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Word packs">
        {SPY_CATEGORIES.map((pack) => {
          const isOn = !settings.excludedPacks.includes(pack.slug);
          return (
            <li key={pack.slug}>
              <button
                type="button"
                aria-pressed={isOn}
                disabled={disabled || (isOn && on.length === 1)}
                onClick={() => toggle(pack.slug)}
                className={`rounded-full px-3 py-1.5 text-sm transition disabled:opacity-60 ${isOn ? "bg-ivory text-ink" : "text-mist ring-1 ring-mist/40 hover:text-ivory"}`}
              >
                <span aria-hidden>{pack.emoji}</span> {pack.name}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-mist">The secret word comes from any pack that's on. Nobody is told which one until the game ends.</p>
    </div>
  );
}
