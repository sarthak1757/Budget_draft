import type { BestValueStat, Category, CategoryStat, GameStats, ItemStat } from "@budget-draft/shared";
import { STATS_MIN_PICKS } from "@budget-draft/shared";
import { ArrowLink, Label } from "../components/brand/primitives";
import { Card, CardTitle, ErrorBox, PageShell, Spinner } from "../components/ui";
import { apiRequest } from "../lib/api";
import { fetchCategories } from "../lib/categories";
import { useAsync } from "../lib/useAsync";
import { categoryLabel } from "./MyGamesPage";
import { BD } from "../lib/routes";

async function loadStats(): Promise<{ stats: GameStats; categories: Category[] }> {
  const [stats, categories] = await Promise.all([apiRequest<GameStats>("/api/stats"), fetchCategories().catch(() => [])]);
  return { stats, categories };
}

// What people actually pick in ranked online games.
export function StatsPage() {
  const data = useAsync(loadStats, []);

  return (
    <PageShell title="Stats" backTo={BD}>
      <p className="mb-8 max-w-2xl text-mist">
        From ranked online games only (custom lists don't count). Prices are what was really paid, after auctions and discounts.
      </p>
      {data.status === "loading" && <Spinner label="Crunching the numbers…" />}
      {data.status === "error" && <ErrorBox message={data.message} onRetry={data.retry} />}
      {data.status === "ready" && data.data.stats.gamesCounted === 0 && (
        <div className="grid justify-items-start gap-5 border-y border-mist/15 py-10">
          <p className="display-serif text-5xl text-ivory">No online games yet.</p>
          <ArrowLink to={`${BD}/new/online`}>Start an online room</ArrowLink>
        </div>
      )}
      {data.status === "ready" && data.data.stats.gamesCounted > 0 && (
        <StatsBoard stats={data.data.stats} categories={data.data.categories} />
      )}
    </PageShell>
  );
}

function StatsBoard({ stats, categories }: { stats: GameStats; categories: Category[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Label className="lg:col-span-2">
        {stats.gamesCounted} {stats.gamesCounted === 1 ? "game" : "games"} counted
      </Label>
      <Card className="grid content-start gap-4">
        <CardTitle>Most bought</CardTitle>
        <ItemTable items={stats.mostBought} categories={categories} />
      </Card>
      <Card className="grid content-start gap-4">
        <CardTitle>Best value picks</CardTitle>
        <p className="text-sm text-mist">Most rating per dollar paid, for items bought at least {STATS_MIN_PICKS} times.</p>
        {stats.bestValue.length === 0 ? (
          <p className="text-mist">Not enough games yet.</p>
        ) : (
          <ItemTable items={stats.bestValue} categories={categories} showValue />
        )}
      </Card>
      <Card className="grid content-start gap-4 lg:col-span-2">
        <CardTitle>Most popular categories</CardTitle>
        <CategoryBars rows={stats.popularCategories} categories={categories} />
      </Card>
    </div>
  );
}

function ItemTable({
  items,
  categories,
  showValue = false,
}: {
  items: (ItemStat | BestValueStat)[];
  categories: Category[];
  showValue?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[18rem] text-left">
        <thead>
          <tr className="border-b border-mist/15">
            <th scope="col" className="py-2 pr-3 font-normal">
              <Label>Item</Label>
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal">
              <Label>Bought</Label>
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal">
              <Label>Avg paid</Label>
            </th>
            <th scope="col" className="py-2 pl-2 text-right font-normal">
              <Label>{showValue ? "Per $" : "Rating"}</Label>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={`${item.categorySlug}:${item.name}`} className="border-b border-mist/15">
              <td className="py-3 pr-3">
                <span className="display-serif block text-xl text-ivory">{item.name}</span>
                <Label className="text-mist/80">{categoryLabel(item.categorySlug, categories)}</Label>
              </td>
              <td className="px-2 py-3 text-right text-mist tabular-nums">{item.timesBought}×</td>
              <td className="px-2 py-3 text-right text-ivory tabular-nums">${item.averagePrice.toFixed(1)}</td>
              <td className="display-serif py-3 pl-2 text-right text-2xl text-ivory tabular-nums">
                {"ratingPerDollar" in item ? item.ratingPerDollar.toFixed(1) : item.averageRating.toFixed(0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CategoryBars({ rows, categories }: { rows: CategoryStat[]; categories: Category[] }) {
  const most = rows[0]?.games ?? 1;
  return (
    <ol className="grid gap-3">
      {rows.map((row) => (
        <li key={row.categorySlug} className="grid gap-1.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-ivory">{categoryLabel(row.categorySlug, categories)}</span>
            <span className="text-mist tabular-nums">
              {row.games} {row.games === 1 ? "game" : "games"}
            </span>
          </span>
          <span className="h-[3px] bg-mist/15" aria-hidden>
            <span className="block h-full bg-gold" style={{ width: `${(row.games / most) * 100}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}
