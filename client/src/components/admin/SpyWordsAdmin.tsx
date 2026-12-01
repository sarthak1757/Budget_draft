import { useCallback, useEffect, useState } from "react";
import {
  MIN_WORDS_PER_CATEGORY,
  SPY_WORD_CSV_COLUMNS,
  type SpyAdminCategory,
  type SpyAdminWord,
  type SpyWordPayload,
} from "@budget-draft/shared";
import { adminApi } from "../../lib/adminApi";
import { Label } from "../brand/primitives";
import { Button, Card, CardTitle, ErrorBox, Spinner } from "../ui";
import { CsvPanel } from "./CsvPanel";
import { SpyWordForm } from "./SpyWordForm";

// The admin page's Spy section: the 14 fixed categories, and each one's words.
export function SpyWordsAdmin({ onAuthError }: { onAuthError: () => void }) {
  const [categories, setCategories] = useState<SpyAdminCategory[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    setLoadError(null);
    try {
      setCategories(await adminApi.listSpyCategories());
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't load categories";
      if (message === "Wrong admin password") {
        onAuthError();
        return;
      }
      setLoadError(message);
    }
  }, [onAuthError]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  if (loadError !== null) {
    return <ErrorBox message={loadError} onRetry={() => void loadCategories()} />;
  }
  if (categories === null) {
    return <Spinner label="Loading categories…" />;
  }
  const selected = categories.find((category) => category.slug === selectedSlug);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <Card className="grid content-start gap-4">
        <CardTitle>Spy categories</CardTitle>
        <ul className="grid">
          {categories.map((category) => (
            <li key={category.slug}>
              <button
                type="button"
                onClick={() => setSelectedSlug(category.slug)}
                className={`flex w-full items-center gap-3 border-t border-mist/15 px-2 py-3 text-left transition hover:bg-ink-hover/40 ${category.slug === selectedSlug ? "bg-ink" : ""}`}
              >
                <span aria-hidden>{category.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="display-serif block truncate text-xl text-ivory">{category.name}</span>
                  <span className="block truncate text-xs text-mist" lang="hi">
                    {category.nameHi}
                  </span>
                </span>
                <Label className={category.wordCount < MIN_WORDS_PER_CATEGORY ? "text-gold" : "text-mist/80"}>{category.wordCount}</Label>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <section className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
        {!selected && <p className="text-mist">Pick a category to edit its words.</p>}
        {selected && (
          <>
            <Card className="grid gap-1">
              <h2 className="display-serif text-4xl text-ivory">
                {selected.emoji} {selected.name}
              </h2>
              <p className="text-sm text-mist" lang="hi">
                {selected.nameHi}
              </p>
              {selected.wordCount < MIN_WORDS_PER_CATEGORY && (
                <p className="text-sm text-gold">Fewer than {MIN_WORDS_PER_CATEGORY} words: games still work, but words repeat sooner.</p>
              )}
            </Card>
            <SpyWordsEditor key={selected.slug} slug={selected.slug} onWordsChanged={() => void loadCategories()} />
          </>
        )}
      </section>
    </div>
  );
}

function SpyWordsEditor({ slug, onWordsChanged }: { slug: string; onWordsChanged: () => void }) {
  const [words, setWords] = useState<SpyAdminWord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const loadWords = useCallback(async () => {
    setError(null);
    try {
      setWords(await adminApi.listSpyWords(slug));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Couldn't load words");
    }
  }, [slug]);

  useEffect(() => {
    void loadWords();
  }, [loadWords]);

  async function createWord(values: SpyWordPayload) {
    await adminApi.createSpyWord(slug, values);
    await loadWords();
    onWordsChanged();
  }

  async function updateWord(id: string, values: SpyWordPayload) {
    await adminApi.updateSpyWord(id, values);
    setEditingId(null);
    await loadWords();
  }

  async function deleteWord(word: SpyAdminWord) {
    if (!window.confirm(`Delete "${word.word}"?`)) {
      return;
    }
    try {
      await adminApi.deleteSpyWord(word.id);
      await loadWords();
      onWordsChanged();
    } catch (requestError) {
      window.alert(requestError instanceof Error ? requestError.message : "Couldn't delete");
    }
  }

  const needle = filter.trim().toLowerCase();
  const shown =
    words?.filter((entry) => needle === "" || [entry.word, ...entry.similar].some((word) => word.toLowerCase().includes(needle))) ?? null;

  return (
    <>
      <Card className="grid gap-4">
        <CardTitle>Add word</CardTitle>
        <SpyWordForm onSave={createWord} />
      </Card>
      <CsvPanel
        fileName={`spy-${slug}-words.csv`}
        help={
          <>
            Columns: <span className="font-mono text-ivory">{SPY_WORD_CSV_COLUMNS.join(",")}</span>, with similar words separated by{" "}
            <span className="font-mono text-ivory">|</span>. Words are matched by name: existing ones get the new similar words, new ones
            are added.
          </>
        }
        placeholder={"word,similar\nMango,Papaya|Peach|Apricot"}
        exportCsv={() => adminApi.exportSpyWords(slug)}
        importCsv={(csv) => adminApi.importSpyWords(slug, csv)}
        onImported={() => {
          void loadWords();
          onWordsChanged();
        }}
      />
      <Card className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle>Words {words && `(${words.length})`}</CardTitle>
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter…"
            aria-label="Filter words"
            className="ml-auto w-40 rounded-full border border-mist/40 bg-transparent px-3 py-1 text-sm text-ivory outline-none placeholder:text-mist/50 focus:border-ivory"
          />
        </div>
        {error && <ErrorBox message={error} onRetry={() => void loadWords()} />}
        {!error && words === null && <Spinner />}
        {words && words.length === 0 && <p className="text-sm text-mist">No words yet.</p>}
        {shown && shown.length > 0 && (
          <ul>
            {shown.map((entry) => (
              <li key={entry.id} className="border-t border-mist/15 py-3 last:border-b">
                {editingId === entry.id ? (
                  <SpyWordForm initial={entry} onSave={(values) => updateWord(entry.id, values)} onCancel={() => setEditingId(null)} />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="display-serif min-w-0 flex-1 truncate text-xl text-ivory">{entry.word}</span>
                    <span className="order-last w-full truncate text-sm text-mist sm:order-none sm:w-auto sm:max-w-[50%]">
                      {entry.similar.join(", ")}
                    </span>
                    <Button variant="ghost" className="px-3 py-1 text-sm" onClick={() => setEditingId(entry.id)}>
                      Edit
                    </Button>
                    <Button variant="ghost" className="px-3 py-1 text-sm" onClick={() => void deleteWord(entry)}>
                      Delete
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
