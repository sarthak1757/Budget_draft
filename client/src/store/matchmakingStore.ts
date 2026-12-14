import { create } from "zustand";
import { MATCH_COUNTDOWN_MS, type GameType, type MatchFound, type MatchMode, type QueueModeName } from "@budget-draft/shared";
import { storeName, storePlayerId } from "../lib/playerStorage";
import { socket } from "../lib/socket";
import { useOnlineStore } from "./onlineStore";

// Quick Play: waiting in a public matchmaking queue.

interface MatchmakingStore {
  searching: { mode: MatchMode; inQueue: number } | null;
  matched: MatchFound | null; // a seat was found: the page opens the room
  error: string | null;
  joinQueue: (game: GameType, mode: QueueModeName, nickname: string) => Promise<void>;
  cancel: () => Promise<void>;
  clearError: () => void;
  clearMatch: () => void;
}

// How long the "starting in…" countdown runs, for the room page.
export const MATCH_COUNTDOWN_SECONDS = MATCH_COUNTDOWN_MS / 1000;

// Quick Play needs the socket before any room is open.
export async function ensureConnected(): Promise<void> {
  if (socket.connected) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const onConnect = () => {
      socket.off("connect_error", onError);
      resolve();
    };
    const onError = (error: Error) => {
      socket.off("connect", onConnect);
      reject(error);
    };
    socket.once("connect", onConnect);
    socket.once("connect_error", onError);
    socket.connect();
  });
}

export const useMatchmakingStore = create<MatchmakingStore>()((set, get) => {
  socket.on("queue:status", (status) => {
    if (get().searching?.mode === status.mode) {
      set({ searching: status });
    }
  });
  // A seat in a public room. Stored like a normal join, so opening the room
  // page sends room:join with this id and lands back in the same seat.
  socket.on("match:found", (match) => {
    storePlayerId(match.code, match.playerId);
    set({ searching: null, matched: match });
  });
  // The server forgets the queue when the connection drops.
  socket.on("disconnect", () => {
    if (get().searching !== null) {
      set({ searching: null, error: "Connection lost. Try Quick Play again." });
    }
  });

  return {
    searching: null,
    matched: null,
    error: null,

    joinQueue: async (game, mode, nickname) => {
      set({ error: null });
      try {
        // Still seated in an old room? Leave it first (that also closes the socket).
        if (useOnlineStore.getState().code !== null) {
          await useOnlineStore.getState().leaveRoom();
        }
        await ensureConnected();
        const response = await socket.emitWithAck("queue:join", { game, mode, nickname });
        if (response.ok) {
          storeName(nickname.trim());
          set({ searching: response.data });
        } else {
          set({ error: response.error });
        }
      } catch {
        set({ error: "Can't reach the game server. Check your connection and try again." });
      }
    },

    cancel: async () => {
      set({ searching: null });
      if (socket.connected) {
        await socket.emitWithAck("queue:leave").catch(() => undefined);
      }
    },

    clearError: () => set({ error: null }),
    clearMatch: () => set({ matched: null }),
  };
});
