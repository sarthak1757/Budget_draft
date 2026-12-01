import { seedItemSchema } from "../../schemas";
import type { z } from "zod";

// CSV import and export for the admin page. One row per item:
//   name,price,rating,tag,emoji
// Every row is checked with the same zod schema as the seed files, so an
// imported item is always a valid seed item.

export const ITEM_CSV_COLUMNS = ["name", "price", "rating", "tag", "emoji"] as const;
export const ITEM_CSV_MAX_ROWS = 500;

export type CsvItem = z.infer<typeof seedItemSchema>;

export interface CsvLineError {
  line: number; // 1-based line in the file, header included
  message: string;
}

export type ItemCsvResult = { ok: true; items: CsvItem[] } | { ok: false; errors: CsvLineError[] };

// ---- Generic CSV (RFC 4180: quotes, "" inside quotes, commas and line breaks in quoted cells) ----

// Rows with the line each one starts on.
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  const input = text.startsWith("﻿") ? text.slice(1) : text; // Excel's byte order mark

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        if (char === "\n") line++;
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === "") {
      inQuotes = true;
    } else if (char === ",") {
      cells.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      cells.push(cell);
      rows.push({ line: rowLine, cells });
      cells = [];
      cell = "";
      line++;
      rowLine = line;
    } else {
      cell += char;
    }
  }
  if (cell !== "" || cells.length > 0) {
    cells.push(cell);
    rows.push({ line: rowLine, cells });
  }
  // Blank lines are skipped.
  return rows.filter((row) => row.cells.some((value) => value.trim() !== ""));
}

// A spreadsheet runs a cell that starts with = + - @ as a formula. Exported
// text cells get a leading ' so opening the file can't run anything.
const FORMULA_START = /^[=+\-@\t\r]/;

function escapeCell(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && FORMULA_START.test(text)) {
    text = `'${text}`;
  }
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((row) => row.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}

// ---- Items ----

export function itemsToCsv(items: { name: string; price: number; rating: number; tag: string; emoji?: string | undefined }[]): string {
  return toCsv([[...ITEM_CSV_COLUMNS], ...items.map((item) => [item.name, item.price, item.rating, item.tag, item.emoji ?? ""])]);
}

// Undo escapeCell's ' guard, so an exported file imports back unchanged.
function unguard(value: string): string {
  return value.startsWith("'") && FORMULA_START.test(value.slice(1)) ? value.slice(1) : value;
}

function toNumber(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value.trim());
}

// Checks a whole file. Any problem on any line means nothing is imported,
// and every problem is listed with its line number.
export function parseItemsCsv(text: string, roles: string[] = []): ItemCsvResult {
  const rows = parseCsv(text);
  const errors: CsvLineError[] = [];
  const header = rows[0];
  if (header === undefined) {
    return { ok: false, errors: [{ line: 1, message: "The file is empty" }] };
  }
  const names = header.cells.map((cell) => cell.trim().toLowerCase());
  const index: Record<string, number> = {};
  for (const column of ITEM_CSV_COLUMNS) {
    index[column] = names.indexOf(column);
  }
  const missing = ITEM_CSV_COLUMNS.filter((column) => column !== "emoji" && index[column] === -1);
  if (missing.length > 0) {
    return { ok: false, errors: [{ line: header.line, message: `The first line must name the columns: missing ${missing.join(", ")}` }] };
  }
  const body = rows.slice(1);
  if (body.length === 0) {
    return { ok: false, errors: [{ line: header.line, message: "No items under the header" }] };
  }
  if (body.length > ITEM_CSV_MAX_ROWS) {
    return { ok: false, errors: [{ line: header.line, message: `At most ${ITEM_CSV_MAX_ROWS} items per file` }] };
  }

  const items: CsvItem[] = [];
  const seen = new Map<string, number>();
  for (const row of body) {
    const cell = (column: (typeof ITEM_CSV_COLUMNS)[number]): string => {
      const at = index[column] ?? -1;
      return at === -1 ? "" : unguard(row.cells[at] ?? "");
    };
    const emoji = cell("emoji").trim();
    const parsed = seedItemSchema.safeParse({
      name: cell("name"),
      price: toNumber(cell("price")),
      rating: toNumber(cell("rating")),
      tag: cell("tag"),
      ...(emoji === "" ? {} : { emoji }),
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({ line: row.line, message: `${issue.path.join(".") || "row"}: ${issue.message}` });
      }
      continue;
    }
    const item = parsed.data;
    if (roles.length > 0 && !roles.includes(item.tag)) {
      errors.push({ line: row.line, message: `tag: "${item.tag}" must be one of: ${roles.join(", ")}` });
      continue;
    }
    const key = item.name.toLowerCase();
    const firstLine = seen.get(key);
    if (firstLine !== undefined) {
      errors.push({ line: row.line, message: `"${item.name}" is already on line ${firstLine}` });
      continue;
    }
    seen.set(key, row.line);
    items.push(item);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, items };
}
