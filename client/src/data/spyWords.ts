import { findSpyCategory, RANDOM_CATEGORY, seedSpyCategorySchema, SPY_CATEGORIES, type SpyWordEntry } from "@budget-draft/shared";
import { apiRequest } from "../lib/api";

// Words for pass-and-play. Like Budget Draft's items: ask the API first (so
// admin edits show up), and fall back to the seed files bundled into the app.
// Each seed file is its own small chunk, downloaded only when that category is played.
const seedLoaders = import.meta.glob<unknown>("../../../server/seed/spy/*.json", { import: "default" });

const API_TIMEOUT_MS = 3000;

export interface LoadedSpyCategory {
  categorySlug: string;
  categoryName: string;
  words: SpyWordEntry[];
}

async function bundledWords(slug: string): Promise<SpyWordEntry[]> {
  const loader = Object.entries(seedLoaders).find(([path]) => path.endsWith(`/${slug}.json`))?.[1];
  if (!loader) {
    throw new Error(`No words for "${slug}"`);
  }
  const parsed = seedSpyCategorySchema.parse(await loader());
  return parsed.words.map((entry) => ({ ...entry, categorySlug: slug }));
}

async function fetchWords(slug: string): Promise<SpyWordEntry[]> {
  try {
    const words = await apiRequest<SpyWordEntry[]>(`/api/spy/words/${encodeURIComponent(slug)}`, { timeoutMs: API_TIMEOUT_MS });
    if (words.length > 0) {
      return words;
    }
  } catch (error) {
    console.info("Using bundled Spy words:", error instanceof Error ? error.message : error);
  }
  return bundledWords(slug);
}

// "random" picks one of the 14 categories; everyone is told which.
export async function loadSpyWords(categorySlug: string, random: () => number = Math.random): Promise<LoadedSpyCategory> {
  const slug =
    categorySlug === RANDOM_CATEGORY ? (SPY_CATEGORIES[Math.floor(random() * SPY_CATEGORIES.length)]?.slug ?? "animals") : categorySlug;
  const category = findSpyCategory(slug);
  if (!category) {
    throw new Error(`Unknown category "${slug}"`);
  }
  return { categorySlug: slug, categoryName: category.name, words: await fetchWords(slug) };
}
