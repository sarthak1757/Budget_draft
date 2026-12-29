import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

// Starts a throwaway MongoDB for a test file and connects mongoose to it.
// Call in beforeAll; call the returned function in afterAll.
export async function startMemoryMongo(): Promise<() => Promise<void>> {
  const server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  // Mongoose builds indexes in the background: wait, or a test can save a duplicate before the unique index exists.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return async () => {
    await mongoose.disconnect();
    await server.stop();
  };
}
