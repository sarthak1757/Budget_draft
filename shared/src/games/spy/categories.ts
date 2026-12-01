// The Spy word categories. Words themselves are seed data (server/seed/spy);
// the category names are here so both apps and the server agree on them.

export interface SpyCategoryInfo {
  slug: string;
  name: string;
  emoji: string;
}

export const SPY_CATEGORIES: readonly SpyCategoryInfo[] = [
  { slug: "animals", name: "Animals", emoji: "🐾" },
  { slug: "fruits", name: "Fruits", emoji: "🥭" },
  { slug: "food", name: "Food", emoji: "🍔" },
  { slug: "indian-food", name: "Indian Food", emoji: "🍛" },
  { slug: "places", name: "Places", emoji: "🏛️" },
  { slug: "countries", name: "Countries", emoji: "🌍" },
  { slug: "indian-cities", name: "Indian Cities", emoji: "🏙️" },
  { slug: "sports", name: "Sports", emoji: "🏏" },
  { slug: "objects", name: "Objects", emoji: "🧸" },
  { slug: "transport", name: "Transport", emoji: "🚆" },
  { slug: "professions", name: "Professions", emoji: "🧑‍⚕️" },
  { slug: "bollywood-movies", name: "Movies (Bollywood)", emoji: "🎬" },
  { slug: "brands", name: "Brands", emoji: "🏷️" },
  { slug: "school-things", name: "School Things", emoji: "✏️" },
];

export const SPY_CATEGORY_SLUGS = SPY_CATEGORIES.map((category) => category.slug);

export function findSpyCategory(slug: string): SpyCategoryInfo | undefined {
  return SPY_CATEGORIES.find((category) => category.slug === slug);
}
