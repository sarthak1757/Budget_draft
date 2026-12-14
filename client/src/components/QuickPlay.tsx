import { useEffect } from "react";
import { useNavigate } from "react-router";
import type { GameType, QueueModeName, RoomSnapshot } from "@budget-draft/shared";
import { roomPath } from "../lib/routes";
import { MATCH_COUNTDOWN_SECONDS, useMatchmakingStore } from "../store/matchmakingStore";
import { Label, UrgentNote } from "./brand/primitives";
import { Countdown } from "./Countdown";
import { Sheet } from "./Sheet";
import { Button } from "./ui";

// Quick Play: minimal controls (a full UI pass comes later).

const MODES: Record<GameType, { mode: QueueModeName; label: string }[]> = {
  "budget-draft": [
    { mode: "classic", label: "Quick Play: Classic" },
    { mode: "auction", label: "Quick Play: Auction" },
  ],
  spy: [
    { mode: "classic", label: "Quick Play: Classic" },
    { mode: "speed", label: "Quick Play: Speed Round" },
  ],
};

// The Quick Play buttons under one game's card.
export function QuickPlayButtons({ game, nickname }: { game: GameType; nickname: string }) {
  const joinQueue = useMatchmakingStore((state) => state.joinQueue);
  const searching = useMatchmakingStore((state) => state.searching);
  return (
    <div className="flex flex-wrap gap-2">
      {MODES[game].map(({ mode, label }) => (
        <Button key={mode} variant="secondary" disabled={searching !== null} onClick={() => void joinQueue(game, mode, nickname)}>
          {label}
        </Button>
      ))}
    </div>
  );
}

export function QuickPlayError() {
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
  return (
    <Sheet open={searching !== null} onClose={() => void cancel()} title="Quick Play">
      {searching !== null && (
        <div className="grid gap-4">
          <p className="text-ivory" aria-live="polite">
            Searching… ({searching.inQueue} in queue)
          </p>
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
    <div className="mb-6 flex items-baseline justify-between gap-4 text-ivory">
      <span>Match found! Starting in</span>
      <Countdown deadline={room.publicRoom.startsAt} totalSeconds={MATCH_COUNTDOWN_SECONDS} label="Starting in" variant="compact" />
    </div>
  );
}

// "N online", and per game how many are around and waiting.
export function OnlineCounter() {
  const presence = useMatchmakingStore((state) => state.presence);
  if (presence === null) {
    return null;
  }
  const { "budget-draft": budget, spy } = presence.games;
  return (
    <p className="text-mist" aria-live="polite">
      {presence.online} online · Budget Draft: {budget.online} online, {budget.inQueue} in queue · Spy: {spy.online} online, {spy.inQueue}{" "}
      in queue
    </p>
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
  if (others.length === 0) {
    return null;
  }
  return (
    <section aria-label="Vote to kick" className="mt-6 grid gap-2">
      <Label>Vote to kick</Label>
      <ul className="grid gap-2">
        {others.map((player) => {
          const vote = room.publicRoom?.kickVotes.find((open) => open.targetId === player.id);
          const voted = vote?.voterIds.includes(me.id) ?? false;
          return (
            <li key={player.id} className="flex flex-wrap items-center gap-3">
              <span className="text-ivory">{player.name}</span>
              {vote !== undefined && (
                <span className="text-mist">
                  {vote.voterIds.length}/{vote.needed} votes
                </span>
              )}
              <Button variant="ghost" disabled={voted} onClick={() => onVote(player.id)}>
                {voted ? "Voted" : "Vote kick"}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
