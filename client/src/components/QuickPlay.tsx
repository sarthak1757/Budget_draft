import type { GameType, QueueModeName } from "@budget-draft/shared";
import { useMatchmakingStore } from "../store/matchmakingStore";
import { UrgentNote } from "./brand/primitives";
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
  return (
    <Sheet open={searching !== null} onClose={() => void cancel()} title="Quick Play">
      {searching !== null && (
        <div className="grid gap-4">
          <p className="text-ivory" aria-live="polite">
            Searching… ({searching.inQueue} in queue)
          </p>
          <Button variant="secondary" onClick={() => void cancel()}>
            Cancel
          </Button>
        </div>
      )}
    </Sheet>
  );
}
