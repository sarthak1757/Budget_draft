import { z } from "zod";
import { playerIdSchema } from "../../schemas";
import { isPackNameWord, SPY_CATEGORIES, SPY_CATEGORY_SLUGS } from "./categories";
import {
  CLUE_MAX_LENGTH,
  CLUE_SECONDS_OPTIONS,
  MAX_CLUE_WORDS,
  MIN_CLUE_WORDS,
  MAX_DISCUSSION_MINUTES,
  MIN_DISCUSSION_MINUTES,
  MIN_SIMILAR_WORDS,
  MIN_WORDS_PER_CATEGORY,
  SPY_MAX_SPIES,
} from "./constants";
import { containsWord, isOneWord, sameWord } from "./words";

export const spyCategorySlugSchema = z.enum(SPY_CATEGORY_SLUGS as [string, ...string[]], { message: "Pick one of the categories" });

// The host's lobby settings. There's no category: the word comes from every category.
// Whether the spy count fits the players is checked
// when the game starts (getSpySetupError), since players come and go in the lobby.
export const spySettingsSchema = z.object({
  spyCount: z.number().int().min(1).max(SPY_MAX_SPIES),
  undercover: z.boolean(),
  cluesPerVote: z.number().int().min(1).max(3),
  clueSeconds: z.union(CLUE_SECONDS_OPTIONS.map((seconds) => z.literal(seconds)) as [z.ZodLiteral<number>, ...z.ZodLiteral<number>[]], {
    message: "Pick one of the clue timers",
  }),
  discussionMinutes: z.number().int().min(MIN_DISCUSSION_MINUTES).max(MAX_DISCUSSION_MINUTES).nullable(),
  // Packs the host turned off. At least one pack stays on.
  excludedPacks: z
    .array(spyCategorySlugSchema)
    .max(SPY_CATEGORIES.length - 1, "Keep at least one word pack on")
    .transform((slugs) => [...new Set(slugs)])
    .default([]),
  noRepeats: z.boolean().default(false),
  imposterHint: z.boolean().default(false),
  speedRound: z.boolean().default(false),
  chaos: z.boolean().default(false),
  emergencyMeeting: z.boolean().default(false),
});

// Clue rules (one word, the secret word) are checked by the engine with a clear
// message; this only makes sure the payload is a sane string.
export const spyClueSchema = z.object({ text: z.string().max(100) });
export const spyVoteSchema = z.object({ targetId: playerIdSchema });
export const spyGuessSchema = z.object({ word: z.string().trim().min(1).max(60) });

const wordTextSchema = z.string().trim().min(1, "A word can't be empty").max(40, "Words are at most 40 characters");

// A clue word or a hint: one word a player could type as a clue, never a pack name.
const oneWordSchema = z
  .string()
  .trim()
  .min(1, "A clue word can't be empty")
  .max(CLUE_MAX_LENGTH, `Clue words are at most ${CLUE_MAX_LENGTH} characters`)
  .refine(isOneWord, "Clue words are one word: letters and numbers, no spaces")
  .refine((word) => !isPackNameWord(word), "A clue word or hint can't name a word pack");

const unique = (words: string[]) => new Set(words.map((word) => word.toLowerCase())).size === words.length;

// One word with its similar words, clue words and hint (seed files, the admin
// page and CSV import).
export const spyWordSchema = z
  .object({
    word: wordTextSchema,
    similar: z.array(wordTextSchema).min(MIN_SIMILAR_WORDS, `Give at least ${MIN_SIMILAR_WORDS} similar words`).max(12),
    clues: z
      .array(oneWordSchema)
      .min(MIN_CLUE_WORDS, `Give at least ${MIN_CLUE_WORDS} clue words`)
      .max(MAX_CLUE_WORDS, `At most ${MAX_CLUE_WORDS} clue words`),
    hint: oneWordSchema,
  })
  .refine((entry) => !entry.similar.some((similar) => sameWord(similar, entry.word)), {
    message: "A similar word can't be the word itself",
    path: ["similar"],
  })
  .refine((entry) => unique(entry.similar), {
    message: "Similar words must be different from each other",
    path: ["similar"],
  })
  .refine((entry) => !entry.clues.some((clue) => containsWord(clue, entry.word)), {
    message: "A clue word can't contain the word itself",
    path: ["clues"],
  })
  .refine((entry) => unique(entry.clues), {
    message: "Clue words must be different from each other",
    path: ["clues"],
  })
  .refine((entry) => !containsWord(entry.hint, entry.word), {
    message: "The hint can't contain the word itself",
    path: ["hint"],
  });

export const seedSpyCategorySchema = z
  .object({
    slug: spyCategorySlugSchema,
    words: z.array(spyWordSchema).min(MIN_WORDS_PER_CATEGORY, `Each category needs at least ${MIN_WORDS_PER_CATEGORY} words`),
  })
  .superRefine((category, ctx) => {
    const seen = new Set<string>();
    category.words.forEach((entry, index) => {
      const key = entry.word.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({ code: "custom", message: `"${entry.word}" is in ${category.slug} twice`, path: ["words", index, "word"] });
      }
      seen.add(key);
    });
  });

export type SpySettingsPayload = z.infer<typeof spySettingsSchema>;
export type SpyCluePayload = z.infer<typeof spyClueSchema>;
export type SpyVotePayload = z.infer<typeof spyVoteSchema>;
export type SpyGuessPayload = z.infer<typeof spyGuessSchema>;
export type SpyWordPayload = z.infer<typeof spyWordSchema>;
export type SeedSpyCategory = z.infer<typeof seedSpyCategorySchema>;
