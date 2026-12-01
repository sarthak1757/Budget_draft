// Usage: npm run e2e:server -w server (Playwright starts it; see e2e/playwright.config.ts)
// The built app on a throwaway in-memory MongoDB, seeded from server/seed.
// It never reads .env, so the end-to-end tests can't touch a real database.
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectToDatabase, disconnectFromDatabase } from "../db/connect";
import { CLIENT_DIST_DIR } from "../paths";
import { loadAllSeedFiles } from "../seed/loadSeedFiles";
import { seedDatabase } from "../seed/seedDatabase";
import { loadAllSpySeedFiles, seedSpyWords } from "../seed/spyWords";
import { createGameServer } from "../server";
import { MongoRoomSnapshotStore } from "../services/liveRooms";

const PORT = Number(process.env.E2E_PORT ?? 4100);

async function main(): Promise<void> {
  const mongo = await MongoMemoryServer.create();
  await connectToDatabase(mongo.getUri("budget-draft-e2e"));
  await seedDatabase(loadAllSeedFiles());
  await seedSpyWords(loadAllSpySeedFiles());

  const server = createGameServer({
    clientUrl: `http://localhost:${PORT}`,
    adminPassword: "e2e-admin-password",
    clientDistDir: CLIENT_DIST_DIR,
    snapshots: new MongoRoomSnapshotStore("e2e"),
  });
  server.httpServer.listen(PORT, () => {
    console.log(`e2e server on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    void server
      .close()
      .then(disconnectFromDatabase)
      .then(() => mongo.stop())
      .finally(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  console.error("The e2e server could not start:", error);
  process.exit(1);
});
