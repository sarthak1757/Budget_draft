import { useEffect } from "react";
import { useNavigate } from "react-router";
import type { GameType, QueueModeName, RoomSnapshot } from "@budget-draft/shared";
import { HUB_GAMES } from "../lib/hubGames";
import { roomPath } from "../lib/routes";
import { MATCH_COUNTDOWN_SECONDS, useMatchmakingStore } from "../store/matchmakingStore";
import { Label, PillButton, UrgentNote } from "./brand/primitives";
import { Countdown } from "./Countdown";
import { NameField } from "./NameField";
import { MODE_LABELS } from "./PublicRoomsList";
import { Sheet } from "./Sheet";
import { Button, Card, CardTitle } from "./ui";

const MODES: Record<GameType, { mode: QueueModeName; label: string }[]> = {
  "budget-draft": [
    { mode: "classic", label: "Classic" },
    { mode: "auction", label: "Auction" },
  ],
  spy: [
    { mode: "classic", label: "Classic" },
    { mode: "speed", label: "Speed" },
  ],
};

// Play online with strangers, no room code: a nickname, then one row of modes per game.
export function QuickPlayPanel({ nickname, onNickname }: { nickname: string; onNickname: (nickname: string) => void }) {
  const joinQueue = useMatchmakingStore((state) => state.joinQueue);
  const searching = useMatchmakingStore((state) => state.searching);
  const presence = useMatchmakingStore((state) => state.presence);
  return (
    <section aria-label="Quick Play" className="mt-10">
      <Card className="grid gap-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="display-serif text-4xl text-ivory sm:text-5xl">Quick Play</h2>
          {presence !== null && <Label>{presence.online} online</Label>}
        </div>
        <div className="sm:max-w-sm">
          <NameField value={nickname} onChange={onNickname} label="Your nickname" />
        </div>
        <QuickPlayError />
        <div className="grid gap-6 sm:grid-cols-2">
          {HUB_GAMES.map(({ gameType, title }) => (
            <div key={gameType} role="group" aria-label={`Quick Play ${title}`} className="grid content-start gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="display-serif text-2xl text-ivory">{title}</span>
                {presence !== null && (
                  <span className="text-sm text-mist">
                    {presence.games[gameType].online} online · {presence.games[gameType].inQueue} waiting
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {MODES[gameType].map(({ mode, label }) => (
                  <PillButton
                    key={mode}
                    className="px-3"
                    disabled={searching !== null}
                    onClick={() => void joinQueue(gameType, mode, nickname)}
                  >
                    {label}
                  </PillButton>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </section>
  );
}

function QuickPlayError() {
  const error = useMatchmakingStore((state) => state.error);
  if (error === null) {
    return null;
  }
  return (
    <p role="alert">
      <UrgentNote>{error}</UrgentNote>
    </p>
  );
}

// "Searching… (N in queue)" with Cancel, while waiting.
export function SearchingSheet() {
  const searching = useMatchmakingStore((state) => state.searching);
  const cancel = useMatchmakingStore((state) => state.cancel);
  const botOffer = useMatchmakingStore((state) => state.botOffer);
  const acceptBots = useMatchmakingStore((state) => state.acceptBots);
  // Leaving the page (the Back button) stops the search too, or they'd be matched into a game they never see.
  useEffect(
    () => () => {
      if (useMatchmakingStore.getState().searching !== null) {
        void cancel();
      }
    },
    [cancel],
  );
  return (
    <Sheet open={searching !== null} onClose={() => void cancel()} title="Quick Play">
      {searching !== null && (
        <div className="grid gap-4">
          <div className="flex items-center gap-4">
            <span aria-hidden className="size-8 shrink-0 animate-spin rounded-full border-2 border-mist/15 border-t-gold" />
            <div>
              <p className="display-serif text-3xl text-ivory">Finding players…</p>
              <p className="text-sm text-mist" aria-live="polite">
                {MODE_LABELS[searching.mode]} · {searching.inQueue} waiting
              </p>
            </div>
          </div>
          <QuickPlayError />
          {botOffer && (
            <>
              <p>Nobody else yet. Start now with bots in the empty seats?</p>
              <Button onClick={() => void acceptBots()}>Play with bots</Button>
            </>
          )}
          <Button variant="secondary" onClick={() => void cancel()}>
            Cancel
          </Button>
        </div>
      )}
    </Sheet>
  );
}

// Opens the room as soon as a match is found.
export function useOpenMatchedRoom(): void {
  const matched = useMatchmakingStore((state) => state.matched);
  const clearMatch = useMatchmakingStore((state) => state.clearMatch);
  const navigate = useNavigate();
  useEffect(() => {
    if (matched !== null) {
      clearMatch();
      void navigate(roomPath(matched.gameType, matched.code));
    }
  }, [matched, clearMatch, navigate]);
}

// In a Quick Play room's lobby: the deal is coming.
export function PublicRoomCountdown({ room }: { room: RoomSnapshot }) {
  if (room.publicRoom === null || room.publicRoom.startsAt === null) {
    return null;
  }
  // The compact timer: the full one says "Hurry" in its last 5 seconds, which is all of this one.
  return (
    <Card className="mb-6 flex items-baseline justify-between gap-4">
      <span className="display-serif text-2xl text-ivory">Match found! Starting in</span>
      <Countdown deadline={room.publicRoom.startsAt} totalSeconds={MATCH_COUNTDOWN_SECONDS} label="Starting in" variant="compact" />
    </Card>
  );
}

// Quick Play rooms: vote to remove someone. A majority of the others removes them.
export function VoteKickPanel({
  room,
  playerId,
  onVote,
}: {
  room: RoomSnapshot;
  playerId: string | null;
  onVote: (targetId: string) => void;
}) {
  const me = room.players.find((player) => player.id === playerId);
  if (room.publicRoom === null || !me) {
    return null;
  }
  const others = room.players.filter((player) => player.id !== playerId && player.isBot !== true);
  // A kick takes two votes, so with one other person the server always refuses it.
  if (others.length < 2) {
    return null;
  }
  return (
    <section aria-label="Vote to kick" className="mt-6">
      <Card className="grid gap-4">
        <CardTitle>Vote to kick</CardTitle>
        <ul className="grid grid-cols-1 gap-2">
          {others.map((player) => {
            const vote = room.publicRoom?.kickVotes.find((open) => open.targetId === player.id);
            const voted = vote?.voterIds.includes(me.id) ?? false;
            return (
              <li key={player.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-ivory">{player.name}</span>
                {vote !== undefined && (
                  <span className="shrink-0 text-sm text-mist">
                    {vote.voterIds.length}/{vote.needed} votes
                  </span>
                )}
                <Button variant="secondary" className="shrink-0" disabled={voted} onClick={() => onVote(player.id)}>
                  {voted ? "Voted" : "Vote kick"}
                </Button>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
