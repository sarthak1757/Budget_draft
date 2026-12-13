import { Schema, model } from "mongoose";

// One Spy word, with the similar words used for Undercover and the spy's guess,
// the clue words the AI players use, and the imposter's hint.
export interface SpyWordDoc {
  word: string;
  categorySlug: string; // one of SPY_CATEGORIES (shared), by slug like Budget Draft items
  similar: string[];
  clues: string[];
  hint: string;
  createdAt: Date;
  updatedAt: Date;
}

const spyWordSchema = new Schema<SpyWordDoc>(
  {
    word: { type: String, required: true, trim: true },
    categorySlug: { type: String, required: true, index: true },
    similar: { type: [String], required: true },
    // Words saved before clue words and hints existed have none: the defaults keep them readable.
    clues: { type: [String], default: [] },
    hint: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

// A word can't appear twice in one category, ignoring case ("mango" = "Mango").
spyWordSchema.index({ categorySlug: 1, word: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

export const SpyWordModel = model<SpyWordDoc>("SpyWord", spyWordSchema);
