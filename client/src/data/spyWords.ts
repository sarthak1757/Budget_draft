import { seedSpyCategorySchema, type SpyWordEntry } from "@budget-draft/shared";
import { apiRequest } from "../lib/api";

// Words for pass-and-play: every word from every category, since the secret
// word can come from any of them. Like Budget Draft's items: ask the API first
// (so admin edits show up), and fall back to the seed files bundled into the
// app, downloaded only when a game is dealt.
const seedLoaders = import.meta.glob<unknown>("../../../server/seed/spy/*.json", { import: "default" });

const API_TIMEOUT_MS = 3000;

async function bundledWords(): Promise<SpyWordEntry[]> {
  const files = await Promise.all(Object.values(seedLoaders).map((load) => load()));
  return files.flatMap((raw) => {
    const parsed = seedSpyCategorySchema.parse(raw);
    return parsed.words.map((entry) => ({ ...entry, categorySlug: parsed.slug }));
  });
}

export async function loadAllSpyWords(): Promise<SpyWordEntry[]> {
  try {
    const words = await apiRequest<SpyWordEntry[]>("/api/spy/words", { timeoutMs: API_TIMEOUT_MS });
    if (words.length > 0) {
      return words;
    }
  } catch (error) {
    console.info("Using bundled Spy words:", error instanceof Error ? error.message : error);
  }
  return bundledWords();
}
