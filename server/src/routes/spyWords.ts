import { Router } from "express";
import { findSpyCategory } from "@budget-draft/shared";
import { HttpError } from "../middleware/errorHandler";
import { listSpyWords } from "../services/spyWords";

// A category's words, for pass-and-play (the whole game runs on one phone, so
// the words are no secret there). Online games never use this: the server deals.
export function spyWordsRouter(): Router {
  const router = Router();

  router.get("/:slug", async (req, res) => {
    const slug = req.params.slug;
    if (!findSpyCategory(slug)) {
      throw new HttpError(404, `Category "${slug}" not found`);
    }
    res.json(await listSpyWords(slug));
  });

  return router;
}
