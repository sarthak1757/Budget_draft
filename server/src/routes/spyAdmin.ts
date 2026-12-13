import { Router } from "express";
import { isValidObjectId } from "mongoose";
import {
  findSpyCategory,
  parseSpyWordsCsv,
  SPY_CATEGORIES,
  spyWordSchema,
  spyWordsToCsv,
  type ApiError,
  type ImportItemsResponse,
  type SpyAdminCategory,
  type SpyAdminWord,
} from "@budget-draft/shared";
import { HttpError } from "../middleware/errorHandler";
import { parseOrThrow } from "../middleware/validate";
import { SpyWordModel } from "../models/SpyWord";

// Spy words for the admin page, under /api/admin/spy (requireAdmin runs first).
// Categories are fixed (SPY_CATEGORIES); words are added, edited, deleted and
// imported per category.

const CASE_INSENSITIVE = { locale: "en", strength: 2 } as const;

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

function parseSlug(value: unknown): string {
  if (typeof value !== "string" || !findSpyCategory(value)) {
    throw new HttpError(404, "Category not found");
  }
  return value;
}

function parseWordId(value: unknown): string {
  if (typeof value !== "string" || !isValidObjectId(value)) {
    throw new HttpError(400, "Invalid word id");
  }
  return value;
}

async function wordsOf(slug: string): Promise<SpyAdminWord[]> {
  const docs = await SpyWordModel.find({ categorySlug: slug }).sort({ word: 1 }).collation({ locale: "en" }).lean();
  return docs.map((doc) => ({ id: String(doc._id), word: doc.word, similar: doc.similar, clues: doc.clues ?? [], hint: doc.hint ?? "" }));
}

export function spyAdminRouter(): Router {
  const router = Router();

  router.get("/categories", async (_req, res) => {
    const counts = await SpyWordModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$categorySlug", count: { $sum: 1 } } }]);
    const bySlug = new Map(counts.map((row) => [row._id, row.count]));
    const categories: SpyAdminCategory[] = SPY_CATEGORIES.map((category) => ({
      slug: category.slug,
      name: category.name,
      emoji: category.emoji,
      wordCount: bySlug.get(category.slug) ?? 0,
    }));
    res.json(categories);
  });

  router.get("/categories/:slug/words", async (req, res) => {
    res.json(await wordsOf(parseSlug(req.params.slug)));
  });

  router.post("/categories/:slug/words", async (req, res) => {
    const slug = parseSlug(req.params.slug);
    const body = parseOrThrow(spyWordSchema, req.body);
    try {
      const created = await SpyWordModel.create({ ...body, categorySlug: slug });
      const word: SpyAdminWord = { id: String(created._id), ...body };
      res.status(201).json(word);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new HttpError(409, `"${body.word}" is already in this category`);
      }
      throw error;
    }
  });

  router.get("/categories/:slug/export.csv", async (req, res) => {
    const slug = parseSlug(req.params.slug);
    res
      .type("text/csv; charset=utf-8")
      .attachment(`spy-${slug}-words.csv`)
      .send(spyWordsToCsv(await wordsOf(slug)));
  });

  // Words are matched by name (ignoring case): an existing word gets the new
  // similar words, clue words and hint, a new one is added. Nothing is saved unless every line is valid.
  router.post("/categories/:slug/import", async (req, res) => {
    const slug = parseSlug(req.params.slug);
    const csv: unknown = (req.body as { csv?: unknown } | undefined)?.csv;
    if (typeof csv !== "string") {
      throw new HttpError(400, 'Send the file as { csv: "..." }');
    }
    const parsed = parseSpyWordsCsv(csv);
    if (!parsed.ok) {
      const count = new Set(parsed.errors.map((error) => error.line)).size;
      const body: ApiError = {
        error: count === 1 ? "1 line has a problem. Nothing was imported." : `${count} lines have problems. Nothing was imported.`,
        lineErrors: parsed.errors,
      };
      res.status(422).json(body);
      return;
    }
    const result = await SpyWordModel.bulkWrite(
      parsed.words.map((entry) => ({
        updateOne: {
          filter: { categorySlug: slug, word: entry.word },
          update: {
            $set: { similar: entry.similar, clues: entry.clues, hint: entry.hint },
            $setOnInsert: { word: entry.word, categorySlug: slug },
          },
          upsert: true,
          collation: CASE_INSENSITIVE,
        },
      })),
    );
    const response: ImportItemsResponse = { added: result.upsertedCount, updated: result.matchedCount };
    res.json(response);
  });

  router.put("/words/:id", async (req, res) => {
    const id = parseWordId(req.params.id);
    const body = parseOrThrow(spyWordSchema, req.body);
    try {
      const updated = await SpyWordModel.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true }).lean();
      if (!updated) {
        throw new HttpError(404, "Word not found");
      }
      const word: SpyAdminWord = { id, ...body };
      res.json(word);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new HttpError(409, `"${body.word}" is already in this category`);
      }
      throw error;
    }
  });

  router.delete("/words/:id", async (req, res) => {
    const deleted = await SpyWordModel.findByIdAndDelete(parseWordId(req.params.id));
    if (!deleted) {
      throw new HttpError(404, "Word not found");
    }
    res.status(204).end();
  });

  return router;
}
