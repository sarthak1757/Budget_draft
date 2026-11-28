import { Schema, model } from "mongoose";
import { LIVE_ROOM_TTL_MS } from "../rooms/roomPersistence";

// A snapshot of one live online room, so it survives a server restart.
// MongoDB deletes snapshots 30 minutes after their last update (TTL index).
export interface LiveRoomDoc {
  code: string;
  // NODE_ENV of the server that wrote it: a dev server pointed at the live
  // database must never pick up (or overwrite) the live site's rooms.
  env: string;
  data: string; // the room as JSON (see serializeRoom)
  updatedAt: Date;
}

const liveRoomSchema = new Schema<LiveRoomDoc>({
  code: { type: String, required: true },
  env: { type: String, required: true },
  data: { type: String, required: true },
  updatedAt: { type: Date, required: true },
});

liveRoomSchema.index({ env: 1, code: 1 }, { unique: true });
liveRoomSchema.index({ updatedAt: 1 }, { expireAfterSeconds: LIVE_ROOM_TTL_MS / 1000 });

export const LiveRoomModel = model<LiveRoomDoc>("LiveRoom", liveRoomSchema);
