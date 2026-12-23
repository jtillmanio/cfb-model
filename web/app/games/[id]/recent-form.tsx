import { Check, Minus, X } from "lucide-react";

import type { FormMark, FormRow, FormView } from "@/lib/game";
import { cn } from "@/lib/utils";

// Recent form vs the spread (S-03; Game Detail boards, TASK-094): one row per team, its last
// results against the closing line oldest to newest, each a mark with its week under it, then the
// season's ATS record. The shape and the accessible name carry the result, never colour alone.

const MARKS = {
  covered: { Icon: Check, ink: "border-pos text-pos", word: "covered" },
  missed: { Icon: X, ink: "border-neg text-neg", word: "didn't cover" },
  push: { Icon: Minus, ink: "border-push text-push", word: "push" },
} as const;

function Mark({ mark }: { mark: FormMark }) {
  const { Icon, ink } = MARKS[mark.result];
  return (
    <span
      role="img"
      aria-label={mark.label}
      title={mark.label}
      data-result={mark.result}
      className="flex w-8 flex-col items-center gap-0.5"
    >
      <span className={cn("flex h-6.5 w-7.5 items-center justify-center rounded-sm border", ink)}>
        <Icon aria-hidden className="size-3.5" />
      </span>
      <span className="text-caption whitespace-nowrap text-muted-foreground">{mark.week}</span>
    </span>
  );
}

function Row({ row }: { row: FormRow }) {
  return (
    <div data-slot="form-row" className="flex min-h-12 items-center gap-2 md:gap-3">
      <span className="flex w-14 shrink-0 items-center gap-1.5 text-label font-semibold md:w-28 lg:w-24">
        <span
          aria-hidden
          className={cn("size-3 shrink-0 rounded-full ring-1 ring-border", !row.color && "bg-muted")}
          style={row.color ? { backgroundColor: row.color } : undefined}
        />
        <span className="truncate md:hidden">{row.abbr}</span>
        <span className="hidden truncate md:inline">{row.school}</span>
      </span>
      {row.marks.length === 0 ? (
        <span className="text-label text-muted-foreground">No games against the spread yet</span>
      ) : (
        <>
          <span className="flex gap-1">
            {row.marks.map((mark, i) => (
              <Mark key={i} mark={mark} />
            ))}
          </span>
          <span data-slot="form-record" className="ml-auto text-label whitespace-nowrap">
            <b className="font-semibold">{row.record}</b> <span className="text-muted-foreground">ATS</span>
          </span>
        </>
      )}
    </div>
  );
}

export function RecentForm({ view }: { view: FormView }) {
  return (
    <section
      aria-labelledby="recent-form"
      data-slot="recent-form"
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <div className="flex flex-col">
        <h2 id="recent-form" className="text-body font-semibold">
          Recent form vs the spread
        </h2>
        <span className="text-caption text-muted-foreground">Last 5 games, oldest → newest</span>
      </div>
      <div className="flex flex-col gap-2">
        {view.rows.map((row) => (
          <Row key={row.side} row={row} />
        ))}
        <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-caption text-muted-foreground">
          {Object.values(MARKS).map(({ Icon, ink, word }) => (
            <li key={word} className="flex items-center gap-1">
              <Icon aria-hidden className={cn("size-3", ink)} />
              {word}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-label text-pretty">
        {view.summary && `${view.summary} `}A tiny sample, and ATS records aren&apos;t a model input. They&apos;re here
        for context only.
      </p>
      <p className="text-caption text-pretty text-muted-foreground">
        Against the closing consensus line. A game with no line isn&apos;t counted.
      </p>
    </section>
  );
}
