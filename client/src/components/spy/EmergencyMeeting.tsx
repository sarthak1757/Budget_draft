import { Siren } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import type { SpyEmergency } from "@budget-draft/shared";
import { playSound } from "../../store/soundStore";
import { Avatar } from "../Avatar";
import { ICON_STROKE, Label } from "../brand/primitives";
import { Button } from "../ui";
import type { SpyPlayerLook } from "./types";

// The button: two taps, so nobody calls the once-per-game meeting by accident.
// With callers, it first asks who's calling it (pass-and-play).
export function EmergencyButton({
  onCall,
  callers,
  disabled = false,
}: {
  onCall: (playerId: string | null) => void;
  callers?: SpyPlayerLook[];
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  if (armed && callers) {
    return (
      <div className="grid gap-3 rounded-2xl p-4 ring-1 ring-gold" role="group" aria-label="Who's calling the emergency meeting?">
        <Label className="text-gold">Who's calling it?</Label>
        <ul className="flex flex-wrap gap-2">
          {callers.map((player) => (
            <li key={player.id}>
              <button
                type="button"
                onClick={() => onCall(player.id)}
                className="flex items-center gap-2 rounded-full bg-ink-raised py-1 pr-3 pl-1 text-ivory ring-1 ring-mist/30 hover:ring-gold"
              >
                <Avatar name={player.name} avatar={player.avatar} size="xs" />
                {player.name}
              </button>
            </li>
          ))}
        </ul>
        <Button variant="ghost" onClick={() => setArmed(false)}>
          Cancel
        </Button>
      </div>
    );
  }
  return (
    <Button
      variant="secondary"
      disabled={disabled}
      onClick={() => (armed ? onCall(null) : setArmed(true))}
      className={armed ? "ring-2 ring-gold" : ""}
    >
      <Siren size={16} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
      {armed ? "Tap again to call it now" : "Emergency meeting"}
    </Button>
  );
}

// Shown in the discussion and the vote after a meeting was called.
export function EmergencyBanner({ emergency, players }: { emergency: SpyEmergency; players: SpyPlayerLook[] }) {
  const reduce = useReducedMotion() === true;
  const caller = players.find((player) => player.id === emergency.playerId);
  useEffect(() => {
    playSound("alarm");
  }, []);
  return (
    <m.div
      role="status"
      className="flex items-center gap-3 rounded-2xl bg-gold px-4 py-3 text-ink"
      initial={reduce ? false : { scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 18 }}
    >
      <Siren size={22} strokeWidth={ICON_STROKE} aria-hidden />
      <span className="flex-1">
        <span className="display-serif text-xl">Emergency meeting</span>
        <span className="block text-sm">Called by {caller?.name ?? "someone"}. The clues stop here.</span>
      </span>
    </m.div>
  );
}

// Can this player call the meeting right now?
export function canCallEmergency(game: {
  phase: string;
  emergencyMeeting: boolean;
  emergency: SpyEmergency | null;
  round: number;
  clues: { round: number }[];
}): boolean {
  return game.phase === "clues" && game.emergencyMeeting && game.emergency === null && game.clues.some((clue) => clue.round === game.round);
}
