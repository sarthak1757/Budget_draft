import { Router } from "express";
import { loadAllSpyWords } from "../services/spyWords";

// Every Spy word, for pass-and-play (the whole game runs on one phone, so the
// words are no secret there). Online games never use this: the server deals.
export function spyWordsRouter(): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json(await loadAllSpyWords());
  });

  return router;
}
