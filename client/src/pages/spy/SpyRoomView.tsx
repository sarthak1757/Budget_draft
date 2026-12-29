import { RotateCcw } from "lucide-react";
import { spyTimers, type RoomSnapshot } from "@budget-draft/shared";
import { ICON_STROKE, Label } from "../../components/brand/primitives";
import { LobbyChat } from "../../components/LobbyChat";
import { LobbyView } from "../../components/LobbyView";
import { CustomWordsField } from "../../components/spy/CustomWordsField";
import { SpyScoreboard } from "../../components/spy/SpyScoreboard";
import { SpySettingsForm } from "../../components/spy/SpySettingsForm";
import { SpyTable } from "../../components/spy/SpyTable";
import { Button } from "../../components/ui";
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
  // A Quick Play room's settings are fixed: the server refuses changes, even the host's.
  const canEdit = isHost && room.publicRoom === null;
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
              disabled={!canEdit || busy}
              customWordCount={spy.customWordCount}
            />
            {canEdit && <CustomWordsField activeCount={spy.customWordCount} onApply={store.spyCustomWords} disabled={busy} />}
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
  return (
    <SpyTable
      game={spy.game}
      view={store.spyView}
      playerId={playerId}
      busy={busy}
      actions={{
        clue: store.spyClue,
        vote: (id) => void store.spyVote(id),
        guess: (word) => void store.spyGuess(word),
        emergency: () => void store.spyEmergency(),
      }}
      scoreboard={spy.scoreboard}
      timers={spyTimers(spy.settings)}
      discussionChat={
        <LobbyChat
          title="Discussion"
          messages={room.chat}
          playerId={playerId}
          onSend={store.sendChat}
          readOnly={!spy.game.players.some((player) => player.id === playerId && player.alive)}
        />
      }
      onEndDiscussion={isHost ? () => void store.spyEndDiscussion() : undefined}
      finishedActions={
        <>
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
        </>
      }
    />
  );
}
