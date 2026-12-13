import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  CLUE_MAX_LENGTH,
  SPY_NO_IMPOSTER,
  type SpyPrivateView,
  type SpyPublicState,
  type SpyScoreboardEntry,
  type SpyTimers,
} from "@budget-draft/shared";
import { Avatar } from "../Avatar";
import { INPUT_CLASS, Label, PillButton } from "../brand/primitives";
import { Countdown } from "../Countdown";
import { Button, Card, CardTitle } from "../ui";
import { ClueChain } from "./ClueChain";
import { GuessPicker } from "./GuessPicker";
import { RoleCard } from "./RoleCard";
import { SpyResults } from "./SpyResults";
import { SpyScoreboard } from "./SpyScoreboard";
import { SpySessionAwards } from "./SpySessionAwards";
import type { SpyPlayerLook } from "./types";
import { VoteReveal } from "./VoteReveal";
import { VotePicker } from "./VotePicker";
import { canCallEmergency, EmergencyBanner, EmergencyButton } from "./EmergencyMeeting";

function looks(game: SpyPublicState): SpyPlayerLook[] {
  return game.players.map(({ id, name, avatar, alive, revealedRole }) => ({ id, name, avatar, alive, revealedRole }));
}

export interface SpyTableActions {
  clue: (text: string) => Promise<boolean> | boolean; // true once the clue was accepted
  vote: (targetId: string) => void;
  guess: (word: string) => void;
  emergency: () => void;
}

interface SpyTableProps {
  game: SpyPublicState;
  view: SpyPrivateView | null; // this player's own word or role
  playerId: string | null;
  busy: boolean;
  actions: SpyTableActions;
  scoreboard: SpyScoreboardEntry[];
  timers: SpyTimers; // for the countdown bars (they only run when the game has deadlines)
  thinkingId?: string | null; // Solo vs AI: an AI player is "thinking"
  finishedActions: ReactNode; // the buttons under the results (rematch, back…)
  onRevealOpen?: (open: boolean) => void; // Solo vs AI: the AI waits while a vote result is on screen
  discussionChat?: ReactNode; // online: the chat during the discussion
  onEndDiscussion?: () => void; // the host can start the vote early
}

// One player's view of a Spy game in progress (and its results): an online
// room, or Solo vs AI. Only public state plus this player's own view.
export function SpyTable({
  game,
  view,
  playerId,
  busy,
  actions,
  scoreboard,
  timers,
  thinkingId = null,
  finishedActions,
  onRevealOpen,
  discussionChat = null,
  onEndDiscussion,
}: SpyTableProps) {
  const players = looks(game);
  const me = game.players.find((player) => player.id === playerId);
  const nameOf = (id: string | null | undefined) => game.players.find((player) => player.id === id)?.name ?? "?";
  const [cardShown, setCardShown] = useState(false);
  // The card panel starts open at the beginning of a game; after that it's up to the player.
  const [cardOpen, setCardOpen] = useState(() => game.round === 1 && game.clues.length === 0);

  // The latest vote result shows until it's dismissed (or the next one comes).
  const [seenVotes, setSeenVotes] = useState(game.voteResults.length);
  const latest = game.voteResults[game.voteResults.length - 1];
  const showReveal = latest !== undefined && game.voteResults.length > seenVotes;
  useEffect(() => {
    onRevealOpen?.(showReveal && game.phase !== "finished");
  }, [showReveal, game.phase, onRevealOpen]);

  // A wrong guess goes straight to the next round, so say what happened.
  const previous = useRef(game);
  const [guessNote, setGuessNote] = useState<string | null>(null);
  useEffect(() => {
    const before = previous.current;
    if (before.phase === "guess" && game.phase === "clues" && before.guess) {
      setGuessNote(`${nameOf(before.guess.playerId)} guessed wrong. The game goes on!`);
    }
    if (game.phase === "voting" || game.phase === "finished") {
      setGuessNote(null);
    }
    previous.current = game;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on every new state
  }, [game]);

  if (game.phase === "finished") {
    const guess = game.guess;
    return (
      <div className="mx-auto grid max-w-xl gap-6">
        {latest && showReveal && (
          <Card className="grid gap-4">
            <CardTitle>The last vote</CardTitle>
            <VoteReveal key={game.voteResults.length} result={latest} players={players} />
          </Card>
        )}
        {guess && guess.guessed !== null && (
          <p className="text-center text-mist">
            {nameOf(guess.playerId)} guessed <span className="text-ivory">{guess.guessed}</span>
            {guess.correct === true ? " — correct!" : " — wrong."}
          </p>
        )}
        <SpyResults
          winner={game.winner ?? "citizens"}
          secretWord={game.secretWord ?? ""}
          categoryName={game.categoryName ?? ""}
          players={players}
          scores={game.scores}
          roleOf={(id) => game.players.find((player) => player.id === id)?.revealedRole ?? null}
        />
        <Card className="grid gap-3">
          <CardTitle>Session so far</CardTitle>
          <SpySessionAwards entries={scoreboard} />
          <SpyScoreboard entries={scoreboard} highlightId={playerId} />
        </Card>
        {finishedActions}
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-xl gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="display-serif text-4xl text-ivory">Round {game.round}</h1>
        <Label>
          {game.cluesPerVote > 1 && game.phase === "clues" && `Lap ${game.lap}/${game.cluesPerVote} · `}
          {game.spyCount === null ? "Chaos · ? imposters" : `${game.spyCount} ${game.spyCount === 1 ? "imposter" : "imposters"}`}
        </Label>
      </div>

      {view && me && (
        <details
          className="group rounded-[1.75rem] bg-ink-raised ring-1 ring-mist/20"
          open={cardOpen}
          onToggle={(event) => setCardOpen(event.currentTarget.open)}
        >
          <summary className="cursor-pointer list-none px-5 py-3 text-sm text-mist">
            <span className="group-open:hidden">Show my card</span>
            <span className="hidden group-open:inline">My card</span>
          </summary>
          <div className="px-5 pb-5">
            <RoleCard secret={view} shown={cardShown} onToggle={() => setCardShown(!cardShown)} />
          </div>
        </details>
      )}
      {!me && <p className="text-center text-mist">You're watching. You'll get a seat in the next game.</p>}
      {me && !me.alive && <p className="text-center text-gold">You're out. Watch how it ends!</p>}

      {latest && showReveal && (
        <Card className="grid gap-4">
          <CardTitle>Round {latest.round} vote</CardTitle>
          <VoteReveal key={game.voteResults.length} result={latest} players={players} />
          <Button variant="secondary" onClick={() => setSeenVotes(game.voteResults.length)}>
            Got it
          </Button>
        </Card>
      )}
      {guessNote !== null && (
        <p role="status" className="text-center text-gold">
          {guessNote}
        </p>
      )}

      {game.emergency !== null && game.emergency.round === game.round && (game.phase === "discussion" || game.phase === "voting") && (
        <EmergencyBanner emergency={game.emergency} players={players} />
      )}

      {game.phase === "clues" && me?.alive === true && canCallEmergency(game) && (
        <EmergencyButton onCall={actions.emergency} disabled={busy} />
      )}

      {game.phase === "clues" && (
        <CluesPanel
          game={game}
          players={players}
          playerId={playerId}
          busy={busy}
          onClue={actions.clue}
          clueSeconds={timers.clueSeconds}
          thinking={thinkingId !== null && thinkingId === game.currentPlayerId}
        />
      )}

      {game.phase === "discussion" && (
        <>
          <Card className="grid gap-4">
            <Countdown deadline={game.deadline} totalSeconds={timers.discussionSeconds ?? 0} label="Discussion" />
            <p className="display-serif text-3xl text-ivory">Talk it over</p>
            <p className="text-mist">Who sounded unsure? The vote opens when the time is up.</p>
            {onEndDiscussion && (
              <Button variant="secondary" onClick={onEndDiscussion} disabled={busy}>
                Start the vote now
              </Button>
            )}
            <ClueChain clues={game.clues} players={players} round={game.round} spoken={false} currentPlayerId={null} />
          </Card>
          {discussionChat}
        </>
      )}

      {game.phase === "voting" && (
        <Card className="grid gap-4">
          <Countdown deadline={game.deadline} totalSeconds={timers.voteSeconds} label="Vote" />
          <p className="display-serif text-3xl text-ivory">Who is the imposter?</p>
          {me?.alive === true && playerId !== null ? (
            view?.myVote ? (
              <p className="text-mist">
                You voted for <span className="text-ivory">{view.myVote === SPY_NO_IMPOSTER ? "No imposter" : nameOf(view.myVote)}</span>.
                Waiting for the others…
              </p>
            ) : (
              <VotePicker
                players={players}
                voterId={playerId}
                selectedId={null}
                onVote={actions.vote}
                disabled={busy}
                noImposter={game.chaos}
              />
            )
          ) : (
            <p className="text-mist">The players are voting…</p>
          )}
          <Label>
            {game.votedIds.length} of {game.players.filter((player) => player.alive).length} voted · votes stay secret until everyone's in
          </Label>
          <ClueChain clues={game.clues} players={players} round={game.round} spoken={false} currentPlayerId={null} />
        </Card>
      )}

      {game.phase === "guess" && (
        <Card className="grid gap-4">
          <Countdown deadline={game.deadline} totalSeconds={timers.guessSeconds} label="Guess" />
          {view?.guessOptions ? (
            <GuessPicker options={view.guessOptions} onGuess={actions.guess} disabled={busy} />
          ) : (
            <p className="text-center text-mist">
              <span className="text-ivory">{nameOf(game.guess?.playerId)}</span> was an imposter, and gets one guess at the word…
            </p>
          )}
        </Card>
      )}
    </div>
  );
}

function CluesPanel({
  game,
  players,
  playerId,
  busy,
  onClue,
  clueSeconds,
  thinking,
}: {
  game: SpyPublicState;
  players: SpyPlayerLook[];
  playerId: string | null;
  busy: boolean;
  onClue: SpyTableActions["clue"];
  clueSeconds: number;
  thinking: boolean;
}) {
  const [text, setText] = useState("");
  const myTurn = game.currentPlayerId !== null && game.currentPlayerId === playerId;
  const current = players.find((player) => player.id === game.currentPlayerId);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (await onClue(text)) {
      setText("");
    }
  }

  return (
    <Card className="grid gap-4">
      <Countdown deadline={game.deadline} totalSeconds={clueSeconds} label={myTurn ? "Your clue" : "Clue"} />
      {myTurn ? (
        <form onSubmit={(event) => void send(event)} className="grid gap-3">
          <Label className="text-gold">Your turn: one word that hints at the word</Label>
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(event) => setText(event.target.value.replace(/\s/g, ""))}
              maxLength={CLUE_MAX_LENGTH}
              autoFocus
              autoCapitalize="off"
              autoComplete="off"
              aria-label="Your clue"
              placeholder="One word"
              className={`${INPUT_CLASS} min-w-0 flex-1`}
            />
            <PillButton type="submit" disabled={busy || text.trim() === ""}>
              Send
            </PillButton>
          </div>
        </form>
      ) : (
        current && (
          <p className="flex items-center gap-2 text-mist">
            <Avatar name={current.name} avatar={current.avatar} size="sm" />
            {thinking ? "" : "Waiting for "}
            <span className="text-ivory">{current.name}</span>
            {thinking ? " is thinking…" : "…"}
          </p>
        )
      )}
      <ClueChain clues={game.clues} players={players} round={game.round} spoken={false} currentPlayerId={game.currentPlayerId} />
    </Card>
  );
}
