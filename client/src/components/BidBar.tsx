import { getBidBlockReason, minimumBid, type AuctionState, type PublicPlayerState } from "@budget-draft/shared";
import { useShortcuts } from "../lib/shortcuts";
import { Label, PillButton, UrgentNote } from "./brand/primitives";
import { KeyHint } from "./KeyHint";
import { RollingNumber } from "./MotionBits";

// Quick-bid steps: one tap raises the high bid by this much.
export const QUICK_BID_STEPS = [1, 2, 5];

interface BidBarProps {
  auction: AuctionState;
  highBidderName: string | null;
  bidder: PublicPlayerState | undefined; // whose budget the buttons are checked against
  canAct: boolean;
  busy?: boolean;
  // Phones: the three bids and PASS share one row, to keep the bottom bar short.
  compact?: boolean;
  onBid: (amount: number) => void;
  onPass: () => void;
}

// The auction version of the BUY/PASS bar. The turn label is drawn by the board.
export function BidBar({ auction, highBidderName, bidder, canAct, busy = false, compact = false, onBid, onPass }: BidBarProps) {
  const minimum = minimumBid(auction);

  // Why the smallest bid is blocked, shown under the buttons (e.g. the budget rule).
  let blockReason: string | null = null;
  if (bidder) {
    blockReason = getBidBlockReason(bidder, auction, minimum);
  }

  // A quick bid is allowed when it's your turn and the budget rule lets you pay it.
  function canBid(amount: number): boolean {
    return canAct && !busy && bidder !== undefined && getBidBlockReason(bidder, auction, amount) === null;
  }
  const canPass = canAct && !busy;

  // Desktop: 1, 2 and 5 raise the high bid by that much; P passes.
  const shortcuts: Record<string, () => void> = {
    p: () => {
      if (canPass) onPass();
    },
  };
  for (const step of QUICK_BID_STEPS) {
    shortcuts[String(step)] = () => {
      const amount = auction.highBid + step;
      if (canBid(amount)) onBid(amount);
    };
  }
  useShortcuts(shortcuts);

  const passButton = (
    <PillButton
      variant="secondary"
      className={compact ? "px-2 py-3 text-base tracking-[0.12em]" : "py-3 text-lg tracking-[0.15em]"}
      disabled={!canPass}
      onClick={onPass}
      aria-keyshortcuts="P"
    >
      PASS
      <KeyHint>P</KeyHint>
    </PillButton>
  );

  return (
    <div className="grid gap-3">
      <p className={`flex items-baseline justify-center gap-3 text-center ${compact ? "min-h-6" : "min-h-8"}`} aria-live="polite">
        {auction.highBidderId === null ? (
          <Label>No bids yet · opening bid ${minimum}</Label>
        ) : (
          <>
            <Label>High bid · {highBidderName}</Label>
            <span className={`display-serif inline-flex text-ivory ${compact ? "text-2xl" : "text-4xl"}`}>
              $<RollingNumber value={auction.highBid} />
            </span>
          </>
        )}
      </p>
      <div className={`grid gap-2 ${compact ? "grid-cols-4" : "grid-cols-3"}`}>
        {QUICK_BID_STEPS.map((step) => {
          // With no bids yet, "+$1" means "open at $1".
          const amount = auction.highBid + step;
          return (
            <PillButton
              key={step}
              className="relative grid gap-0 px-2 py-3 text-lg leading-tight"
              disabled={!canBid(amount)}
              onClick={() => onBid(amount)}
              aria-label={`Bid $${amount}`}
              aria-keyshortcuts={String(step)}
            >
              ${amount}
              <span className="label-caps opacity-80">+${step}</span>
              <KeyHint className="absolute top-1.5 right-2">{String(step)}</KeyHint>
            </PillButton>
          );
        })}
        {compact && passButton}
      </div>
      {!compact && passButton}
      {canAct && blockReason !== null && (
        <p className="text-center">
          <UrgentNote>{blockReason}</UrgentNote>
        </p>
      )}
    </div>
  );
}
