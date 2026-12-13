import { squash } from "./words";

// The Spy word packs. Words themselves are seed data (server/seed/spy); the
// pack names are here so both apps and the server agree on them. Pack names
// are only ever shown in the lobby (to turn packs on or off) and after a game.

export interface SpyCategoryInfo {
  slug: string;
  name: string;
  emoji: string;
}

export const SPY_CATEGORIES: readonly SpyCategoryInfo[] = [
  { slug: "animals", name: "Animals", emoji: "🐾" },
  { slug: "food", name: "Food", emoji: "🍔" },
  { slug: "places", name: "Places", emoji: "🏛️" },
  { slug: "objects", name: "Objects", emoji: "🧸" },
  { slug: "sports", name: "Sports", emoji: "🏅" },
  { slug: "anime", name: "Anime", emoji: "🍥" },
  { slug: "gaming", name: "Gaming", emoji: "🎮" },
  { slug: "superheroes", name: "Superheroes", emoji: "🦸" },
  { slug: "movies", name: "Movies", emoji: "🍿" },
  { slug: "music", name: "Music", emoji: "🎸" },
  { slug: "tech", name: "Tech", emoji: "💻" },
  { slug: "nostalgia", name: "90s & 2000s Nostalgia", emoji: "📼" },
  { slug: "cricket", name: "Cricket", emoji: "🏏" },
  { slug: "brands", name: "Brands", emoji: "🏷️" },
  { slug: "professions", name: "Jobs", emoji: "🧑‍⚕️" },
  { slug: "fruits", name: "Fruits", emoji: "🥭" },
  { slug: "indian-food", name: "Indian Food", emoji: "🍛" },
  { slug: "countries", name: "Countries", emoji: "🌍" },
  { slug: "indian-cities", name: "Indian Cities", emoji: "🏙️" },
  { slug: "transport", name: "Transport", emoji: "🚆" },
  { slug: "bollywood-movies", name: "Bollywood", emoji: "🎬" },
  { slug: "school-things", name: "School Things", emoji: "✏️" },
];

export const SPY_CATEGORY_SLUGS = SPY_CATEGORIES.map((category) => category.slug);

export function findSpyCategory(slug: string): SpyCategoryInfo | undefined {
  return SPY_CATEGORIES.find((category) => category.slug === slug);
}

// Every way a pack name could be written as one clue: the whole name, its
// slug and, for one-word names, the singular ("Movie", "Fruit"). A clue word or
// a hint may never be one of these, so the AI and the hint never name the pack.
// Parts of longer names ("City", "School") are ordinary words and stay allowed.
const PACK_NAME_WORDS: ReadonlySet<string> = (() => {
  const words = new Set<string>(["game", "games", "nostalgia", "profession", "professions"]);
  const add = (text: string) => {
    const key = squash(text);
    if (key.length < 3) {
      return;
    }
    words.add(key);
    if (key.endsWith("ies")) {
      words.add(`${key.slice(0, -3)}y`);
    }
    if (key.endsWith("es")) {
      words.add(key.slice(0, -2));
    }
    if (key.endsWith("s")) {
      words.add(key.slice(0, -1));
    }
  };
  for (const category of SPY_CATEGORIES) {
    words.add(squash(category.name));
    words.add(squash(category.slug));
    if (!/\s/.test(category.name)) {
      add(category.name);
    }
  }
  return words;
})();

export function isPackNameWord(text: string): boolean {
  return PACK_NAME_WORDS.has(squash(text));
}
