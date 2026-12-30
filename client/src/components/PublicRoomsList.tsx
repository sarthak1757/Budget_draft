import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { MatchMode, PublicRoomInfo } from "@budget-draft/shared";
import { storeName } from "../lib/playerStorage";
import { roomPath } from "../lib/routes";
import { socket } from "../lib/socket";
import { ensureConnected } from "../store/matchmakingStore";
import { UrgentNote } from "./brand/primitives";
import { Button, Card, CardTitle } from "./ui";

export const MODE_LABELS: Record<MatchMode, string> = {
  "budget:classic": "Budget Draft · Classic",
  "budget:auction": "Budget Draft · Auction",
  "spy:classic": "Spy · Classic",
  "spy:speed": "Spy · Speed Round",
};

// The public Quick Play rooms, kept up to date while this is on screen.
export function PublicRoomsList({ nickname }: { nickname: string }) {
  const [rooms, setRooms] = useState<PublicRoomInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const onRooms = (next: PublicRoomInfo[]) => setRooms(next);
    socket.on("rooms:public", onRooms);
    // A reconnect starts a fresh socket on the server: watch again.
    const watch = () => {
      void socket.emitWithAck("rooms:watch").then((response) => {
        if (active && response.ok) {
          setRooms(response.data);
          setError(null); // back in touch: "can't reach the server" is no longer true
        }
      });
    };
    socket.on("connect", watch);
    ensureConnected().then(watch, () => {
      if (active) setError("Can't reach the game server right now.");
    });
    return () => {
      active = false;
      socket.off("rooms:public", onRooms);
      socket.off("connect", watch);
      if (socket.connected) {
        socket.emit("rooms:unwatch", () => undefined);
      }
    };
  }, []);

  function open(room: PublicRoomInfo) {
    const name = nickname.trim();
    if (name === "") {
      setError("Type a nickname first.");
      return;
    }
    storeName(name);
    void navigate(roomPath(room.game, room.id));
  }

  return (
    <section aria-label="Public rooms" className="mt-4">
      <Card className="grid gap-4">
        <CardTitle>Public rooms</CardTitle>
        {error !== null && (
          <p role="alert">
            <UrgentNote>{error}</UrgentNote>
          </p>
        )}
        {rooms !== null && rooms.length === 0 && <p className="text-mist">No public games right now. Try Quick Play.</p>}
        {rooms !== null && rooms.length > 0 && (
          <ul className="grid gap-4">
            {rooms.map((room) => (
              <li key={room.id} className="flex min-h-11 items-center justify-between gap-4">
                <span className="min-w-0">
                  <span className="block text-ivory">{MODE_LABELS[room.mode]}</span>
                  <span className="text-sm text-mist">
                    {room.players}/{room.maxPlayers} players · {room.status}
                  </span>
                </span>
                {room.status === "starting" && room.players < room.maxPlayers && (
                  <Button variant="secondary" onClick={() => open(room)}>
                    Join
                  </Button>
                )}
                {room.status === "playing" && (
                  <Button variant="ghost" onClick={() => open(room)}>
                    Watch
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
