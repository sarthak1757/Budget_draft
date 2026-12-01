import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { seedSpyCategorySchema, type SeedSpyCategory } from "@budget-draft/shared";
import { SpyWordModel } from "../models/SpyWord";
import { SPY_SEED_DIR } from "../paths";

export function listSpySeedFiles(dir: string = SPY_SEED_DIR): string[] {
  return readdirSync(dir)
    .filter((fileName) => fileName.endsWith(".json"))
    .map((fileName) => join(dir, fileName))
    .sort();
}

// Reads and validates one category file, naming the file and the problem on error.
export function loadSpySeedFile(filePath: string): SeedSpyCategory {
  const raw: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  const result = seedSpyCategorySchema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`${filePath}: ${issue ? `${issue.path.join(".")}: ${issue.message}` : "invalid"}`);
  }
  return result.data;
}

export function loadAllSpySeedFiles(dir: string = SPY_SEED_DIR): SeedSpyCategory[] {
  const categories: SeedSpyCategory[] = [];
  const seen = new Set<string>();
  for (const filePath of listSpySeedFiles(dir)) {
    const category = loadSpySeedFile(filePath);
    if (seen.has(category.slug)) {
      throw new Error(`${filePath}: category "${category.slug}" is used by another file`);
    }
    seen.add(category.slug);
    categories.push(category);
  }
  return categories;
}

// Replaces ALL Spy words with the seed data (same approach as seedDatabase).
export async function seedSpyWords(categories: SeedSpyCategory[]): Promise<{ words: number }> {
  await SpyWordModel.syncIndexes();
  await SpyWordModel.deleteMany({});
  const docs = categories.flatMap((category) =>
    category.words.map((entry) => ({ word: entry.word, similar: entry.similar, categorySlug: category.slug })),
  );
  await SpyWordModel.insertMany(docs);
  return { words: docs.length };
}
