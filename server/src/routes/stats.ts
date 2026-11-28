import { Router } from "express";
import { getGameStats } from "../services/gameStats";

export function statsRouter(): Router {
  const router = Router();
  // GET /api/stats
  router.get("/", async (_req, res) => {
    res.json(await getGameStats());
  });
  return router;
}
