import { LiveRoomModel } from "../models/LiveRoom";
import type { RoomSnapshotStore } from "../rooms/roomPersistence";

// Room snapshots in MongoDB, kept apart per NODE_ENV.
export class MongoRoomSnapshotStore implements RoomSnapshotStore {
  constructor(private readonly env: string) {}

  async save(code: string, data: string, updatedAt: Date): Promise<void> {
    await LiveRoomModel.updateOne({ env: this.env, code }, { $set: { data, updatedAt } }, { upsert: true });
  }

  async remove(code: string): Promise<void> {
    await LiveRoomModel.deleteOne({ env: this.env, code });
  }

  async loadSince(since: Date): Promise<{ code: string; data: string }[]> {
    return LiveRoomModel.find({ env: this.env, updatedAt: { $gte: since } }, { _id: 0, code: 1, data: 1 }).lean();
  }
}
