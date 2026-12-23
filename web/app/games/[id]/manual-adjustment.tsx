import { Lock, SlidersHorizontal } from "lucide-react";

// Apply adjustment (F-13, M10; Game Detail boards): a way to tell the model about news its stats
// can't see, like an injury. It isn't built, so it is drawn disabled with "Coming later" and does
// nothing: the fields and the button are disabled (so nothing in it takes focus) and the group
// around them says `aria-disabled`. The boards' preview of the adjusted line is left out: it would be the UI doing
// model math.

const FIELD =
  "min-h-11 rounded-md border border-dashed border-input bg-transparent px-3 text-label text-muted-foreground disabled:cursor-not-allowed";

export function ManualAdjustment({ home, away }: { home: string; away: string }) {
  return (
    <section
      aria-labelledby="manual-adjustment"
      data-slot="manual-adjustment"
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-dashed bg-card px-4 pt-3.5 pb-4 opacity-80"
    >
      <div className="flex flex-wrap items-center gap-2">
        <SlidersHorizontal aria-hidden className="size-4 text-muted-foreground" />
        <h2 id="manual-adjustment" className="text-body font-semibold">
          Apply adjustment
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-caption text-muted-foreground">
          <Lock aria-hidden className="size-3" />
          Coming later
        </span>
      </div>
      <div
        role="group"
        aria-label="Adjustment, not available yet"
        aria-disabled="true"
        className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1.4fr)_auto]"
      >
        <label className="flex flex-col gap-1 text-caption text-muted-foreground">
          Team
          <select aria-label="Team to adjust" disabled aria-disabled="true" tabIndex={-1} className={FIELD} defaultValue="away">
            <option value="away">{away}</option>
            <option value="home">{home}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-caption text-muted-foreground">
          Points
          <input aria-label="Points to adjust" disabled aria-disabled="true" tabIndex={-1} className={FIELD} defaultValue="−4" />
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-caption text-muted-foreground md:col-span-1">
          Reason
          <input aria-label="Reason for adjustment" disabled aria-disabled="true" tabIndex={-1} className={FIELD} defaultValue="QB out" />
        </label>
        <button
          type="button"
          aria-label="Apply adjustment"
          disabled
          aria-disabled="true"
          tabIndex={-1}
          className="col-span-2 min-h-11 min-w-11 self-end rounded-md border border-dashed border-input px-4 text-label text-muted-foreground disabled:cursor-not-allowed md:col-span-1"
        >
          Apply
        </button>
      </div>
      <p className="text-caption text-muted-foreground text-pretty">
        For news the stats can&apos;t see yet, like injuries or suspensions. Example values. Your pick keeps the line it
        was made at.
      </p>
    </section>
  );
}
