import { useShortcuts } from "../lib/shortcuts";
import { PillButton, UrgentNote } from "./brand/primitives";
import { KeyHint } from "./KeyHint";

interface ActionBarProps {
  canAct: boolean; // false while it's someone else's turn (online) or a bot is thinking
  buyBlockReason: string | null; // why BUY is disabled, if it is
  busy?: boolean; // waiting for the server to answer
  onBuy: () => void;
  onPass: () => void;
}

// BUY and PASS. The turn label above them is drawn by the board.
export function ActionBar({ canAct, buyBlockReason, busy = false, onBuy, onPass }: ActionBarProps) {
  const canBuy = canAct && !busy && buyBlockReason === null;
  const canPass = canAct && !busy;
  // Desktop: B buys, P passes (only when the button itself would work).
  useShortcuts({
    b: () => {
      if (canBuy) onBuy();
    },
    p: () => {
      if (canPass) onPass();
    },
  });

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <PillButton
          className="py-3.5 text-lg tracking-[0.15em] md:py-4"
          disabled={!canBuy}
          onClick={onBuy}
          aria-keyshortcuts="B"
        >
          BUY
          <KeyHint>B</KeyHint>
        </PillButton>
        <PillButton
          variant="secondary"
          className="py-3.5 text-lg tracking-[0.15em] md:py-4"
          disabled={!canPass}
          onClick={onPass}
          aria-keyshortcuts="P"
        >
          PASS
          <KeyHint>P</KeyHint>
        </PillButton>
      </div>
      {canAct && buyBlockReason !== null && (
        <p className="text-center">
          <UrgentNote>{buyBlockReason}</UrgentNote>
        </p>
      )}
    </div>
  );
}
