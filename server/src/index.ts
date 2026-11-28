import { loadEnv } from "./config/env";
import { connectToDatabase } from "./db/connect";
import { CLIENT_DIST_DIR } from "./paths";
import { PRODUCTION_LIMITS } from "./security";
import { logger } from "./logger";
import { createGameServer } from "./server";
import { MongoRoomSnapshotStore } from "./services/liveRooms";

async function main(): Promise<void> {
  const env = loadEnv();
  await connectToDatabase(env.MONGO_URI);

  const production = env.NODE_ENV === "production";
  const server = createGameServer({
    clientUrl: env.CLIENT_URL,
    adminPassword: env.ADMIN_PASSWORD,
    // In production the same server also serves the built React app.
    // In development Vite serves it on its own port instead.
    clientDistDir: production ? CLIENT_DIST_DIR : undefined,
    // Only on the live site: a dev machine runs many tabs and test scripts from one IP.
    limits: production ? PRODUCTION_LIMITS : undefined,
    // Render puts a proxy in front of the app.
    behindProxy: production,
    // Live rooms are saved to MongoDB so a deploy or restart doesn't end them.
    snapshots: new MongoRoomSnapshotStore(env.NODE_ENV),
  });
  const restored = await server.restoreRooms();
  if (restored > 0) {
    logger.info({ rooms: restored }, `Restored ${restored} live room${restored === 1 ? "" : "s"}`);
  }
  server.httpServer.listen(env.PORT, () => {
    if (production) {
      logger.info({ port: env.PORT }, "Budget Draft (production) listening");
    } else {
      logger.info({ port: env.PORT }, `Budget Draft server on http://localhost:${env.PORT}`);
    }
  });

  // Ctrl+C / container stop: close sockets cleanly.
  const shutdown = () => {
    logger.info("Shutting down…");
    void server.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, "The server could not start");
  process.exit(1);
});
