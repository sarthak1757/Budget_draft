import { findSpyCategory, RANDOM_CATEGORY, SPY_CATEGORIES, type SpyWordEntry } from "@budget-draft/shared";
import { SpyWordModel } from "../models/SpyWord";

export interface SpyCategoryWords {
  categorySlug: string;
  categoryName: string;
  words: SpyWordEntry[];
}

export async function listSpyWords(categorySlug: string): Promise<SpyWordEntry[]> {
  const docs = await SpyWordModel.find({ categorySlug }).sort({ word: 1 }).collation({ locale: "en" }).lean();
  return docs.map((doc) => ({ word: doc.word, categorySlug: doc.categorySlug, similar: doc.similar }));
}

// The words for a new game. "random" picks any category that has words.
export async function loadSpyCategory(categorySlug: string, random: () => number = Math.random): Promise<SpyCategoryWords | null> {
  let slug = categorySlug;
  if (categorySlug === RANDOM_CATEGORY) {
    const withWords: string[] = await SpyWordModel.distinct("categorySlug");
    const known = SPY_CATEGORIES.filter((category) => withWords.includes(category.slug));
    const picked = known[Math.floor(random() * known.length)];
    if (!picked) {
      return null;
    }
    slug = picked.slug;
  }
  const category = findSpyCategory(slug);
  if (!category) {
    return null;
  }
  const words = await listSpyWords(slug);
  return words.length === 0 ? null : { categorySlug: slug, categoryName: category.name, words };
}
