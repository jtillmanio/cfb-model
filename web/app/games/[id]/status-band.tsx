import { CoverPercent } from "@/components/cover-percent";
import type { BandFact, BandView } from "@/lib/game";
import { cn } from "@/lib/utils";

// The status band (GameStatusBand, Components board "Added in pass 2026-10-07"; Game Detail States;
// Pass C1 C3a/b/e/f): between the header and The Number on a live or final game. The score with
// the clock, the pick's state as a glyph and words (… Covering, ✓ Covered), then the closing line,
// CLV and the pregame cover or the units. A live pick is never "lost" (F-32).

const TONE: Record<BandFact["tone"] | "muted", string> = {
  ink: "text-foreground",
  pos: "text-pos",
  neg: "text-neg",
  push: "text-push",
  muted: "text-muted-foreground",
};

export function StatusBand({ band, calibrated }: { band: BandView; calibrated: boolean }) {
  const live = band.kind === "live";
  const { result } = band;
  return (
    <section
      data-slot="status-band"
      data-kind={band.kind}
      aria-label={live ? "Live" : "Final"}
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 lg:flex-row lg:items-center lg:gap-6",
        live ? "border-live" : "border-border",
      )}
    >
      <div className="flex flex-col gap-0.5">
        <span
          data-slot="band-tag"
          className={cn(
            "inline-flex items-center gap-1.5 text-caption font-semibold tracking-wider",
            live ? "text-live" : "text-muted-foreground",
          )}
        >
          {live && <span aria-hidden className="size-1.5 rounded-full bg-live" />}
          {band.tag}
        </span>
        <span data-slot="band-score" className="font-mono text-body font-semibold">
          {band.score}
        </span>
      </div>

      <div className="flex min-w-0 items-start gap-2.5 lg:flex-1">
        {result.glyph !== null && (
          <span
            data-slot="band-glyph"
            aria-hidden
            className={cn(
              "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-label font-bold",
              live ? "border border-input text-foreground" : result.tone === "pos" ? "bg-pos text-background" : result.tone === "neg" ? "bg-neg text-background" : "bg-push text-background",
            )}
          >
            {result.glyph}
          </span>
        )}
        <span className="flex min-w-0 flex-col">
          <span data-slot="band-result" className={cn("text-label font-semibold", TONE[result.tone])}>
            {result.title}
          </span>
          <span className="text-caption text-pretty text-muted-foreground">{result.sub}</span>
        </span>
      </div>

      <dl className="flex flex-wrap gap-x-5 gap-y-1.5">
        {band.facts.map((fact) => (
          <div key={fact.label} className="flex flex-col">
            <dt className="text-caption text-muted-foreground">{fact.label}</dt>
            <dd data-fact={fact.label} className={cn("text-label font-semibold", TONE[fact.tone])}>
              {fact.cover ? <CoverPercent text={fact.value} calibrated={calibrated} /> : fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
