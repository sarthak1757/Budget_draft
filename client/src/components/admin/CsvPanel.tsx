import { useRef, useState, type ChangeEvent } from "react";
import { ITEM_CSV_COLUMNS, type CsvLineError } from "@budget-draft/shared";
import { adminApi } from "../../lib/adminApi";
import { ApiRequestError } from "../../lib/api";
import { Label, UrgentNote } from "../brand/primitives";
import { Button, Card, CardTitle } from "../ui";

// Export a category's items as CSV, or import a CSV (from a file or pasted).
// The server checks every line with the seed schema; one bad line and nothing is saved.
export function CsvPanel({ slug, onImported }: { slug: string; onImported: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lineErrors, setLineErrors] = useState<CsvLineError[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  async function exportCsv() {
    setError(null);
    try {
      const csv = await adminApi.exportItems(slug);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${slug}-items.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Export failed");
    }
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      setText(await file.text());
      setMessage(null);
      setLineErrors([]);
    }
    event.target.value = ""; // picking the same file again still fires
  }

  async function importCsv() {
    setBusy(true);
    setMessage(null);
    setError(null);
    setLineErrors([]);
    try {
      const result = await adminApi.importItems(slug, text);
      setMessage(`Imported: ${result.added} added, ${result.updated} updated.`);
      setText("");
      onImported();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "Import failed");
      if (importError instanceof ApiRequestError) {
        setLineErrors(importError.lineErrors);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="grid gap-4">
      <CardTitle>CSV</CardTitle>
      <p className="text-sm text-mist">
        Columns: <span className="font-mono text-ivory">{ITEM_CSV_COLUMNS.join(",")}</span> (emoji is optional). Items are matched by name:
        existing ones are updated, new ones added.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void exportCsv()}>
          Export CSV
        </Button>
        <Button variant="secondary" onClick={() => fileInput.current?.click()}>
          Choose a file…
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => void readFile(event)}
        />
      </div>
      <label className="grid gap-2">
        <Label>CSV to import</Label>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={6}
          spellCheck={false}
          placeholder={"name,price,rating,tag,emoji\nChess,9,95,Strategy,♟️"}
          className="rounded-2xl border border-mist/40 bg-transparent px-3 py-2 font-mono text-sm text-ivory outline-none placeholder:text-mist/50 focus:border-ivory"
        />
      </label>
      <Button onClick={() => void importCsv()} disabled={busy || text.trim() === ""}>
        {busy ? "Importing…" : "Import"}
      </Button>
      {message !== null && (
        <p role="status" className="text-ivory">
          {message}
        </p>
      )}
      {error !== null && (
        <div role="alert" className="grid gap-2">
          <UrgentNote>{error}</UrgentNote>
          {lineErrors.length > 0 && (
            <ul className="grid gap-1 text-sm text-mist">
              {lineErrors.slice(0, 30).map((lineError, index) => (
                <li key={index}>
                  <span className="text-ivory">Line {lineError.line}:</span> {lineError.message}
                </li>
              ))}
              {lineErrors.length > 30 && <li>…and {lineErrors.length - 30} more</li>}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
