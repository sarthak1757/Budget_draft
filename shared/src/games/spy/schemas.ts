import { z } from "zod";
import { playerIdSchema } from "../../schemas";
import { SPY_CATEGORY_SLUGS } from "./categories";
import {
  CLUE_SECONDS_OPTIONS,
  MAX_DISCUSSION_MINUTES,
  MIN_DISCUSSION_MINUTES,
  MIN_SIMILAR_WORDS,
  MIN_WORDS_PER_CATEGORY,
  RANDOM_CATEGORY,
  SPY_MAX_SPIES,
} from "./constants";
import { sameWord } from "./engine";

export const spyCategorySlugSchema = z.enum(SPY_CATEGORY_SLUGS as [string, ...string[]], { message: "Pick one of the categories" });

// The host's lobby settings. Whether the spy count fits the players is checked
// when the game starts (getSpySetupError), since players come and go in the lobby.
export const spySettingsSchema = z.object({
  categorySlug: z.union([z.literal(RANDOM_CATEGORY), spyCategorySlugSchema]),
  spyCount: z.number().int().min(1).max(SPY_MAX_SPIES),
  undercover: z.boolean(),
  cluesPerVote: z.number().int().min(1).max(3),
  clueSeconds: z.union(CLUE_SECONDS_OPTIONS.map((seconds) => z.literal(seconds)) as [z.ZodLiteral<number>, ...z.ZodLiteral<number>[]], {
    message: "Pick one of the clue timers",
  }),
  discussionMinutes: z.number().int().min(MIN_DISCUSSION_MINUTES).max(MAX_DISCUSSION_MINUTES).nullable(),
});

// Clue rules (one word, the secret word) are checked by the engine with a clear
// message; this only makes sure the payload is a sane string.
export const spyClueSchema = z.object({ text: z.string().max(100) });
export const spyVoteSchema = z.object({ targetId: playerIdSchema });
export const spyGuessSchema = z.object({ word: z.string().trim().min(1).max(60) });

const wordTextSchema = z.string().trim().min(1, "A word can't be empty").max(40, "Words are at most 40 characters");

// One word with its similar words (seed files, the admin page and CSV import).
export const spyWordSchema = z
  .object({
    word: wordTextSchema,
    similar: z.array(wordTextSchema).min(MIN_SIMILAR_WORDS, `Give at least ${MIN_SIMILAR_WORDS} similar words`).max(12),
  })
  .refine((entry) => !entry.similar.some((similar) => sameWord(similar, entry.word)), {
    message: "A similar word can't be the word itself",
    path: ["similar"],
  })
  .refine((entry) => new Set(entry.similar.map((similar) => similar.toLowerCase())).size === entry.similar.length, {
    message: "Similar words must be different from each other",
    path: ["similar"],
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
