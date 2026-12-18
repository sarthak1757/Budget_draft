import { Eye, RotateCcw } from "lucide-react";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import {
  gamePath,
  getCurrentPlayerId,
  isSeriesOver,
  PIN_REQUIRED_ERROR,
  WRONG_PIN_ERROR,
  type PublicPlayerState,
  type RoomSnapshot,
} from "@budget-draft/shared";
import { ArrowLink, ICON_STROKE, Label, UrgentNote } from "../components/brand/primitives";
import { Countdown } from "../components/Countdown";
import { isFourDigits, PinField } from "../components/PinField";
import { YourTurnBanner } from "../components/YourTurnBanner";
import { GameBoard } from "../components/GameBoard";
import { LobbyView } from "../components/LobbyView";
import { ReactionBar, ReactionLayer } from "../components/Reactions";
import { PublicRoomCountdown, VoteKickPanel } from "../components/QuickPlay";
import { ReconnectingOverlay } from "../components/ReconnectingOverlay";
import { SeriesScoreboard, SeriesStrip, SeriesWinner } from "../components/SeriesBoard";
import { Button, ErrorBox, PageShell, Spinner } from "../components/ui";
import { VotePanel } from "../components/VotePanel";
import { fetchCategories } from "../lib/categories";
import { loadLayoutAnimations } from "../lib/layoutAnimations";
import { lazyNamed } from "../lib/lazyNamed";
import { loadResultsView } from "../lib/lazyPages";
import { getStoredName } from "../lib/playerStorage";
import { useAsync } from "../lib/useAsync";
import { useOnlineStore } from "../store/onlineStore";
import { BD } from "../lib/routes";
import { SpyRoomView } from "./spy/SpyRoomView";

export function RoomPage() {
  const code = (useParams().code ?? "").toUpperCase();
  const navigate = useNavigate();
  const name = getStoredName();
  const store = useOnlineStore();
  const categories = useAsync(fetchCategories, []);
  const enterRoom = store.enterRoom;
  const currentCode = store.code;

  // Connect and join when we arrive. We deliberately don't leave on unmount:
  // only the Leave button leaves, so an accidental back-swipe keeps your seat.
  useEffect(() => {
    if (name !== "" && currentCode !== code) {
      enterRoom(code, name);
    }
  }, [code, name, currentCode, enterRoom]);

  // The lobby's rows and the "Back online" toast use layout animations,
  // which download separately: start that now, while the room connects.
  useEffect(() => {
    loadLayoutAnimations();
  }, []);

  if (name === "") {
    // Opened a room link without a name yet: ask for one first.
    return <Navigate to={`/join/${code}`} replace />;
  }

  async function handleLeave() {
    const home = gamePath(store.room?.gameType ?? "budget-draft");
    await store.leaveRoom();
    void navigate(home);
  }

  if (store.kicked) {
    return (
      <PageShell title="You were removed" backTo={BD}>
        <p className="text-mist">You were removed from room {code}. You can start your own game or join another room.</p>
        <div className="mt-8 grid gap-3 sm:max-w-sm">
          <Button onClick={handleLeave}>Back to home</Button>
          <ArrowLink to="/join">Join another room</ArrowLink>
        </div>
      </PageShell>
    );
  }

  if (store.joinError !== null && isPinError(store.joinError)) {
    return <PinPrompt code={code} error={store.joinError} onSubmit={store.retryWithPin} />;
  }

  if (store.joinError !== null) {
    return (
      <PageShell title="Couldn't join" backTo={BD}>
        <ErrorBox message={store.joinError} />
        <ArrowLink to="/join" className="mt-6">
          Try another code
        </ArrowLink>
      </PageShell>
    );
  }

  const room = store.room;
  if (room === null || store.code !== code) {
    return (
      <PageShell>
        <Spinner label="Joining room…" />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PublicRoomCountdown room={room} />
      {room.gameType === "spy" ? (
        <SpyRoomView room={room} playerId={store.playerId} busy={store.busy} onLeave={() => void handleLeave()} />
      ) : (
        <RoomContent
          room={room}
          playerId={store.playerId}
          categories={categories.status === "ready" ? categories.data : []}
          busy={store.busy}
          onLeave={handleLeave}
        />
      )}
      {store.actionError && (
        <p role="alert" className="mt-4 text-center">
          <UrgentNote>{store.actionError}</UrgentNote>
        </p>
      )}
      {(room.game !== null || (room.spy?.game ?? null) !== null) && !isSpectator(room, store.playerId) && (
        <div className="mt-6">
          <ReactionBar onReact={store.react} />
        </div>
      )}
      <VoteKickPanel room={room} playerId={store.playerId} onVote={(targetId) => void store.voteKick(targetId)} />
      <ReactionLayer reactions={store.reactions} />
      {store.connection === "reconnecting" && <ReconnectingOverlay />}
    </PageShell>
  );
}

interface RoomContentProps {
  room: RoomSnapshot;
  playerId: string | null;
  categories: Awaited<ReturnType<typeof fetchCategories>>;
  busy: boolean;
  onLeave: () => void;
}

// Split out of the main chunk; fetched as soon as a game starts (below), so
// it's ready by the time the results show.
const ResultsView = lazyNamed(loadResultsView, "ResultsView");

function RoomContent({ room, playerId, categories, busy, onLeave }: RoomContentProps) {
  const store = useOnlineStore();
  const game = room.game;
  const gameStarted = game !== null;

  useEffect(() => {
    if (gameStarted) {
      void loadResultsView();
    }
  }, [gameStarted]);

  if (game === null) {
    return (
      <LobbyView
        room={room}
        playerId={playerId}
        categories={categories}
        busy={busy}
        onChangeSettings={store.updateSettings}
        onBestOf={store.setBestOf}
        hostPin={store.hostPin}
        onSetPin={(pin) => void store.setRoomPin(pin)}
        onReady={store.setReady}
        onKick={store.kick}
        onMakeHost={store.makeHost}
        onChat={store.sendChat}
        onAvatar={store.setAvatar}
        onStart={store.startGame}
        onLeave={onLeave}
      />
    );
  }

  const me: PublicPlayerState | undefined = game.players.find((player) => player.id === playerId);
  const watching = isSpectator(room, playerId);

  const series = room.series;

  if (game.phase === "finished") {
    const isHost = room.hostId === playerId;
    const seriesOver = series !== null && isSeriesOver(series);
    let rematchLabel = "Rematch";
    if (series !== null) {
      rematchLabel = seriesOver ? "New series" : `Next game (${series.gamesPlayed + 1} of ${series.bestOf})`;
    }
    return (
      <>
        {seriesOver ? (
          <div className="mb-10">
            <SeriesWinner series={series} />
          </div>
        ) : (
          <h1 className="display-serif mb-10 text-5xl text-ivory sm:text-7xl">
            {series === null ? "Results" : `Game ${series.gamesPlayed} results`}
          </h1>
        )}
        {series !== null && (
          <div className="mb-10">
            <SeriesScoreboard series={series} viewerId={playerId} />
          </div>
        )}
        {seriesOver && <h2 className="display-serif mb-6 text-4xl text-ivory sm:text-5xl">Last game</h2>}
        {room.results ? (
          <Suspense fallback={<Spinner />}>
            <ResultsView
              players={game.players}
              viewerId={playerId}
              results={room.results}
              requiredRoles={game.requiredRoles}
              pool={game.finalPool}
              categorySize={game.categorySize}
              actions={
                <>
                  {isHost && (
                    <Button variant="secondary" onClick={store.rematch} disabled={busy}>
                      <RotateCcw size={16} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
                      {rematchLabel}
                    </Button>
                  )}
                  <Button variant="ghost" onClick={onLeave}>
                    Back to home
                  </Button>
                </>
              }
            />
          </Suspense>
        ) : (
          <Spinner />
        )}
        {!isHost && (
          <p className="mt-6 text-sm text-mist">
            {watching
              ? "You'll get a seat in the next game when the host starts a rematch."
              : series === null
                ? "The host can start a rematch with everyone here."
                : seriesOver
                  ? "The host can start a new series with everyone here."
                  : "The host starts the next game of the series."}
          </p>
        )}
      </>
    );
  }

  if (game.phase === "voting") {
    if (!me) {
      return (
        <p className="text-center">
          <Label>The players are voting…</Label>
        </p>
      );
    }
    return (
      <>
        {series !== null && <SeriesStrip series={series} />}
        <VotePanel
          voterId={me.id}
          voterName={me.name}
          players={game.players}
          selectedId={game.votes[me.id]}
          disabled={busy}
          timer={<Countdown deadline={game.voteDeadline} totalSeconds={game.settings.voteSeconds} label="Voting closes in" />}
          onVote={store.vote}
        />
      </>
    );
  }

  const currentId = getCurrentPlayerId(game);
  const current = game.players.find((player) => player.id === currentId);
  const isMyTurn = currentId !== null && currentId === playerId;
  let turnLabel = "";
  if (isMyTurn) {
    turnLabel = "It's your turn";
  } else if (current) {
    turnLabel = watching ? `${current.name}'s turn` : `Waiting for ${current.name}…`;
  }

  return (
    <>
      <YourTurnBanner isMyTurn={isMyTurn} />
      {watching && <WatchingBanner />}
      {series !== null && <SeriesStrip series={series} />}
      <GameBoard
        state={game}
        viewerId={playerId}
        canAct={isMyTurn}
        busy={busy}
        turnLabel={turnLabel}
        onMove={store.act}
        peeked={store.peeked}
        onPeek={store.peek}
      />
      <div className="mt-6 text-center">
        <Button variant="ghost" className="py-2 text-sm" onClick={onLeave}>
          {watching ? "Stop watching" : "Leave game"}
        </Button>
      </div>
    </>
  );
}

// The server's answers that mean "this room needs the right PIN" (or a pause after too many wrong ones).
function isPinError(error: string): boolean {
  return error === PIN_REQUIRED_ERROR || error === WRONG_PIN_ERROR || error.startsWith("Too many wrong PINs");
}

// An invite link to a private room: ask for the PIN right here.
function PinPrompt({ code, error, onSubmit }: { code: string; error: string; onSubmit: (pin: string) => void }) {
  const [pin, setPin] = useState("");
  const [shapeError, setShapeError] = useState<string | null>(null);
  const message = error === PIN_REQUIRED_ERROR ? null : error;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!isFourDigits(pin)) {
      setShapeError("The PIN is 4 digits");
      return;
    }
    setShapeError(null);
    onSubmit(pin);
  }

  return (
    <PageShell title="Private room" backTo={BD}>
      <form onSubmit={handleSubmit} className="grid max-w-md gap-4">
        <p className="text-mist">Room {code} has a PIN. Ask the host for it.</p>
        <PinField value={pin} onChange={setPin} autoFocus />
        {(shapeError ?? message) !== null && (
          <p role="alert">
            <UrgentNote>{shapeError ?? message}</UrgentNote>
          </p>
        )}
        <Button type="submit" className="py-4 text-lg">
          Join
        </Button>
      </form>
    </PageShell>
  );
}

function isSpectator(room: RoomSnapshot, playerId: string | null): boolean {
  return playerId !== null && room.spectators.some((spectator) => spectator.id === playerId);
}

function WatchingBanner() {
  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl bg-ink-raised px-4 py-3 ring-1 ring-mist/15" role="status">
      <Eye size={16} strokeWidth={ICON_STROKE} className="shrink-0 text-gold" aria-hidden />
      <p className="text-sm text-mist">
        <span className="text-ivory">You're watching.</span> You'll get a seat when the host starts a rematch.
      </p>
    </div>
  );
}
