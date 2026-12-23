import { TierBadge } from "@/components/tier-badge";
import { formatCount } from "@/lib/format";
import type { BreakdownRow, BreakdownTable, Breakdowns } from "@/lib/performance";
import type { Tone } from "@/lib/slate";
import { cn } from "@/lib/utils";

// The breakdowns (F-09, F-37; Performance boards): live record by tier, week, conference and
// favorite/underdog, each row's W-L-P, win % and units as the response gives them, plus a bar for
// the win % against break-even. A table from 768 up and cards below (D-087). Both are drawn on
// the server from the same rows, so the page keeps one API call and no client state.

const TONE: Record<Tone, string> = {
  ink: "text-foreground",
  muted: "text-muted-foreground",
  pos: "text-pos",
  neg: "text-neg",
};

/** The win % against break-even: a bar from a centre tick, right and blue above it, left and orange below. */
function VsBreakEven({ row }: { row: BreakdownRow }) {
  const { share, tone, text } = row.vsBreakEven;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="relative block h-2 w-14 shrink-0">
        <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
        {share > 0 && (
          <span
            data-bar={tone}
            className={cn("absolute inset-y-0.5 rounded-xs", tone === "neg" ? "right-1/2 bg-neg" : "left-1/2 bg-chart-1")}
            style={{ width: `${(share * 50).toFixed(1)}%` }}
          />
        )}
      </span>
      <span className={cn("w-10 text-right text-label", tone === "neg" ? "text-neg" : tone === "pos" ? "text-pos" : "text-muted-foreground")}>
        {text}
      </span>
    </span>
  );
}

function Label({ row }: { row: BreakdownRow }) {
  return row.tier === null ? (
    <span className="font-medium">{row.label}</span>
  ) : (
    <span className="inline-flex items-center gap-2 font-medium">
      <TierBadge tier={row.tier} />
      <span className="flex flex-col">
        Tier {row.tier}
        {row.threshold !== null && (
          <span data-cell="threshold" className="text-caption font-normal whitespace-nowrap text-muted-foreground">
            {row.threshold}
          </span>
        )}
      </span>
    </span>
  );
}

/** The dashed label every backtest figure carries, so it never reads as a live one (D-071). */
function BacktestLabel() {
  return <span className="rounded-sm border border-dashed border-input px-1 text-caption font-semibold tracking-wide">BACKTEST</span>;
}

function Table({ table, picks }: { table: BreakdownTable; picks: boolean }) {
  return (
    <section
      aria-label={table.title}
      data-slot="breakdown"
      data-breakdown={table.head.toLowerCase()}
      className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <h3 className="text-body font-semibold">{table.title}</h3>
      {table.rows.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-6 text-center text-label text-muted-foreground">
          No picks in this split yet.
        </p>
      ) : (
        <>
          <table className="hidden w-full text-label md:table">
            <thead>
              <tr className="border-b text-left text-caption text-muted-foreground">
                <th scope="col" className="py-2 font-medium">
                  {table.head}
                </th>
                {picks && (
                  <th scope="col" className="py-2 text-right font-medium">
                    Picks
                  </th>
                )}
                <th scope="col" className="py-2 text-right font-medium">
                  Record
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Win %
                </th>
                <th scope="col" className="py-2 pl-3 font-medium">
                  vs break-even
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Units
                </th>
                {table.backtest && (
                  <th scope="col" className="py-2 pl-3 text-right font-medium">
                    <BacktestLabel />
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.key} data-row={row.key} className="border-b last:border-b-0">
                  <th scope="row" className="py-2.5 text-left font-normal">
                    <Label row={row} />
                  </th>
                  {picks && <td className="py-2.5 text-right text-muted-foreground">{formatCount(row.picks)}</td>}
                  <td data-cell="record" className="py-2.5 text-right font-medium">
                    {row.record}
                  </td>
                  <td data-cell="win-pct" className="py-2.5 text-right font-medium">
                    {row.winPct}
                  </td>
                  <td className="py-2.5 pl-3">
                    <VsBreakEven row={row} />
                  </td>
                  <td data-cell="units" className={cn("py-2.5 text-right font-semibold", TONE[row.units.tone === "muted" ? "ink" : row.units.tone])}>
                    {row.units.text}
                  </td>
                  {table.backtest && (
                    <td data-cell="backtest" className="py-2.5 pl-3 text-right whitespace-nowrap text-muted-foreground">
                      {row.backtest}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="flex flex-col gap-2 md:hidden">
            {table.rows.map((row) => (
              <li key={row.key} data-card={row.key} className="flex flex-col gap-1.5 rounded-md border bg-background p-3">
                <span className="flex items-center justify-between gap-3">
                  <Label row={row} />
                  <span className={cn("text-body font-semibold", TONE[row.units.tone === "muted" ? "ink" : row.units.tone])}>
                    {row.units.text}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-muted-foreground">
                  <span>
                    <b className="font-semibold text-foreground">{row.record}</b>
                  </span>
                  <span>
                    <b className="font-semibold text-foreground">{row.winPct}</b> win
                  </span>
                  {picks && <span>{formatCount(row.picks)} picks</span>}
                </span>
                <VsBreakEven row={row} />
                {table.backtest && (
                  <span data-cell="backtest" className="flex items-center gap-2 text-label text-muted-foreground">
                    <BacktestLabel /> {row.backtest}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {table.note && <p className="text-caption text-pretty text-muted-foreground">{table.note}</p>}
    </section>
  );
}

export function BreakdownTables({ tables, scope }: { tables: Breakdowns; scope: string }) {
  return (
    <section aria-labelledby="breakdowns-title" data-slot="breakdowns" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="breakdowns-title" className="text-panel font-semibold">
          Breakdowns · live {scope}
        </h2>
        <span className="text-caption text-pretty text-muted-foreground">{tables.caption}</span>
      </div>
      <div className="grid gap-4 wide:grid-cols-2 wide:items-start">
        <Table table={tables.tiers} picks={false} />
        <Table table={tables.weeks} picks />
        <Table table={tables.conferences} picks />
        <Table table={tables.sides} picks />
      </div>
    </section>
  );
}
