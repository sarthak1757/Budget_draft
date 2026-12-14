import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from "obscenity";

// The profanity filter for public rooms (Quick Play): nicknames, chat and Spy clues.
// The word list is obscenity's English dataset, which also catches l33t
// spellings and stretched letters ("sh1t", "fuuuck").

// Real words and names from our own word lists (and common Indian names)
// that the dataset would otherwise flag. Whole phrases where the short form is a real insult.
const ALLOWED = [
  "anushka",
  "cummins",
  "cumin",
  "wankhede",
  "kodaikanal",
  "moby dick",
  "lil dicky",
  "dickens",
  "scat",
  "cockpit",
  "penistone",
];

const dataset = englishDataset.build();
const matcher = new RegExpMatcher({
  blacklistedTerms: dataset.blacklistedTerms,
  whitelistedTerms: [...(dataset.whitelistedTerms ?? []), ...ALLOWED],
  ...englishRecommendedTransformers,
});

export function isProfane(text: string): boolean {
  return matcher.hasMatch(text);
}

// Shown instead of the text. Friendly: most hits are accidents.
export const PROFANITY_MESSAGES = {
  name: "Let's keep it friendly. Please pick a different nickname.",
  chat: "Let's keep it friendly. That message wasn't sent.",
  clue: "Let's keep it friendly. Try a different clue.",
} as const;
