import { ITEM_CSV_MAX_ROWS, parseCsv, toCsv, type CsvLineError } from "../budget-draft/itemCsv";
import { spyWordSchema, type SpyWordPayload } from "./schemas";

// CSV import and export of one Spy pack's words for the admin page:
//   word,similar,clues,hint
//   Mango,Papaya|Peach|Apricot,Alphonso|Summer|Yellow|Pulp|Juicy,Royal
// Similar words and clue words each go in one cell, separated by "|". Every
// row is checked with the same zod schema as the seed files.

export const SPY_WORD_CSV_COLUMNS = ["word", "similar", "clues", "hint"] as const;
export const SIMILAR_SEPARATOR = "|";

export type SpyWordCsvResult = { ok: true; words: SpyWordPayload[] } | { ok: false; errors: CsvLineError[] };

export function spyWordsToCsv(
  words: readonly { word: string; similar: readonly string[]; clues: readonly string[]; hint: string | null }[],
): string {
  return toCsv([
    [...SPY_WORD_CSV_COLUMNS],
    ...words.map((entry) => [entry.word, entry.similar.join(SIMILAR_SEPARATOR), entry.clues.join(SIMILAR_SEPARATOR), entry.hint ?? ""]),
  ]);
}

// Undo toCsv's formula guard (a leading ').
function unguard(value: string): string {
  return value.startsWith("'") && /^[=+\-@\t\r]/.test(value.slice(1)) ? value.slice(1) : value;
}

function splitCell(value: string | undefined): string[] {
  return unguard(value ?? "")
    .split(SIMILAR_SEPARATOR)
    .map((word) => word.trim())
    .filter((word) => word !== "");
}

export function parseSpyWordsCsv(text: string): SpyWordCsvResult {
  const rows = parseCsv(text);
  const header = rows[0];
  if (header === undefined) {
    return { ok: false, errors: [{ line: 1, message: "The file is empty" }] };
  }
  const names = header.cells.map((cell) => cell.trim().toLowerCase());
  const wordAt = names.indexOf("word");
  const similarAt = names.indexOf("similar");
  const cluesAt = names.indexOf("clues");
  const hintAt = names.indexOf("hint");
  if ([wordAt, similarAt, cluesAt, hintAt].includes(-1)) {
    return {
      ok: false,
      errors: [{ line: header.line, message: `The first line must name the columns: ${SPY_WORD_CSV_COLUMNS.join(",")}` }],
    };
  }
  const body = rows.slice(1);
  if (body.length === 0) {
    return { ok: false, errors: [{ line: header.line, message: "No words under the header" }] };
  }
  if (body.length > ITEM_CSV_MAX_ROWS) {
    return { ok: false, errors: [{ line: header.line, message: `At most ${ITEM_CSV_MAX_ROWS} words per file` }] };
  }

  const errors: CsvLineError[] = [];
  const words: SpyWordPayload[] = [];
  const seen = new Map<string, number>();
  for (const row of body) {
    const parsed = spyWordSchema.safeParse({
      word: unguard(row.cells[wordAt] ?? ""),
      similar: splitCell(row.cells[similarAt]),
      clues: splitCell(row.cells[cluesAt]),
      hint: unguard(row.cells[hintAt] ?? ""),
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({ line: row.line, message: `${String(issue.path[0] ?? "row")}: ${issue.message}` });
      }
      continue;
    }
    const key = parsed.data.word.toLowerCase();
    const firstLine = seen.get(key);
    if (firstLine !== undefined) {
      errors.push({ line: row.line, message: `"${parsed.data.word}" is already on line ${firstLine}` });
      continue;
    }
    seen.set(key, row.line);
    words.push(parsed.data);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, words };
}
