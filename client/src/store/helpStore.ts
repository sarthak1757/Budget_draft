import { create } from "zustand";
import type { GameType } from "@budget-draft/shared";
import { hasSeenHowToPlay, markHowToPlaySeen } from "../lib/howToPlaySeen";

interface HelpStore {
  open: boolean;
  game: GameType; // whose cards are showing
  show: (game: GameType) => void;
  // Opens a game's cards the first time that game's pages are visited.
  showFirstTime: (game: GameType) => void;
  hide: () => void;
}

// Whether the how-to-play cards are open. Each game's cards open by themselves
// on the first visit to that game; the "?" button in the header opens them again.
export const useHelpStore = create<HelpStore>()((set, get) => ({
  open: false,
  game: "budget-draft",
  show: (game) => set({ open: true, game }),
  showFirstTime: (game) => {
    if (!get().open && !hasSeenHowToPlay(localStorage, game)) {
      set({ open: true, game });
    }
  },
  hide: () => {
    markHowToPlaySeen(localStorage, get().game);
    set({ open: false });
  },
}));
