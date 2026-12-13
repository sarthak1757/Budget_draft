import { m, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { alivePlayers, getCurrentClueGiver, SPEED_ROUND, toSpyPrivateView, type SpyGameState } from "@budget-draft/shared";
import { Countdown } from "../../components/Countdown";
import { HandoffScreen } from "../../components/HandoffScreen";
import { Avatar } from "../../components/Avatar";
import { Label, PillButton, UrgentNote } from "../../components/brand/primitives";
import { CardGrid } from "../../components/spy/CardGrid";
import { ClueChain } from "../../components/spy/ClueChain";
import { EmergencyBanner, EmergencyButton } from "../../components/spy/EmergencyMeeting";
import { GuessPicker } from "../../components/spy/GuessPicker";
import { RoleCard } from "../../components/spy/RoleCard";
import { SpyResults } from "../../components/spy/SpyResults";
import { SpyScoreboard } from "../../components/spy/SpyScoreboard";
import { SpySessionAwards } from "../../components/spy/SpySessionAwards";
import type { SpyPlayerLook } from "../../components/spy/types";
import { VOTE_REVEAL_MS, VoteReveal } from "../../components/spy/VoteReveal";
import { VotePicker } from "../../components/spy/VotePicker";
import { Button, Card, CardTitle, PageShell } from "../../components/ui";
import { loadAllSpyWords } from "../../data/spyWords";
import { SPY } from "../../lib/routes";
import { useTimeUp } from "../../lib/useTimeUp";
import { currentVoterId, useSpyLocalStore } from "../../store/spyLocalStore";

function looks(game: SpyGameState): SpyPlayerLook[] {
  return game.players.map((player) => ({
    id: player.id,
    name: player.name,
    avatar: player.avatar,
    alive: player.alive,
    revealedRole: !player.alive || game.phase === "finished" ? player.role : null,
  }));
}

function nameOf(game: SpyGameState, playerId: string | null | undefined): string {
  return game.players.find((player) => player.id === playerId)?.name ?? "?";
}

// Spy on one phone. Each screen is shown only to the person who should see it:
// a hand-off screen comes first whenever the phone changes hands.
export function SpyLocalGamePage() {
  const store = useSpyLocalStore();
  const { game, step } = store;
  if (!game || !step) {
    return <Navigate to={SPY} replace />;
  }
  const players = looks(game);
  const header = `Spy · Round ${game.round}`;

  return (
    <PageShell title={step.kind === "results" ? "Game over" : header} backTo={SPY}>
      <div className="mx-auto grid w-full max-w-xl gap-6">
        {store.error !== null && (
          <p role="alert" onClick={store.clearError}>
            <UrgentNote>{store.error}</UrgentNote>
          </p>
        )}
        {step.kind === "reveal" && <RevealStep game={game} />}
        {step.kind === "clues" && <CluesStep game={game} players={players} />}
        {step.kind === "discussion" && <DiscussionStep game={game} players={players} endsAt={step.endsAt} />}
        {step.kind === "vote" && <VoteStep game={game} players={players} />}
        {step.kind === "voteReveal" && <VoteRevealStep game={game} players={players} />}
        {step.kind === "guess" && <GuessStep game={game} />}
        {step.kind === "guessResult" && <GuessResultStep game={game} />}
        {step.kind === "results" && <ResultsStep game={game} players={players} />}
      </div>
    </PageShell>
  );
}

function RevealStep({ game }: { game: SpyGameState }) {
  const step = useSpyLocalStore((store) => store.step);
  const { handOver, toggleCard, nextReveal, pickCard } = useSpyLocalStore();
  const reduce = useReducedMotion() === true;
  if (step?.kind !== "reveal") {
    return null;
  }
  const player = game.players[step.index];
  if (!player) {
    return null;
  }
  if (!step.handedOver) {
    return (
      <HandoffScreen
        playerName={player.name}
        purpose="turn"
        recentActivity={[`Card ${step.index + 1} of ${game.players.length}`]}
        message="Time to see your secret card. Don't let anyone else look."
        onReady={handOver}
      />
    );
  }
  const view = toSpyPrivateView(game, player.id);
  // Pick-a-card: first choose one of the face-down cards.
  if (step.picked === null && step.used !== undefined) {
    return (
      <div className="grid justify-items-center gap-5">
        <div className="grid gap-1 text-center">
          <Label>
            Card {step.index + 1} of {game.players.length}
          </Label>
          <p className="display-serif text-4xl text-ivory">{player.name}, pick a card</p>
          <p className="text-sm text-mist">Any card. Only you should look at it.</p>
        </div>
        <CardGrid count={game.players.length} used={step.used} onPick={pickCard} />
      </div>
    );
  }
  return (
    <div className="grid justify-items-center gap-6">
      <Label>{player.name}'s card</Label>
      {view && (
        <m.div
          className="w-full"
          // Pick-a-card: the picked card comes up from the grid.
          initial={step.picked === undefined || reduce ? false : { opacity: 0, scale: 0.55, y: 40 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
        >
          <RoleCard secret={view} shown={step.shown} onToggle={toggleCard} />
        </m.div>
      )}
      <PillButton onClick={nextReveal} disabled={!step.seen || step.shown} className="px-8 py-4">
        {step.index + 1 < game.players.length ? "Hidden. Pass it on →" : "Everyone's seen theirs. Start →"}
      </PillButton>
      {step.shown && <p className="text-sm text-mist">Hide your card before passing the phone.</p>}
    </div>
  );
}

function CluesStep({ game, players }: { game: SpyGameState; players: SpyPlayerLook[] }) {
  const nextClue = useSpyLocalStore((store) => store.nextClue);
  const emergency = useSpyLocalStore((store) => store.emergency);
  const timeUp = useSpyLocalStore((store) => store.timeUp);
  const endsAt = useSpyLocalStore((store) => (store.step?.kind === "clues" ? (store.step.endsAt ?? null) : null));
  useTimeUp(endsAt, timeUp);
  const currentId = getCurrentClueGiver(game);
  const current = players.find((player) => player.id === currentId);
  return (
    <>
      <div className="grid justify-items-center gap-3 py-6 text-center">
        <Label>
          Clue {game.turnIndex + 1} of {game.turnOrder.length}
          {game.settings.cluesPerVote > 1 && ` · lap ${game.lap} of ${game.settings.cluesPerVote}`}
        </Label>
        {current && <Avatar name={current.name} avatar={current.avatar} size="lg" />}
        <p className="display-serif text-5xl text-ivory">{current?.name}</p>
        <p className="text-mist">Say one word out loud that hints at the secret word.</p>
        {endsAt !== null && (
          <div className="w-full">
            <Countdown key={endsAt} deadline={endsAt} totalSeconds={SPEED_ROUND.clueSeconds} label="Clue" />
          </div>
        )}
        <PillButton className="mt-2 px-10 py-4 text-lg" onClick={nextClue} autoFocus>
          Next →
        </PillButton>
      </div>
      {game.settings.emergencyMeeting && game.emergency === null && game.clues.some((clue) => clue.round === game.round) && (
        <EmergencyButton
          callers={players.filter((player) => player.alive)}
          onCall={(playerId) => {
            if (playerId !== null) emergency(playerId);
          }}
        />
      )}
      <Card className="grid gap-3">
        <CardTitle>Clue order</CardTitle>
        <ClueChain clues={game.clues} players={players} round={game.round} spoken currentPlayerId={currentId} />
      </Card>
    </>
  );
}

function DiscussionStep({ game, players, endsAt }: { game: SpyGameState; players: SpyPlayerLook[]; endsAt: number | null }) {
  const startVoting = useSpyLocalStore((store) => store.startVoting);
  const timeUp = useSpyLocalStore((store) => store.timeUp);
  useTimeUp(endsAt, timeUp);
  const seconds = game.settings.speedRound
    ? SPEED_ROUND.discussionSeconds
    : game.settings.discussionMinutes === null
      ? null
      : game.settings.discussionMinutes * 60;
  return (
    <>
      {game.emergency !== null && game.emergency.round === game.round && <EmergencyBanner emergency={game.emergency} players={players} />}
      <div className="grid justify-items-center gap-4 py-6 text-center">
        <p className="display-serif text-5xl text-ivory">Talk it over</p>
        <p className="text-mist">Who sounded unsure? Then vote, one at a time, in secret.</p>
        {endsAt !== null && seconds !== null && (
          <div className="w-full">
            <Countdown deadline={endsAt} totalSeconds={seconds} label="Discussion" />
          </div>
        )}
        <PillButton className="px-10 py-4 text-lg" onClick={startVoting}>
          Start voting →
        </PillButton>
      </div>
      <Card className="grid gap-3">
        <CardTitle>Clues</CardTitle>
        <ClueChain clues={game.clues} players={players} round={game.round} spoken currentPlayerId={null} />
      </Card>
    </>
  );
}

function VoteStep({ game, players }: { game: SpyGameState; players: SpyPlayerLook[] }) {
  const step = useSpyLocalStore((store) => store.step);
  const { handOver, vote, timeUp } = useSpyLocalStore();
  const [selected, setSelected] = useState<string | null>(null);
  useTimeUp(step?.kind === "vote" ? step.endsAt : null, timeUp);
  if (step?.kind !== "vote") {
    return null;
  }
  const voterId = currentVoterId(game, step);
  const voters = alivePlayers(game);
  if (voterId === null) {
    return null;
  }
  if (!step.handedOver) {
    return (
      <HandoffScreen
        playerName={nameOf(game, voterId)}
        purpose="vote"
        recentActivity={[`Vote ${step.index + 1} of ${voters.length}`]}
        message="Vote in secret for who you think is the imposter."
        onReady={() => {
          setSelected(null);
          handOver();
        }}
      />
    );
  }
  return (
    <div className="grid gap-5">
      <div className="grid gap-1 text-center">
        <Label>{nameOf(game, voterId)}, your vote</Label>
        <p className="display-serif text-4xl text-ivory">Who is the imposter?</p>
      </div>
      {step.endsAt !== null && step.endsAt !== undefined && (
        <Countdown key={step.endsAt} deadline={step.endsAt} totalSeconds={SPEED_ROUND.voteSeconds} label="Vote" />
      )}
      <VotePicker players={players} voterId={voterId} selectedId={selected} onVote={setSelected} noImposter={game.settings.chaos} />
      <PillButton
        className="py-4 text-lg"
        disabled={selected === null}
        onClick={() => {
          if (selected !== null) {
            vote(selected);
            setSelected(null);
          }
        }}
      >
        Lock in my vote
      </PillButton>
    </div>
  );
}

function VoteRevealStep({ game, players }: { game: SpyGameState; players: SpyPlayerLook[] }) {
  const afterVoteReveal = useSpyLocalStore((store) => store.afterVoteReveal);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), VOTE_REVEAL_MS);
    return () => clearTimeout(timer);
  }, []);
  const result = game.voteResults[game.voteResults.length - 1];
  if (!result) {
    return null;
  }
  return (
    <div className="grid gap-6">
      <p className="display-serif text-center text-5xl text-ivory">The votes are in</p>
      <VoteReveal result={result} players={players} />
      <PillButton className="py-4 text-lg" disabled={!ready} onClick={afterVoteReveal}>
        {game.phase === "guess" ? "The imposter gets one guess →" : game.phase === "finished" ? "See who won →" : "Next round →"}
      </PillButton>
    </div>
  );
}

function GuessStep({ game }: { game: SpyGameState }) {
  const step = useSpyLocalStore((store) => store.step);
  const { handOver, guess, timeUp } = useSpyLocalStore();
  const guesserId = game.guess?.playerId ?? null;
  useTimeUp(step?.kind === "guess" ? step.endsAt : null, timeUp);
  if (step?.kind !== "guess" || guesserId === null) {
    return null;
  }
  if (!step.handedOver) {
    return (
      <HandoffScreen
        playerName={nameOf(game, guesserId)}
        purpose="turn"
        recentActivity={[]}
        message="You were caught, but you get one guess at the secret word."
        onReady={handOver}
      />
    );
  }
  return (
    <div className="grid gap-4">
      {step.endsAt !== null && step.endsAt !== undefined && (
        <Countdown deadline={step.endsAt} totalSeconds={SPEED_ROUND.guessSeconds} label="Guess" />
      )}
      <GuessPicker options={game.guess?.options ?? []} onGuess={guess} />
    </div>
  );
}

function GuessResultStep({ game }: { game: SpyGameState }) {
  const step = useSpyLocalStore((store) => store.step);
  const afterGuessResult = useSpyLocalStore((store) => store.afterGuessResult);
  if (step?.kind !== "guessResult") {
    return null;
  }
  const { guess } = step;
  return (
    <div className="grid justify-items-center gap-4 py-8 text-center" aria-live="polite">
      <Label>
        {guess.guessed === null ? `${nameOf(game, guess.playerId)} ran out of time` : `${nameOf(game, guess.playerId)} guessed`}
      </Label>
      <p className="display-serif text-6xl text-ivory">{guess.guessed ?? "No guess"}</p>
      <p className={`display-serif text-3xl ${guess.correct === true ? "text-gold" : "text-mist"}`}>
        {guess.correct === true ? "Correct! The imposters win." : guess.guessed === null ? "Too slow!" : "Wrong!"}
      </p>
      <PillButton className="px-10 py-4 text-lg" onClick={afterGuessResult}>
        {game.phase === "finished" ? "See who won →" : "Next round →"}
      </PillButton>
    </div>
  );
}

function ResultsStep({ game, players }: { game: SpyGameState; players: SpyPlayerLook[] }) {
  const navigate = useNavigate();
  const { scoreboard, setup, start, quit } = useSpyLocalStore();
  const [dealing, setDealing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function playAgain() {
    if (!setup) {
      return;
    }
    setDealing(true);
    try {
      const customWords = setup.customWords ?? null;
      start({
        players: setup.players,
        settings: setup.settings,
        customWords,
        reveal: setup.reveal ?? "cards",
        words: customWords === null ? await loadAllSpyWords() : [],
      });
    } catch (dealError) {
      setError(dealError instanceof Error ? dealError.message : "Couldn't load the words");
    } finally {
      setDealing(false);
    }
  }

  return (
    <>
      <SpyResults
        winner={game.winner ?? "citizens"}
        secretWord={game.secretWord}
        categoryName={game.categoryName}
        players={players}
        scores={game.scores}
        roleOf={(id) => game.players.find((player) => player.id === id)?.role ?? null}
        wordOf={(id) => (game.settings.undercover ? (game.players.find((player) => player.id === id)?.word ?? null) : null)}
      />
      <Card className="grid gap-3">
        <CardTitle>Session so far</CardTitle>
        <SpySessionAwards entries={scoreboard.filter((entry) => game.players.some((player) => player.id === entry.playerId))} />
        <SpyScoreboard entries={scoreboard.filter((entry) => game.players.some((player) => player.id === entry.playerId))} />
      </Card>
      {error !== null && <UrgentNote>{error}</UrgentNote>}
      <div className="grid gap-2 sm:grid-cols-2">
        <PillButton className="py-4 text-lg" disabled={dealing} onClick={() => void playAgain()}>
          {dealing ? "Dealing…" : "Play again"}
        </PillButton>
        <Button
          variant="secondary"
          onClick={() => {
            quit();
            void navigate(`${SPY}/setup`);
          }}
        >
          Change players or rules
        </Button>
      </div>
    </>
  );
}
