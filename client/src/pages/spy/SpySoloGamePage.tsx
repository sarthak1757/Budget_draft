import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { spyTimers, toSpyPrivateView, toSpyPublicState } from "@budget-draft/shared";
import { ICON_STROKE, UrgentNote } from "../../components/brand/primitives";
import { SpyTable } from "../../components/spy/SpyTable";
import { Button, PageShell } from "../../components/ui";
import { loadAllSpyWords } from "../../data/spyWords";
import { SPY } from "../../lib/routes";
import { useTimeUp } from "../../lib/useTimeUp";
import { nextAiAction, SOLO_HUMAN_ID, useSpySoloStore } from "../../store/spySoloStore";

// How long an AI player "thinks" before a clue, vote or guess.
const THINK_MS = { clue: [900, 1600], vote: [400, 900], guess: [1200, 1800], discussion: [600, 900] } as const;

export function SpySoloGamePage() {
  const navigate = useNavigate();
  const store = useSpySoloStore();
  const { game, setup, words, customWords, aiStep } = store;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revealOpen, setRevealOpen] = useState(false);
  const needsWords = game !== null && words.length === 0 && customWords === null;

  // After a reload the AI needs its words back (they're never saved).
  useEffect(() => {
    if (!needsWords) {
      return;
    }
    loadAllSpyWords()
      .then(store.setWords)
      .catch(() => setLoadError("Couldn't load the words for the AI players."));
  }, [needsWords, store.setWords]);

  const action = game === null || needsWords || revealOpen ? null : nextAiAction(game);
  useEffect(() => {
    if (action === null) {
      return;
    }
    const [min, max] = THINK_MS[action.kind];
    const timer = setTimeout(() => aiStep(), min + Math.random() * (max - min));
    return () => clearTimeout(timer);
  }, [game, action, aiStep]);

  // Speed Round: your clue, vote or guess times out (the AI is never too slow).
  const yourDeadline = game !== null && action === null && !revealOpen && game.phase !== "finished" ? game.deadline : null;
  useTimeUp(yourDeadline, store.timeUp);

  const publicState = useMemo(() => (game === null ? null : toSpyPublicState(game)), [game]);
  const view = useMemo(() => (game === null ? null : toSpyPrivateView(game, SOLO_HUMAN_ID)), [game]);

  if (game === null || setup === null || publicState === null) {
    return <Navigate to={`${SPY}/solo`} replace />;
  }

  function playAgain() {
    if (!setup) return;
    const again = async () => {
      const packWords = customWords === null ? await loadAllSpyWords() : [];
      store.start({ ...setup, words: packWords, customWords });
    };
    void again();
  }

  return (
    <PageShell title={`Solo · ${setup.difficulty}`} backTo={SPY}>
      {loadError !== null && <UrgentNote>{loadError}</UrgentNote>}
      {store.error !== null && (
        <p role="alert" className="mx-auto mb-4 max-w-xl text-center text-gold">
          {store.error}
        </p>
      )}
      <SpyTable
        key={store.dealtAt}
        game={publicState}
        view={view}
        playerId={SOLO_HUMAN_ID}
        busy={false}
        actions={{ clue: store.clue, vote: store.vote, guess: store.guess, emergency: store.emergency }}
        scoreboard={store.scoreboard}
        timers={spyTimers(game.settings)}
        thinkingId={action?.kind === "clue" ? action.playerId : null}
        onRevealOpen={setRevealOpen}
        finishedActions={
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="secondary" onClick={playAgain}>
              <RotateCcw size={16} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
              Play again
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                store.quit();
                void navigate(SPY);
              }}
            >
              Back to home
            </Button>
          </div>
        }
      />
    </PageShell>
  );
}
