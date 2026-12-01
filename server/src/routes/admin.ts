import { Router } from "express";
import { isValidObjectId } from "mongoose";
import {
  adminCategorySchema,
  adminCategoryUpdateSchema,
  adminItemSchema,
  categorySlugSchema,
  itemsToCsv,
  parseItemsCsv,
  type ApiError,
  type ImportItemsResponse,
} from "@budget-draft/shared";
import { HttpError } from "../middleware/errorHandler";
import { requireAdmin } from "../middleware/requireAdmin";
import { parseOrThrow } from "../middleware/validate";
import { CategoryModel } from "../models/Category";
import { ItemModel } from "../models/Item";
import { getCategoryItems, getCategoryRoles, listCategories } from "../services/catalog";
import { spyAdminRouter } from "./spyAdmin";

// MongoDB reports a broken unique index (e.g. a repeated item name) with code 11000.
function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

function parseItemId(value: unknown): string {
  if (typeof value !== "string" || !isValidObjectId(value)) {
    throw new HttpError(400, "Invalid item id");
  }
  return value;
}

export function adminRouter(adminPassword: string): Router {
  const router = Router();
  router.use(requireAdmin(adminPassword));
  router.use("/spy", spyAdminRouter());

  // Lets the admin page check a password before showing anything.
  router.get("/check", (_req, res) => {
    res.json({ ok: true });
  });

  // ---- Categories ----

  router.get("/categories", async (_req, res) => {
    res.json(await listCategories());
  });

  router.post("/categories", async (req, res) => {
    const body = parseOrThrow(adminCategorySchema, req.body);
    try {
      await CategoryModel.create(body);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new HttpError(409, `A category with slug "${body.slug}" already exists`);
      }
      throw error;
    }
    res.status(201).json(body);
  });

  // The slug can't change: items and saved games refer to it.
  router.put("/categories/:slug", async (req, res) => {
    const slug = parseOrThrow(categorySlugSchema, req.params.slug);
    const body = parseOrThrow(adminCategoryUpdateSchema, req.body);
    const updated = await CategoryModel.findOneAndUpdate({ slug }, body, { returnDocument: "after" }).lean();
    if (!updated) {
      throw new HttpError(404, "Category not found");
    }
    res.json({ slug, ...body });
  });

  // Deleting a category also deletes its items. Past game results keep their snapshots.
  router.delete("/categories/:slug", async (req, res) => {
    const slug = parseOrThrow(categorySlugSchema, req.params.slug);
    const deleted = await CategoryModel.findOneAndDelete({ slug });
    if (!deleted) {
      throw new HttpError(404, "Category not found");
    }
    await ItemModel.deleteMany({ categorySlug: slug });
    res.status(204).end();
  });

  // ---- Items ----

  router.get("/categories/:slug/items", async (req, res) => {
    const slug = parseOrThrow(categorySlugSchema, req.params.slug);
    const items = await getCategoryItems(slug);
    if (items === null) {
      throw new HttpError(404, "Category not found");
    }
    res.json(items);
  });

  router.post("/categories/:slug/items", async (req, res) => {
    const slug = parseOrThrow(categorySlugSchema, req.params.slug);
    const body = parseOrThrow(adminItemSchema, req.body);
    const roles = await getCategoryRoles(slug);
    if (roles === null) {
      throw new HttpError(404, "Category not found");
    }
    checkTagFitsRoles(body.tag, roles);
    try {
      const created = await ItemModel.create({ ...body, categorySlug: slug });
      res.status(201).json({ id: String(created._id), ...body, category: slug });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new HttpError(409, `"${body.name}" is already in this category`);
      }
      throw error;
    }
  });

  // A category's items as a CSV file (name,price,rating,tag,emoji).
  router.get("/categories/:slug/export.csv", async (req, res) => {
    const slug = parseOrThrow(categorySlugSchema, req.params.slug);
    const items = await getCategoryItems(slug);
    if (items === null) {
      throw new HttpError(404, "Category not found");
    }
    res.type("text/csv; charset=utf-8").attachment(`${slug}-items.csv`).send(itemsToCsv(items));
  });

  // Imports a CSV: items are matched by name, so an existing item is updated
  // and a new one is added. Nothing is saved unless every line is valid.
  router.post("/categories/:slug/import", async (req, res) => {
    const slug = parseOrThrow(categorySlugSchema, req.params.slug);
    const csv: unknown = (req.body as { csv?: unknown } | undefined)?.csv;
    if (typeof csv !== "string") {
      throw new HttpError(400, 'Send the file as { csv: "..." }');
    }
    const roles = await getCategoryRoles(slug);
    if (roles === null) {
      throw new HttpError(404, "Category not found");
    }
    const parsed = parseItemsCsv(csv, roles);
    if (!parsed.ok) {
      const count = new Set(parsed.errors.map((error) => error.line)).size;
      const body: ApiError = {
        error: count === 1 ? "1 line has a problem. Nothing was imported." : `${count} lines have problems. Nothing was imported.`,
        lineErrors: parsed.errors,
      };
      res.status(422).json(body);
      return;
    }
    const result = await ItemModel.bulkWrite(
      parsed.items.map((item) => ({
        updateOne: {
          filter: { categorySlug: slug, name: item.name },
          update:
            item.emoji === undefined
              ? { $set: { ...item, categorySlug: slug }, $unset: { emoji: 1 } }
              : { $set: { ...item, categorySlug: slug } },
          upsert: true,
        },
      })),
    );
    const response: ImportItemsResponse = { added: result.upsertedCount, updated: result.matchedCount };
    res.json(response);
  });

  router.put("/items/:id", async (req, res) => {
    const id = parseItemId(req.params.id);
    const body = parseOrThrow(adminItemSchema, req.body);
    const existing = await ItemModel.findById(id, { categorySlug: 1 }).lean();
    if (!existing) {
      throw new HttpError(404, "Item not found");
    }
    checkTagFitsRoles(body.tag, (await getCategoryRoles(existing.categorySlug)) ?? []);
    // $unset removes the emoji when the form leaves it empty.
    const update = body.emoji === undefined ? { ...body, $unset: { emoji: 1 } } : body;
    try {
      const updated = await ItemModel.findByIdAndUpdate(id, update, { returnDocument: "after", runValidators: true }).lean();
      if (!updated) {
        throw new HttpError(404, "Item not found");
      }
      res.json({ id, ...body, category: updated.categorySlug });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new HttpError(409, `"${body.name}" is already in this category`);
      }
      throw error;
    }
  });

  router.delete("/items/:id", async (req, res) => {
    const id = parseItemId(req.params.id);
    const deleted = await ItemModel.findByIdAndDelete(id);
    if (!deleted) {
      throw new HttpError(404, "Item not found");
    }
    res.status(204).end();
  });

  return router;
}

// In a category with roles (football, cricket) the tag IS the role, so a
// typo would quietly make the Balanced team bonus impossible to earn.
function checkTagFitsRoles(tag: string, roles: string[]): void {
  if (roles.length > 0 && !roles.includes(tag)) {
    throw new HttpError(400, `Tag must be one of: ${roles.join(", ")}`);
  }
}
