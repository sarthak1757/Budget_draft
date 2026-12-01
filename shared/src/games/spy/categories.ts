// The Spy word categories. Words themselves are seed data (server/seed/spy);
// the category names are here so both apps and the server agree on them.
// `nameHi` is the Hindi name, shown under the English one.

export interface SpyCategoryInfo {
  slug: string;
  name: string;
  nameHi: string;
  emoji: string;
}

export const SPY_CATEGORIES: readonly SpyCategoryInfo[] = [
  { slug: "animals", name: "Animals", nameHi: "जानवर", emoji: "🐾" },
  { slug: "fruits", name: "Fruits", nameHi: "फल", emoji: "🥭" },
  { slug: "food", name: "Food", nameHi: "खाना", emoji: "🍔" },
  { slug: "indian-food", name: "Indian Food", nameHi: "भारतीय खाना", emoji: "🍛" },
  { slug: "places", name: "Places", nameHi: "जगहें", emoji: "🏛️" },
  { slug: "countries", name: "Countries", nameHi: "देश", emoji: "🌍" },
  { slug: "indian-cities", name: "Indian Cities", nameHi: "भारतीय शहर", emoji: "🏙️" },
  { slug: "sports", name: "Sports", nameHi: "खेल", emoji: "🏏" },
  { slug: "objects", name: "Objects", nameHi: "चीज़ें", emoji: "🧸" },
  { slug: "transport", name: "Transport", nameHi: "यातायात", emoji: "🚆" },
  { slug: "professions", name: "Professions", nameHi: "पेशे", emoji: "🧑‍⚕️" },
  { slug: "bollywood-movies", name: "Movies (Bollywood)", nameHi: "बॉलीवुड फ़िल्में", emoji: "🎬" },
  { slug: "brands", name: "Brands", nameHi: "ब्रांड", emoji: "🏷️" },
  { slug: "school-things", name: "School Things", nameHi: "स्कूल की चीज़ें", emoji: "✏️" },
];

export const SPY_CATEGORY_SLUGS = SPY_CATEGORIES.map((category) => category.slug);

export function findSpyCategory(slug: string): SpyCategoryInfo | undefined {
  return SPY_CATEGORIES.find((category) => category.slug === slug);
}
