import { POOL_SIZE_OPTIONS } from "@budget-draft/shared";
import { describePool } from "../lib/poolSize";
import { Label } from "./brand/primitives";

interface PoolSizePickerProps {
  poolSize: number;
  playerCount: number;
  slotCount: number;
  categorySize: number | null; // null while loading
  canEdit: boolean; // false for guests in the online lobby: they see the summary only
  disabled?: boolean;
  onChange: (poolSize: number) => void;
}

// How many of the category's items a game draws: 10, 20 or 30.
export function PoolSizePicker({
  poolSize,
  playerCount,
  slotCount,
  categorySize,
  canEdit,
  disabled = false,
  onChange,
}: PoolSizePickerProps) {
  const { summary, note } = describePool(poolSize, playerCount, slotCount, categorySize);
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <Label>Pool size</Label>
        <span className="text-sm text-ivory" aria-live="polite">
          {summary}
        </span>
      </div>
      {canEdit && (
        <div role="group" aria-label="Pool size" className="grid grid-cols-3 gap-1 rounded-full p-1 ring-1 ring-mist/15">
          {POOL_SIZE_OPTIONS.map((size) => {
            const selected = size === poolSize;
            return (
              <button
                key={size}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => {
                  if (!selected) onChange(size);
                }}
                className={`min-h-11 rounded-full text-base transition disabled:opacity-60 ${selected ? "bg-gold text-ink" : "text-ivory hover:bg-ink-hover"}`}
              >
                {size} items
              </button>
            );
          })}
        </div>
      )}
      <p className="text-sm text-mist">
        Each game draws this many items at random from the category. Which ones stays secret until the results.
      </p>
      {note !== null && <p className="text-sm text-gold">{note}</p>}
    </div>
  );
}
