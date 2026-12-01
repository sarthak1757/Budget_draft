import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { playerNameSchema, roomCodeSchema, type RoomInfo } from "@budget-draft/shared";
import { INPUT_CLASS, Label, UrgentNote } from "../components/brand/primitives";
import { NameField } from "../components/NameField";
import { isFourDigits, PinField } from "../components/PinField";
import { Button, Card, PageShell } from "../components/ui";
import { apiRequest } from "../lib/api";
import { getStoredName, getStoredPlayerId, storeName } from "../lib/playerStorage";
import { useOnlineStore } from "../store/onlineStore";
import { roomPath } from "../lib/routes";

// Reached from the home page (/join) or an invite link (/join/ABC123).
export function JoinPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState(useParams().code ?? "");
  const [name, setName] = useState(getStoredName);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // Shown once the room turns out to be private.
  const [needsPin, setNeedsPin] = useState(false);
  const [pin, setPin] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsedCode = roomCodeSchema.safeParse(code);
    if (!parsedCode.success) {
      setError("Room codes are 6 letters or digits");
      return;
    }
    const parsedName = playerNameSchema.safeParse(name);
    if (!parsedName.success) {
      setError("Enter a name (1–20 characters)");
      return;
    }

    setChecking(true);
    setError(null);
    try {
      // Check before connecting so we can give a clear message.
      const info = await apiRequest<RoomInfo>(`/api/rooms/${parsedCode.data}`);
      const isReturning = getStoredPlayerId(parsedCode.data) !== undefined;
      // A game in progress can still be watched (and joined on Rematch).
      if (!info.joinable && !info.watchable && !isReturning) {
        setError("That room is full");
        setChecking(false);
        return;
      }
      // A private room: newcomers need the host's PIN (checked by the server).
      const pinNeeded = info.requiresPin && !isReturning;
      if (pinNeeded && !needsPin) {
        setNeedsPin(true);
        setError(null);
        setChecking(false);
        return;
      }
      if (pinNeeded && !isFourDigits(pin)) {
        setError("Enter the room's 4-digit PIN");
        setChecking(false);
        return;
      }
      useOnlineStore.getState().prepareJoinPin(pinNeeded ? pin : null);
      storeName(parsedName.data);
      void navigate(roomPath(info.gameType, parsedCode.data));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Couldn't find that room");
      setChecking(false);
    }
  }

  return (
    <PageShell title="Join a room" backTo="/">
      <form onSubmit={handleSubmit} className="grid max-w-md gap-4">
        <Card className="grid gap-4">
          <label className="grid gap-2">
            <Label>Room code</Label>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              maxLength={6}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="ABC123"
              className={`${INPUT_CLASS} display-serif text-5xl tracking-[0.2em] uppercase`}
            />
          </label>
          <NameField value={name} onChange={setName} />
          {needsPin && (
            <>
              <p className="text-sm text-mist">This room is private. Ask the host for its PIN.</p>
              <PinField value={pin} onChange={setPin} autoFocus />
            </>
          )}
        </Card>
        {error && (
          <p role="alert">
            <UrgentNote>{error}</UrgentNote>
          </p>
        )}
        <Button type="submit" disabled={checking} className="py-4 text-lg">
          {checking ? "Checking…" : "Join"}
        </Button>
      </form>
    </PageShell>
  );
}
