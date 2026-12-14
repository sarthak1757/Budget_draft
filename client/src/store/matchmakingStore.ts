import { create } from "zustand";
import type { GameType, MatchMode, QueueModeName } from "@budget-draft/shared";
import { storeName } from "../lib/playerStorage";
import { socket } from "../lib/socket";
import { useOnlineStore } from "./onlineStore";

// Quick Play: waiting in a public matchmaking queue.

interface MatchmakingStore {
  searching: { mode: MatchMode; inQueue: number } | null;
  error: string | null;
  joinQueue: (game: GameType, mode: QueueModeName, nickname: string) => Promise<void>;
  cancel: () => Promise<void>;
  clearError: () => void;
}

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
  // The server forgets the queue when the connection drops.
  socket.on("disconnect", () => {
    if (get().searching !== null) {
      set({ searching: null, error: "Connection lost. Try Quick Play again." });
    }
  });

  return {
    searching: null,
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
  };
});
