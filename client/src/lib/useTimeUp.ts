import { useEffect, useRef } from "react";

// Calls onTimeUp once when endsAt (epoch ms) passes. null: no timer.
export function useTimeUp(endsAt: number | null | undefined, onTimeUp: () => void): void {
  const callback = useRef(onTimeUp);
  useEffect(() => {
    callback.current = onTimeUp;
  });
  useEffect(() => {
    if (endsAt === null || endsAt === undefined) {
      return;
    }
    const timer = setTimeout(() => callback.current(), Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(timer);
  }, [endsAt]);
}
