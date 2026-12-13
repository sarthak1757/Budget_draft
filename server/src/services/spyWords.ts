import type { SpyWordEntry } from "@budget-draft/shared";
import { SpyWordModel } from "../models/SpyWord";

// Every Spy word from every category. A game's secret word is picked from all
// of them, so the category gives the spy no hint; categories are only used for
// Undercover's similar words and to spread the guess options.
export async function loadAllSpyWords(): Promise<SpyWordEntry[]> {
  const docs = await SpyWordModel.find({}, { word: 1, categorySlug: 1, similar: 1, clues: 1, hint: 1 })
    .sort({ categorySlug: 1, word: 1 })
    .lean();
  return docs.map((doc) => ({
    word: doc.word,
    categorySlug: doc.categorySlug,
    similar: doc.similar,
    clues: doc.clues ?? [],
    hint: doc.hint ? doc.hint : null,
  }));
}
