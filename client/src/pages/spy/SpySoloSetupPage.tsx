import { useState } from "react";
import { useNavigate } from "react-router";
import {
  AVATAR_IDS,
  DEFAULT_SPY_SETTINGS,
  getSpySetupError,
  normalizeSpySettings,
  SOLO_MAX_AI,
  SOLO_MIN_AI,
  SPY_AI_DIFFICULTIES,
  type AvatarId,
  type CustomSpyWord,
  type SpyAiDifficulty,
  type SpySettings,
} from "@budget-draft/shared";
import { Avatar } from "../../components/Avatar";
import { AvatarPicker } from "../../components/AvatarPicker";
import { INPUT_CLASS, Label, PillButton, UrgentNote } from "../../components/brand/primitives";
import { Sheet } from "../../components/Sheet";
import { CustomWordsField } from "../../components/spy/CustomWordsField";
import { SpySettingsForm } from "../../components/spy/SpySettingsForm";
import { Stepper } from "../../components/Stepper";
import { Card, CardTitle, PageShell } from "../../components/ui";
import { loadAllSpyWords } from "../../data/spyWords";
import { getStoredAvatar, getStoredName, storeAvatar, storeName } from "../../lib/playerStorage";
import { SPY } from "../../lib/routes";
import { useSpySoloStore } from "../../store/spySoloStore";

const DIFFICULTY_NOTES: Record<SpyAiDifficulty, string> = {
  easy: "The AI gives obvious clues and often votes at random.",
  medium: "The AI plays fair: clear clues, sensible votes.",
  hard: "Subtle clues, sharp votes, and an imposter that blends right in.",
};

// Solo vs AI setup: your name, how many AI players and how good they are, and the rules.
export function SpySoloSetupPage() {
  const navigate = useNavigate();
  const previous = useSpySoloStore((store) => store.setup);
  const start = useSpySoloStore((store) => store.start);
  const [name, setName] = useState(() => previous?.name ?? getStoredName());
  const [avatar, setAvatar] = useState<AvatarId>(() => previous?.avatar ?? getStoredAvatar() ?? AVATAR_IDS[0]);
  const [aiCount, setAiCount] = useState(previous?.aiCount ?? 3);
  const [difficulty, setDifficulty] = useState<SpyAiDifficulty>(previous?.difficulty ?? "medium");
  const [settings, setSettings] = useState<SpySettings>(() =>
    normalizeSpySettings({ ...(previous?.settings ?? DEFAULT_SPY_SETTINGS), discussionMinutes: null }),
  );
  const [customWords, setCustomWords] = useState<CustomSpyWord[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  async function handleStart() {
    const trimmed = name.trim();
    const found = trimmed === "" ? "Type your name" : getSpySetupError(aiCount + 1, settings);
    setProblem(found);
    if (found !== null) {
      return;
    }
    setStarting(true);
    try {
      storeName(trimmed);
      storeAvatar(avatar);
      const words = customWords === null ? await loadAllSpyWords() : [];
      start({ name: trimmed, avatar, aiCount, difficulty, settings, words, customWords });
      void navigate(`${SPY}/solo/play`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Couldn't load the words");
      setStarting(false);
    }
  }

  return (
    <PageShell title="Solo vs AI" backTo={SPY}>
      <div className="grid max-w-xl gap-4">
        <Card className="grid gap-5">
          <CardTitle>You</CardTitle>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPicking(true)}
              aria-label="Change your avatar"
              className="grid size-12 shrink-0 place-items-center rounded-full transition hover:opacity-80"
            >
              <Avatar name={name || "?"} avatar={avatar} size="md" />
            </button>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Your name"
              maxLength={20}
              autoCapitalize="words"
              autoCorrect="off"
              aria-label="Your name"
              className={`${INPUT_CLASS} min-w-0 flex-1`}
            />
          </div>
        </Card>

        <Card className="grid gap-5">
          <CardTitle>Opponents</CardTitle>
          <Stepper label="AI players" value={aiCount} min={SOLO_MIN_AI} max={SOLO_MAX_AI} onChange={setAiCount} />
          <div className="grid gap-3">
            <Label>Difficulty</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Difficulty">
              {SPY_AI_DIFFICULTIES.map((level) => (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={difficulty === level}
                  onClick={() => setDifficulty(level)}
                  className={`rounded-full px-3 py-2 text-sm capitalize transition ${difficulty === level ? "bg-ivory text-ink" : "text-mist ring-1 ring-mist/40 hover:text-ivory"}`}
                >
                  {level}
                </button>
              ))}
            </div>
            <p className="text-sm text-mist">{DIFFICULTY_NOTES[difficulty]}</p>
          </div>
        </Card>

        <Card className="grid gap-5">
          <CardTitle>Rules</CardTitle>
          <SpySettingsForm
            settings={settings}
            onChange={setSettings}
            playerCount={aiCount + 1}
            mode="solo"
            customWordCount={customWords?.length ?? null}
          />
          <CustomWordsField activeCount={customWords?.length ?? null} onApply={setCustomWords} needsClues />
        </Card>

        {problem !== null && (
          <div role="alert" className="rounded-[1.75rem] bg-ink-raised p-5 ring-1 ring-gold">
            <UrgentNote>{problem}</UrgentNote>
          </div>
        )}

        <PillButton onClick={() => void handleStart()} disabled={starting} className="py-4 text-lg">
          {starting ? "Dealing…" : "Play"}
        </PillButton>
      </div>
      <Sheet open={picking} onClose={() => setPicking(false)} title="Your avatar">
        <AvatarPicker
          value={avatar}
          onChange={(picked) => {
            setAvatar(picked);
            setPicking(false);
          }}
        />
      </Sheet>
    </PageShell>
  );
}
