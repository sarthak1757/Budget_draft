import { create } from "zustand";
import {
  MATCH_COUNTDOWN_MS,
  type GameType,
  type MatchFound,
  type MatchMode,
  type Presence,
  type QueueModeName,
} from "@budget-draft/shared";
import { storeName, storePlayerId } from "../lib/playerStorage";
import { socket } from "../lib/socket";
import { useOnlineStore } from "./onlineStore";

// Quick Play: waiting in a public matchmaking queue.

interface MatchmakingStore {
  joining: boolean; // asked for a seat in the queue, no answer yet
  searching: { mode: MatchMode; inQueue: number } | null;
  matched: MatchFound | null; // a seat was found: the page opens the room
  botOffer: boolean; // waited a while: the server offers to fill the game with bots
  presence: Presence | null; // "N online" and "N in queue", from the server every 5 seconds
  error: string | null;
  joinQueue: (game: GameType, mode: QueueModeName, nickname: string) => Promise<void>;
  cancel: () => Promise<void>;
  acceptBots: () => Promise<void>;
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
    set({ joining: false, searching: null, matched: match, botOffer: false });
  });
  socket.on("presence", (presence) => set({ presence }));
  socket.on("queue:botOffer", (offer) => {
    if (get().searching?.mode === offer.mode) {
      set({ botOffer: true });
    }
  });
  // The server forgets the queue when the connection drops.
  socket.on("disconnect", () => {
    if (get().searching !== null) {
      set({ searching: null, botOffer: false, error: "Connection lost. Try Quick Play again." });
    }
  });

  return {
    joining: false,
    searching: null,
    matched: null,
    botOffer: false,
    presence: null,
    error: null,

    joinQueue: async (game, mode, nickname) => {
      // A second tap would reach the server as a new search, and pull them out of the match the first one found.
      if (get().joining) {
        return;
      }
      set({ joining: true, error: null, botOffer: false });
      try {
        // Still seated in an old room? Leave it first (that also closes the socket).
        if (useOnlineStore.getState().code !== null) {
          await useOnlineStore.getState().leaveRoom();
        }
        await ensureConnected();
        if (!get().joining) {
          return; // cancelled while connecting
        }
        const response = await socket.emitWithAck("queue:join", { game, mode, nickname });
        if (!get().joining) {
          return; // cancelled, or already matched
        }
        if (response.ok) {
          storeName(nickname.trim());
          set({ searching: response.data });
        } else {
          set({ error: response.error });
        }
      } catch {
        set({ error: "Can't reach the game server. Check your connection and try again." });
      } finally {
        set({ joining: false });
      }
    },

    cancel: async () => {
      set({ joining: false, searching: null, botOffer: false });
      if (socket.connected) {
        await socket.emitWithAck("queue:leave").catch(() => undefined);
      }
    },

    acceptBots: async () => {
      try {
        const response = await socket.emitWithAck("queue:acceptBots");
        if (!response.ok) {
          set({ error: response.error, botOffer: false });
        }
      } catch {
        set({ error: "The server didn't answer. Check your connection." });
      }
    },

    clearMatch: () => set({ matched: null }),
  };
});
