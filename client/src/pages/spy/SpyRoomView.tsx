import { RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CLUE_MAX_LENGTH, SPY_GUESS_SECONDS, SPY_VOTE_SECONDS, type RoomSnapshot, type SpyPublicState } from "@budget-draft/shared";
import { Avatar } from "../../components/Avatar";
import { ICON_STROKE, INPUT_CLASS, Label, PillButton } from "../../components/brand/primitives";
import { Countdown } from "../../components/Countdown";
import { LobbyView } from "../../components/LobbyView";
import { ClueChain } from "../../components/spy/ClueChain";
import { CustomWordsField } from "../../components/spy/CustomWordsField";
import { GuessPicker } from "../../components/spy/GuessPicker";
import { RoleCard } from "../../components/spy/RoleCard";
import { SpyResults } from "../../components/spy/SpyResults";
import { SpyScoreboard } from "../../components/spy/SpyScoreboard";
import { SpySettingsForm } from "../../components/spy/SpySettingsForm";
import type { SpyPlayerLook } from "../../components/spy/types";
import { VoteReveal } from "../../components/spy/VoteReveal";
import { VotePicker } from "../../components/spy/VotePicker";
import { Button, Card, CardTitle } from "../../components/ui";
import { useOnlineStore } from "../../store/onlineStore";

interface SpyRoomViewProps {
  room: RoomSnapshot;
  playerId: string | null;
  busy: boolean;
  onLeave: () => void;
}

// An online Spy room: the shared lobby, then the game. Everyone sees the
// public state; this player's word or role comes separately (spyView).
export function SpyRoomView({ room, playerId, busy, onLeave }: SpyRoomViewProps) {
  const store = useOnlineStore();
  const spy = room.spy;
  if (spy === null) {
    return null;
  }
  const isHost = room.hostId !== null && room.hostId === playerId;
  if (spy.game === null) {
    const connected = room.players.filter((player) => player.isConnected).length;
    return (
      <LobbyView
        room={room}
        playerId={playerId}
        categories={[]}
        busy={busy}
        onChangeSettings={() => undefined}
        onBestOf={() => undefined}
        hostPin={store.hostPin}
        onSetPin={(pin) => void store.setRoomPin(pin)}
        onReady={store.setReady}
        onKick={store.kick}
        onMakeHost={store.makeHost}
        onChat={store.sendChat}
        onAvatar={store.setAvatar}
        onStart={store.startGame}
        onLeave={onLeave}
        gameSettings={
          <>
            <SpySettingsForm
              settings={spy.settings}
              onChange={(settings) => void store.spySettings(settings)}
              playerCount={connected}
              mode="online"
              disabled={!isHost || busy}
              customWordCount={spy.customWordCount}
            />
            {isHost && <CustomWordsField activeCount={spy.customWordCount} onApply={store.spyCustomWords} disabled={busy} />}
            {spy.scoreboard.length > 0 && (
              <div className="grid gap-2">
                <Label>Scoreboard</Label>
                <SpyScoreboard entries={spy.scoreboard} highlightId={playerId} />
              </div>
            )}
          </>
        }
      />
    );
  }
  return <SpyGame room={room} game={spy.game} playerId={playerId} isHost={isHost} busy={busy} onLeave={onLeave} />;
}

function looks(game: SpyPublicState): SpyPlayerLook[] {
  return game.players.map(({ id, name, avatar, alive, revealedRole }) => ({ id, name, avatar, alive, revealedRole }));
}

function SpyGame({
  room,
  game,
  playerId,
  isHost,
  busy,
  onLeave,
}: {
  room: RoomSnapshot;
  game: SpyPublicState;
  playerId: string | null;
  isHost: boolean;
  busy: boolean;
  onLeave: () => void;
}) {
  const store = useOnlineStore();
  const view = store.spyView;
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
          <CardTitle>Scoreboard</CardTitle>
          <SpyScoreboard entries={room.spy?.scoreboard ?? []} highlightId={playerId} />
        </Card>
        <div className="grid gap-2 sm:grid-cols-2">
          {isHost && (
            <Button variant="secondary" onClick={store.rematch} disabled={busy}>
              <RotateCcw size={16} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
              Rematch
            </Button>
          )}
          <Button variant="ghost" onClick={onLeave}>
            Back to home
          </Button>
        </div>
        {!isHost && <p className="text-sm text-mist">The host can start a rematch with everyone here. Scores carry over.</p>}
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-xl gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="display-serif text-4xl text-ivory">Round {game.round}</h1>
        <Label>
          {game.cluesPerVote > 1 && game.phase === "clues" && `Lap ${game.lap}/${game.cluesPerVote} · `}
          {game.spyCount} {game.spyCount === 1 ? "spy" : "spies"}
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

      {game.phase === "clues" && <CluesPanel game={game} players={players} playerId={playerId} busy={busy} />}

      {game.phase === "voting" && (
        <Card className="grid gap-4">
          <Countdown deadline={game.deadline} totalSeconds={SPY_VOTE_SECONDS} label="Vote" />
          <p className="display-serif text-3xl text-ivory">Who is the spy?</p>
          {me?.alive === true && playerId !== null ? (
            view?.myVote ? (
              <p className="text-mist">
                You voted for <span className="text-ivory">{nameOf(view.myVote)}</span>. Waiting for the others…
              </p>
            ) : (
              <VotePicker players={players} voterId={playerId} selectedId={null} onVote={(id) => void store.spyVote(id)} disabled={busy} />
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
          <Countdown deadline={game.deadline} totalSeconds={SPY_GUESS_SECONDS} label="Guess" />
          {view?.guessOptions ? (
            <GuessPicker options={view.guessOptions} onGuess={(word) => void store.spyGuess(word)} disabled={busy} />
          ) : (
            <p className="text-center text-mist">
              <span className="text-ivory">{nameOf(game.guess?.playerId)}</span> was a spy, and gets one guess at the word…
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
}: {
  game: SpyPublicState;
  players: SpyPlayerLook[];
  playerId: string | null;
  busy: boolean;
}) {
  const store = useOnlineStore();
  const [text, setText] = useState("");
  const myTurn = game.currentPlayerId !== null && game.currentPlayerId === playerId;
  const current = players.find((player) => player.id === game.currentPlayerId);
  const clueSeconds = useOnlineStore((state) => state.room?.spy?.settings.clueSeconds ?? 30);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (await store.spyClue(text)) {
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
            Waiting for <span className="text-ivory">{current.name}</span>…
          </p>
        )
      )}
      <ClueChain clues={game.clues} players={players} round={game.round} spoken={false} currentPlayerId={game.currentPlayerId} />
    </Card>
  );
}
