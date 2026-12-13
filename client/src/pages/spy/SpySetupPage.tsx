import { useState } from "react";
import { useNavigate } from "react-router";
import {
  AVATAR_IDS,
  DEFAULT_SPY_SETTINGS,
  firstFreeAvatar,
  getSpySetupError,
  normalizeSpySettings,
  SPY_MAX_PLAYERS,
  SPY_MIN_PLAYERS,
  SPY_RECOMMENDED_PLAYERS,
  type AvatarId,
  type CustomSpyWord,
  type SpyNewPlayer,
  type SpySettings,
} from "@budget-draft/shared";
import { Avatar } from "../../components/Avatar";
import { AvatarPicker } from "../../components/AvatarPicker";
import { INPUT_CLASS, PillButton, UrgentNote } from "../../components/brand/primitives";
import { Sheet } from "../../components/Sheet";
import { CustomWordsField } from "../../components/spy/CustomWordsField";
import { SpySettingsForm } from "../../components/spy/SpySettingsForm";
import { Toggle } from "../../components/Toggle";
import { Button, Card, CardTitle, PageShell } from "../../components/ui";
import { loadAllSpyWords } from "../../data/spyWords";
import { SPY } from "../../lib/routes";
import { useSpyLocalStore, type SpyRevealStyle } from "../../store/spyLocalStore";

// The problems with a setup, in the order they're shown.
export function spySetupProblems(names: string[], settings: SpySettings): string[] {
  const problems: string[] = [];
  const trimmed = names.map((name) => name.trim());
  if (trimmed.some((name) => name === "")) {
    problems.push("Every player needs a name");
  }
  const lower = trimmed.filter((name) => name !== "").map((name) => name.toLowerCase());
  if (new Set(lower).size !== lower.length) {
    problems.push("Two players can't have the same name");
  }
  const setupError = getSpySetupError(names.length, settings);
  if (setupError !== null) {
    problems.push(setupError);
  }
  return problems;
}

// Pass-and-play setup: names, category and rules. The scoreboard on this
// phone follows players by name, so the same group keeps adding up points.
export function SpySetupPage() {
  const navigate = useNavigate();
  const previous = useSpyLocalStore((store) => store.setup);
  const start = useSpyLocalStore((store) => store.start);

  const [names, setNames] = useState<string[]>(
    () => previous?.players.map((player) => player.name) ?? Array.from({ length: SPY_RECOMMENDED_PLAYERS }, () => ""),
  );
  const [avatars, setAvatars] = useState<AvatarId[]>(() => {
    if (previous) {
      return previous.players.map((player) => player.avatar);
    }
    const picked: AvatarId[] = [];
    for (let i = 0; i < SPY_RECOMMENDED_PLAYERS; i++) {
      picked.push(firstFreeAvatar(picked));
    }
    return picked;
  });
  const [settings, setSettings] = useState<SpySettings>(() => normalizeSpySettings(previous?.settings ?? DEFAULT_SPY_SETTINGS));
  const [customWords, setCustomWords] = useState<CustomSpyWord[] | null>(() => previous?.customWords ?? null);
  const [reveal, setReveal] = useState<SpyRevealStyle>(() => previous?.reveal ?? "cards");
  const [pickingFor, setPickingFor] = useState<number | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [starting, setStarting] = useState(false);

  function addPlayer() {
    if (names.length < SPY_MAX_PLAYERS) {
      setNames([...names, ""]);
      setAvatars([...avatars, firstFreeAvatar(avatars)]);
    }
  }

  function removePlayer(index: number) {
    if (names.length > SPY_MIN_PLAYERS) {
      setNames(names.filter((_, i) => i !== index));
      setAvatars(avatars.filter((_, i) => i !== index));
    }
  }

  async function handleStart() {
    const found = spySetupProblems(names, settings);
    setProblems(found);
    if (found.length > 0) {
      return;
    }
    setStarting(true);
    try {
      const words = customWords === null ? await loadAllSpyWords() : [];
      const players: SpyNewPlayer[] = names.map((name, index) => ({
        id: name.trim().toLowerCase(),
        name: name.trim(),
        avatar: avatars[index] ?? AVATAR_IDS[0],
      }));
      start({ players, settings, words, customWords, reveal });
      void navigate(`${SPY}/play`);
    } catch (error) {
      setProblems([error instanceof Error ? error.message : "Couldn't load the words"]);
      setStarting(false);
    }
  }

  return (
    <PageShell title="Pass & play" backTo={SPY}>
      <div className="grid max-w-xl gap-4">
        <Card className="grid gap-5">
          <CardTitle>Players ({names.length})</CardTitle>
          <div className="grid gap-3">
            {names.map((name, index) => (
              <div key={index} className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPickingFor(index)}
                  aria-label={`Change avatar for player ${index + 1}`}
                  className="grid size-12 shrink-0 place-items-center rounded-full transition hover:opacity-80"
                >
                  <Avatar name={name || "?"} avatar={avatars[index]} size="md" />
                </button>
                <input
                  value={name}
                  onChange={(event) => setNames(names.map((old, i) => (i === index ? event.target.value : old)))}
                  placeholder={`Player ${index + 1}`}
                  maxLength={20}
                  autoCapitalize="words"
                  autoCorrect="off"
                  aria-label={`Player ${index + 1} name`}
                  className={`${INPUT_CLASS} min-w-0 flex-1`}
                />
                {names.length > SPY_MIN_PLAYERS && (
                  <Button variant="ghost" onClick={() => removePlayer(index)} aria-label={`Remove player ${index + 1}`}>
                    ×
                  </Button>
                )}
              </div>
            ))}
          </div>
          {names.length < SPY_MAX_PLAYERS && (
            <Button variant="secondary" className="w-full" onClick={addPlayer}>
              + Add player
            </Button>
          )}
        </Card>

        <Card className="grid gap-5">
          <CardTitle>Rules</CardTitle>
          <SpySettingsForm
            settings={settings}
            onChange={setSettings}
            playerCount={names.length}
            mode="local"
            customWordCount={customWords?.length ?? null}
          />
          <CustomWordsField activeCount={customWords?.length ?? null} onApply={setCustomWords} />
          <Toggle
            label="Pick-a-card reveal"
            description={
              reveal === "cards"
                ? "Everyone taps a face-down card to see their role, then hides it."
                : "Off: the phone shows each player's card in turn."
            }
            checked={reveal === "cards"}
            onChange={(on) => setReveal(on ? "cards" : "oneByOne")}
          />
        </Card>

        {problems.length > 0 && (
          <div role="alert" className="grid gap-2 rounded-[1.75rem] bg-ink-raised p-5 ring-1 ring-gold">
            {problems.map((problem) => (
              <UrgentNote key={problem}>{problem}</UrgentNote>
            ))}
          </div>
        )}

        <PillButton onClick={() => void handleStart()} disabled={starting} className="py-4 text-lg">
          {starting ? "Dealing…" : "Deal the cards"}
        </PillButton>
      </div>
      <Sheet
        open={pickingFor !== null}
        onClose={() => setPickingFor(null)}
        title={`Avatar for ${pickingFor === null ? "" : names[pickingFor]?.trim() || `player ${pickingFor + 1}`}`}
      >
        <AvatarPicker
          value={pickingFor === null ? undefined : avatars[pickingFor]}
          onChange={(avatar) => {
            if (pickingFor !== null) {
              setAvatars(avatars.map((old, i) => (i === pickingFor ? avatar : old)));
            }
            setPickingFor(null);
          }}
        />
      </Sheet>
    </PageShell>
  );
}
