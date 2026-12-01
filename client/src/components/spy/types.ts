import type { AvatarId, SpyRole } from "@budget-draft/shared";

// What the Spy screens need to draw a player, from either the full game
// (pass-and-play) or the public state (online).
export interface SpyPlayerLook {
  id: string;
  name: string;
  avatar: AvatarId;
  alive: boolean;
  revealedRole: SpyRole | null;
}
