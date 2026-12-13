// Word helpers shared by the rules, the schemas and the AI players.

// Letters and digits only, so "Ice-Cream" and "ice cream" match "Ice Cream".
export function squash(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function sameWord(a: string, b: string): boolean {
  return squash(a) === squash(b);
}

// One word: letters, digits, apostrophes and hyphens, no spaces.
export function isOneWord(text: string): boolean {
  return /^[\p{L}\p{N}'’-]+$/u.test(text.trim());
}

// Whether `text` contains `word` (ignoring case, spaces and punctuation).
export function containsWord(text: string, word: string): boolean {
  const needle = squash(word);
  return needle.length > 0 && squash(text).includes(needle);
}
