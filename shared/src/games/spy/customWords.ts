import { z } from "zod";
import { CLUE_MAX_LENGTH, MAX_CLUE_WORDS } from "./constants";
import type { SpyWordEntry } from "./types";
import { containsWord, isOneWord } from "./words";

// The host's own word list, for one room (or one pass-and-play session) only.
// It's never saved to the word database. One word per line, with optional
// clue words after a colon:
//   Mango
//   Chai: Ginger, Kettle, Cutting, Milk, Cardamom

export const CUSTOM_WORDS_MIN = 10;
export const CUSTOM_WORDS_MAX = 200;
export const CUSTOM_WORDS_SLUG = "custom"; // the "pack" every custom word is in
export const CUSTOM_WORDS_NAME = "Custom words";
// Solo vs AI: the AI players need clue words for every word.
export const CUSTOM_WORDS_SOLO_MIN_CLUES = 3;

const customWordTextSchema = z.string().trim().min(1, "A word can't be empty").max(40, "Words are at most 40 characters");

const customClueSchema = z
  .string()
  .trim()
  .min(1)
  .max(CLUE_MAX_LENGTH, `Clue words are at most ${CLUE_MAX_LENGTH} characters`)
  .refine(isOneWord, "Clue words are one word: letters and numbers, no spaces");

export const customSpyWordSchema = z
  .object({
    word: customWordTextSchema,
    clues: z.array(customClueSchema).max(MAX_CLUE_WORDS, `At most ${MAX_CLUE_WORDS} clue words`),
  })
  .refine((entry) => !entry.clues.some((clue) => containsWord(clue, entry.word)), {
    message: "A clue word can't contain the word itself",
    path: ["clues"],
  })
  .refine((entry) => new Set(entry.clues.map((clue) => clue.toLowerCase())).size === entry.clues.length, {
    message: "Clue words must be different from each other",
    path: ["clues"],
  });

// The whole list, as the host sends it to the server (null: use the packs).
export const customSpyWordsSchema = z
  .array(customSpyWordSchema)
  .min(CUSTOM_WORDS_MIN, `Give at least ${CUSTOM_WORDS_MIN} words`)
  .max(CUSTOM_WORDS_MAX, `At most ${CUSTOM_WORDS_MAX} words`)
  .refine((words) => new Set(words.map((entry) => entry.word.toLowerCase())).size === words.length, {
    message: "Every word must be different",
  });

export const spyCustomWordsPayloadSchema = z.object({ words: customSpyWordsSchema.nullable() });

export type CustomSpyWord = z.infer<typeof customSpyWordSchema>;
export type SpyCustomWordsPayload = z.infer<typeof spyCustomWordsPayloadSchema>;

export interface CustomWordsLineError {
  line: number;
  message: string;
}

export type CustomWordsParseResult = { ok: true; words: CustomSpyWord[] } | { ok: false; errors: CustomWordsLineError[] };

function splitClues(text: string): string[] {
  return text
    .split(/[,|]/)
    .map((clue) => clue.trim())
    .filter((clue) => clue !== "");
}

// Reads the pasted text, naming the line of every problem. Blank lines and
// lines starting with # are skipped.
export function parseCustomSpyWords(text: string): CustomWordsParseResult {
  const errors: CustomWordsLineError[] = [];
  const words: CustomSpyWord[] = [];
  const seen = new Map<string, number>();
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      return;
    }
    const colon = trimmed.indexOf(":");
    const word = colon === -1 ? trimmed : trimmed.slice(0, colon);
    const clues = colon === -1 ? [] : splitClues(trimmed.slice(colon + 1));
    const parsed = customSpyWordSchema.safeParse({ word, clues });
    if (!parsed.success) {
      errors.push({ line, message: `Line ${line}: ${parsed.error.issues[0]?.message ?? "invalid"}` });
      return;
    }
    const key = parsed.data.word.toLowerCase();
    const first = seen.get(key);
    if (first !== undefined) {
      errors.push({ line, message: `Line ${line}: "${parsed.data.word}" is already on line ${first}` });
      return;
    }
    seen.set(key, line);
    words.push(parsed.data);
  });
  if (errors.length === 0 && words.length < CUSTOM_WORDS_MIN) {
    errors.push({ line: 0, message: `Give at least ${CUSTOM_WORDS_MIN} words (you have ${words.length})` });
  }
  if (errors.length === 0 && words.length > CUSTOM_WORDS_MAX) {
    errors.push({ line: 0, message: `At most ${CUSTOM_WORDS_MAX} words (you have ${words.length})` });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, words };
}

// The same list as the engine's word entries. Custom words have no similar
// words (Undercover picks another word from the list) and no hint.
export function customWordEntries(words: readonly CustomSpyWord[]): SpyWordEntry[] {
  return words.map((entry) => ({ word: entry.word, categorySlug: CUSTOM_WORDS_SLUG, similar: [], clues: entry.clues, hint: null }));
}

// Solo vs AI needs clue words for every word; returns the words without enough.
export function customWordsMissingClues(words: readonly CustomSpyWord[]): string[] {
  return words.filter((entry) => entry.clues.length < CUSTOM_WORDS_SOLO_MIN_CLUES).map((entry) => entry.word);
}

// For tests and the parser's round trip.
export function formatCustomSpyWords(words: readonly CustomSpyWord[]): string {
  return words.map((entry) => (entry.clues.length > 0 ? `${entry.word}: ${entry.clues.join(", ")}` : entry.word)).join("\n");
}
