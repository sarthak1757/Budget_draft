import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { playerNameSchema, type CreateRoomResponse } from "@budget-draft/shared";
import { UrgentNote } from "../../components/brand/primitives";
import { NameField } from "../../components/NameField";
import { Button, Card, PageShell } from "../../components/ui";
import { apiRequest } from "../../lib/api";
import { getStoredName, storeName } from "../../lib/playerStorage";
import { roomPath, SPY } from "../../lib/routes";

// Online Spy: a name, then the lobby (category and rules are picked there).
export function SpyCreateRoomPage() {
  const navigate = useNavigate();
  const [name, setName] = useState(getStoredName);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsedName = playerNameSchema.safeParse(name);
    if (!parsedName.success) {
      setError("Enter a name (1–20 characters)");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const room = await apiRequest<CreateRoomResponse>("/api/rooms", { method: "POST", body: { gameType: "spy" } });
      storeName(parsedName.data);
      void navigate(roomPath("spy", room.code));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Couldn't create the room");
      setCreating(false);
    }
  }

  return (
    <PageShell title="Create a Spy room" backTo={SPY}>
      <form onSubmit={(event) => void handleSubmit(event)} className="grid max-w-md gap-4">
        <Card className="grid gap-4">
          <NameField value={name} onChange={setName} />
          <p className="text-sm text-mist">You'll get a 6-letter code to share. 3–10 players. Pick the category and rules in the lobby.</p>
        </Card>
        {error && (
          <p role="alert">
            <UrgentNote>{error}</UrgentNote>
          </p>
        )}
        <Button type="submit" disabled={creating} className="py-4 text-lg">
          {creating ? "Creating…" : "Create room"}
        </Button>
      </form>
    </PageShell>
  );
}
