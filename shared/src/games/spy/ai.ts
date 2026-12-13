import { SPY_NO_IMPOSTER } from "./constants";
import { getClueError } from "./engine";
import type { SpyGameState, SpyWordEntry } from "./types";
import { toSpyPrivateView } from "./views";
import { containsWord, sameWord, squash } from "./words";

// Rule-based AI players for Solo vs AI. No API: every choice comes from the
// words' clue lists. An AI only ever uses what a real player in its seat would
// know: its own private view (word, role, hint, guess options), the clues
// everyone has given, and the word list in play (like knowing the packs).

export const SPY_AI_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type SpyAiDifficulty = (typeof SPY_AI_DIFFICULTIES)[number];

export const SOLO_MIN_AI = 2;
export const SOLO_MAX_AI = 7;
export const SPY_AI_NAMES = ["Ada", "Byte", "Cog", "Dot", "Echo", "Flux", "Gizmo"] as const;

export interface SpyAiContext {
  words: readonly SpyWordEntry[]; // the words in play (with their clue lists)
  difficulty: SpyAiDifficulty;
  random: () => number;
}

// Used when nothing better fits (a word with no clue list, or every clue taken).
const FALLBACK_CLUES = ["Classic", "Popular", "Famous", "Common", "Useful", "Everyday", "Familiar", "Special"];

function pick<T>(items: readonly T[], random: () => number): T | undefined {
  return items[Math.floor(random() * items.length)];
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = a;
  }
  return copy;
}

// ---- How well a clue fits a word ----

// Each word's clue words, squashed once (the AI checks them many times a turn).
interface WordKeys {
  strong: Set<string>; // the word, its clue words, and words of a multi-word name
  weak: Set<string>; // similar words and the hint
  near: string[]; // the word and its clue words, for near matches
}
const KEYS = new WeakMap<SpyWordEntry, WordKeys>();

function keysOf(entry: SpyWordEntry): WordKeys {
  const cached = KEYS.get(entry);
  if (cached) {
    return cached;
  }
  const parts = entry.word.split(/[\s-]+/).map(squash);
  const strong = new Set([squash(entry.word), ...entry.clues.map(squash)]);
  if (parts.length > 1) {
    for (const part of parts) {
      if (part.length >= 3) strong.add(part);
    }
  }
  const weak = new Set([...entry.similar, ...(entry.hint === null ? [] : [entry.hint])].map(squash));
  const keys = { strong, weak, near: [...strong].filter((key) => key.length >= 4) };
  KEYS.set(entry, keys);
  return keys;
}

// Same stem: one contains the other, or they share all but the last couple of
// letters ("Puppies" and "Puppy").
function nearMatch(a: string, b: string): boolean {
  if (a.includes(b) || b.includes(a)) {
    return true;
  }
  let shared = 0;
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) {
    shared += 1;
  }
  return shared >= Math.max(4, Math.min(a.length, b.length) - 2);
}

// 1: one of the word's clue words (or a word of a multi-word name, like "Dog" for "Hot Dog").
// 0.6: one of its similar words, or its hint. 0.4: a near match ("Puppies" for "Puppy").
// 0: no link the AI can see.
export function clueFit(clue: string, entry: SpyWordEntry): number {
  const key = squash(clue);
  if (key.length === 0) {
    return 0;
  }
  const keys = keysOf(entry);
  if (keys.strong.has(key)) {
    return 1;
  }
  if (keys.weak.has(key)) {
    return 0.6;
  }
  if (key.length >= 4 && keys.near.some((other) => nearMatch(key, other))) {
    return 0.4;
  }
  return 0;
}

export interface RankedWord {
  entry: SpyWordEntry;
  score: number;
}

// Every word in play, best fit first, for a list of clues (and the spy's hint, if any).
export function rankWords(clues: readonly string[], words: readonly SpyWordEntry[], hint: string | null = null): RankedWord[] {
  return words
    .map((entry) => {
      let score = clues.reduce((sum, clue) => sum + clueFit(clue, entry), 0);
      if (hint !== null && entry.hint !== null && sameWord(hint, entry.hint)) {
        score += 1.5;
      }
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score || a.entry.word.localeCompare(b.entry.word));
}

// How many words in play a clue fits: 1 means it points straight at one word.
function wordsFitting(clue: string, words: readonly SpyWordEntry[]): number {
  return words.filter((entry) => clueFit(clue, entry) >= 0.6).length;
}

// ---- Clues ----

function usable(candidates: readonly string[], used: readonly string[], ownWord: string | null): string[] {
  return candidates.filter((clue) => getClueError(clue, ownWord) === null && !used.some((other) => sameWord(other, clue)));
}

function fallbackClue(used: readonly string[], ownWord: string | null, random: () => number): string {
  return pick(usable(FALLBACK_CLUES, used, ownWord), random) ?? "Hmm";
}

// A citizen (or an Undercover spy, who thinks they're one) hints at their own
// word: never the word itself, and not too obvious. Easy players may blurt out
// the most telling clue; hard ones prefer clues that also fit other words.
export function chooseCitizenClue(
  entry: SpyWordEntry,
  used: readonly string[],
  words: readonly SpyWordEntry[],
  difficulty: SpyAiDifficulty,
  random: () => number,
): string {
  const candidates = usable(entry.clues, used, entry.word);
  if (candidates.length === 0) {
    // Out of clue words (a long game): a similar word or the hint still points
    // the right way, so try those before a vague word that looks suspicious.
    const related = usable([...entry.similar, ...(entry.hint === null ? [] : [entry.hint])], used, entry.word);
    return pick(related, random) ?? fallbackClue(used, entry.word, random);
  }
  if (difficulty === "easy") {
    return pick(candidates, random) ?? candidates[0] ?? "Hmm";
  }
  // The first clue in a list is the most obvious one.
  const notFirst = candidates.filter((clue) => !sameWord(clue, entry.clues[0] ?? ""));
  if (difficulty === "medium") {
    return pick(notFirst.length > 0 ? notFirst : candidates, random) ?? "Hmm";
  }
  const subtle = notFirst.filter((clue) => wordsFitting(clue, words) >= 2);
  return pick(subtle.length > 0 ? subtle : notFirst.length > 0 ? notFirst : candidates, random) ?? "Hmm";
}

// The spy doesn't know the word: it guesses which words fit the clues so far
// (and its hint) and gives a clue that fits them too, so it blends in.
export function chooseImposterClue(
  given: readonly string[],
  used: readonly string[],
  words: readonly SpyWordEntry[],
  hint: string | null,
  difficulty: SpyAiDifficulty,
  random: () => number,
): string {
  const ranked = rankWords(given, words, hint);
  const anyClue = given.length > 0 || hint !== null;
  // The words the spy thinks might be the secret. It never says one of them:
  // nobody who has the word may say it, so that would give the spy away.
  const likely = ranked
    .filter((item) => item.score > 0)
    .slice(0, 12)
    .map((item) => item.entry.word);
  const safe = (clues: readonly string[]): string[] =>
    usable(clues, used, null).filter((clue) => likely.every((word) => !containsWord(clue, word)));
  if (!anyClue || difficulty === "easy") {
    // Nothing to go on (or not trying hard): a clue from some likely-ish word.
    const pool = difficulty === "easy" ? ranked.slice(0, Math.max(10, Math.ceil(ranked.length / 4))) : ranked;
    if (!anyClue && difficulty === "hard") {
      // Opening as the spy: the vaguest clue going, one that fits many words.
      const common = shuffled(
        words.flatMap((entry) => entry.clues),
        random,
      ).slice(0, 60);
      const vague = safe(common)
        .map((clue) => ({ clue, count: wordsFitting(clue, words) }))
        .sort((a, b) => b.count - a.count);
      const top = vague.slice(0, 5).map((item) => item.clue);
      return pick(top, random) ?? fallbackClue(used, null, random);
    }
    const entry = pick(pool, random)?.entry;
    return pick(safe(entry?.clues ?? []), random) ?? fallbackClue(used, null, random);
  }
  if (difficulty === "medium") {
    const best = ranked[0]?.entry;
    return pick(safe(best?.clues ?? []), random) ?? fallbackClue(used, null, random);
  }
  // Hard: weigh the clue words of the top few candidates by how well each fits.
  const top = ranked.slice(0, 3).filter((item) => item.score > 0);
  if (top.length === 0) {
    return fallbackClue(used, null, random);
  }
  const weights = new Map<string, number>();
  for (const { entry, score } of top) {
    for (const clue of safe(entry.clues)) {
      weights.set(clue, (weights.get(clue) ?? 0) + score + random() * 0.1);
    }
  }
  const best = [...weights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return best ?? fallbackClue(used, null, random);
}

// ---- The caught spy's guess ----

export function chooseGuess(
  options: readonly string[],
  clues: readonly string[],
  words: readonly SpyWordEntry[],
  hint: string | null,
  difficulty: SpyAiDifficulty,
  random: () => number,
): string {
  const known = (option: string): SpyWordEntry =>
    words.find((entry) => sameWord(entry.word, option)) ?? { word: option, categorySlug: "", similar: [], clues: [], hint: null };
  const ranked = rankWords(clues, options.map(known), hint);
  const index = difficulty === "hard" ? 0 : difficulty === "medium" ? (random() < 0.75 ? 0 : 1) : Math.floor(random() * 3);
  return ranked[Math.min(index, ranked.length - 1)]?.entry.word ?? options[0] ?? "";
}

// ---- Votes ----

// How suspicious each player's clues look, measured against `reference` (the
// voter's own word, or the spy's best guess at it): 0 = fits perfectly.
export function suspicion(state: SpyGameState, playerId: string, reference: SpyWordEntry): number {
  const theirs = state.clues.filter((clue) => clue.playerId === playerId);
  if (theirs.length === 0) {
    return 0.5;
  }
  // Nobody who has the word is allowed to say it, so whoever did doesn't have it.
  if (theirs.some((clue) => clue.text !== null && containsWord(clue.text, reference.word))) {
    return 1;
  }
  const fits = theirs.map((clue) => (clue.text === null ? 0.3 : clueFit(clue.text, reference)));
  return 1 - fits.reduce((sum, fit) => sum + fit, 0) / fits.length;
}

// Chaos: below this, nobody's clues look off, so "No imposter" it is.
const CALM = 0.35;

// The player whose clues fit the word least, and how suspicious they look.
// Easy voters often vote at random.
function mostSuspicious(
  state: SpyGameState,
  voterId: string,
  reference: SpyWordEntry,
  difficulty: SpyAiDifficulty,
  random: () => number,
): { id: string; score: number } | null {
  const candidates = state.players.filter((player) => player.alive && player.id !== voterId);
  if (candidates.length === 0) {
    return null;
  }
  if (difficulty === "easy" && random() < 0.5) {
    const id = pick(candidates, random)?.id;
    return id === undefined ? null : { id, score: 1 };
  }
  const noise = difficulty === "medium" ? 0.25 : 0.02;
  const scored = candidates.map((player) => ({ id: player.id, score: suspicion(state, player.id, reference) }));
  const ranked = scored.map((item) => ({ ...item, rank: item.score + random() * noise })).sort((a, b) => b.rank - a.rank);
  const top = ranked[0];
  return top ? { id: top.id, score: top.score } : null;
}

export function chooseVoteTarget(
  state: SpyGameState,
  voterId: string,
  reference: SpyWordEntry,
  difficulty: SpyAiDifficulty,
  random: () => number,
): string | null {
  return mostSuspicious(state, voterId, reference, difficulty, random)?.id ?? null;
}

// ---- Drivers: what an AI player does, from what it may know ----

function givenClues(state: SpyGameState): string[] {
  return state.clues.map((clue) => clue.text).filter((text): text is string => text !== null);
}

// The AI's idea of the secret word: its own word if it has one it can find,
// else the best fit for the clues (and hint).
function referenceWord(state: SpyGameState, playerId: string, ctx: SpyAiContext): SpyWordEntry | null {
  const view = toSpyPrivateView(state, playerId);
  if (view === null) {
    return null;
  }
  if (view.word !== null) {
    const own = ctx.words.find((entry) => sameWord(entry.word, view.word ?? ""));
    if (own) {
      return own;
    }
  }
  return rankWords(givenClues(state), ctx.words, view.hint)[0]?.entry ?? null;
}

// The clue an AI gives on its turn (it must be that AI's turn).
export function aiClueFor(state: SpyGameState, playerId: string, ctx: SpyAiContext): string {
  const view = toSpyPrivateView(state, playerId);
  const used = givenClues(state);
  if (view === null) {
    return fallbackClue(used, null, ctx.random);
  }
  if (view.word !== null) {
    const own = ctx.words.find((entry) => sameWord(entry.word, view.word ?? ""));
    // An Undercover word may not be in the list: with no clue list, blend in like a spy (without the hint).
    if (own) {
      return chooseCitizenClue(own, used, ctx.words, ctx.difficulty, ctx.random);
    }
    const clue = chooseImposterClue(used, used, ctx.words, null, ctx.difficulty, ctx.random);
    return getClueError(clue, view.word) === null ? clue : fallbackClue(used, view.word, ctx.random);
  }
  return chooseImposterClue(used, used, ctx.words, view.hint, ctx.difficulty, ctx.random);
}

// Who an AI votes for (null: nobody it can vote for). In Chaos it may vote
// "No imposter": a citizen when nobody's clues look off, and a spy now and
// then (if that vote wins while spies are in, the spies win).
export function aiVoteFor(state: SpyGameState, playerId: string, ctx: SpyAiContext): string | null {
  const chaos = state.settings.chaos;
  const knowsSpy = toSpyPrivateView(state, playerId)?.role === "spy";
  if (chaos && knowsSpy && ctx.difficulty !== "easy" && ctx.random() < 0.4) {
    return SPY_NO_IMPOSTER;
  }
  const reference = referenceWord(state, playerId, ctx);
  if (reference === null) {
    const others = state.players.filter((player) => player.alive && player.id !== playerId);
    return pick(others, ctx.random)?.id ?? null;
  }
  const top = mostSuspicious(state, playerId, reference, ctx.difficulty, ctx.random);
  if (chaos && !knowsSpy) {
    const calm = ctx.difficulty === "easy" ? ctx.random() < 0.2 : top === null || top.score < CALM;
    if (calm) {
      return SPY_NO_IMPOSTER;
    }
  }
  return top?.id ?? null;
}

// The word a caught AI spy picks from its options.
export function aiGuessFor(state: SpyGameState, playerId: string, ctx: SpyAiContext): string {
  const view = toSpyPrivateView(state, playerId);
  const options = view?.guessOptions ?? [];
  return chooseGuess(options, givenClues(state), ctx.words, view?.hint ?? null, ctx.difficulty, ctx.random);
}
