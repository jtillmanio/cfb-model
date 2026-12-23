"use client";

import { Check, History, SlidersHorizontal, X } from "lucide-react";
import type { ReactNode } from "react";

import { Toggle } from "@/components/ui/toggle";
import { activeFilters, type Conferences, type Filters, NO_FILTERS, OTHER_CONFERENCE } from "@/lib/picks";
import { cn } from "@/lib/utils";

// Picks' filters (S-07, AC-3): tier, conference, favorite/underdog and home/away. One state
// (`Filters`, held by filters-state.tsx and shared by the Week and Past weeks tabs) drives both
// drawings, as the boards draw them:
//   768 and up   the chips and segmented controls in a row above the list
//   below 768    one Filters button, with the count of filters on, opening a bottom sheet
//                (`Picks Mobile.dc.html` `sheet`), an HTML popover like the week picker's
// Every target on a phone is at least 44px.

export const FILTER_SHEET_ID = "picks-filters-sheet";

type Props = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  conferences: Conferences;
  /** Picks the filters leave, for the sheet's "Show N picks". */
  shown: number;
  /** The list's order, printed at the end of the row. */
  sort: string;
};

/** In place of a list the filters leave empty. */
export function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div
      data-slot="no-match"
      className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-12 text-center md:rounded-none md:border-0"
    >
      <History aria-hidden className="size-5 text-muted-foreground" />
      <span className="text-panel font-semibold">No picks match these filters</span>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex h-11 min-w-11 items-center rounded-md border border-input px-3 text-label font-medium hover:bg-accent"
      >
        Clear filters
      </button>
    </div>
  );
}

function Chips<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T | "all";
  options: { value: T | "all"; label: ReactNode }[];
  onPick: (value: T | "all") => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <Toggle
            key={option.value}
            variant="chip"
            // 44px at every width (AC-6), over the chip's own h-8 / max-md:h-11.
            className="h-11 min-w-11"
            pressed={pressed}
            // A pressed chip pressed again goes back to All.
            onPressedChange={() => onPick(pressed ? "all" : option.value)}
          >
            {pressed ? <Check aria-hidden className="size-3.5" /> : null}
            {option.label}
          </Toggle>
        );
      })}
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T | "all";
  options: { value: T | "all"; label: string }[];
  onPick: (value: T | "all") => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-input">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onPick(option.value)}
          className={cn(
            "inline-flex h-11 min-w-11 items-center justify-center px-3.5 text-label font-medium max-md:flex-1",
            "not-first:border-l not-first:border-input",
            option.value === value ? "bg-accent font-semibold" : "text-muted-foreground hover:bg-accent",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The four controls. Inline in a row from 768; stacked, with their titles, in the sheet. */
function Controls({ filters, onChange, conferences, stacked }: Omit<Props, "shown" | "sort"> & { stacked: boolean }) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const title = (text: string) =>
    stacked ? <h3 className="text-caption font-semibold text-muted-foreground">{text}</h3> : null;
  const conferenceOptions = [
    { value: "all", label: "All" },
    ...conferences.named.map((name) => ({ value: name, label: name })),
    ...(conferences.other ? [{ value: OTHER_CONFERENCE, label: OTHER_CONFERENCE }] : []),
  ];
  return (
    <>
      <div className={cn("flex gap-2", stacked ? "flex-col" : "items-center")}>
        {stacked ? title("Tier") : <span className="text-label text-muted-foreground">Tier</span>}
        <Chips
          label="Tier"
          value={filters.tier}
          onPick={(tier) => set({ tier })}
          options={[
            { value: "all", label: "All" },
            { value: "A", label: "A" },
            { value: "B", label: "B" },
            { value: "C", label: "C" },
          ]}
        />
      </div>
      <div className={cn("flex gap-2", stacked ? "flex-col" : "items-center")}>
        {stacked ? title("Conference") : <span className="text-label text-muted-foreground">Conference</span>}
        <Chips
          label="Conference"
          value={filters.conference}
          onPick={(conference) => set({ conference })}
          options={conferenceOptions}
        />
      </div>
      <div className={cn("flex gap-2", stacked ? "flex-col" : "items-center")}>
        {title("Favorite / underdog")}
        <Segmented
          label="Favorite or underdog"
          value={filters.side}
          onPick={(side) => set({ side })}
          options={[
            { value: "all", label: "All" },
            { value: "fav", label: "Fav" },
            { value: "dog", label: "Dog" },
          ]}
        />
      </div>
      <div className={cn("flex gap-2", stacked ? "flex-col" : "items-center")}>
        {title("Home / away")}
        <Segmented
          label="Home or away"
          value={filters.venue}
          onPick={(venue) => set({ venue })}
          options={[
            { value: "all", label: "All" },
            { value: "home", label: "Home" },
            { value: "away", label: "Away" },
          ]}
        />
      </div>
    </>
  );
}

export function PicksFilters({ filters, onChange, conferences, shown, sort }: Props) {
  const count = activeFilters(filters);
  return (
    <div data-slot="picks-filters">
      {/* 768 and up: the row. */}
      <div className="hidden flex-wrap items-center gap-x-4 gap-y-2 md:flex">
        <Controls filters={filters} onChange={onChange} conferences={conferences} stacked={false} />
        {count > 0 ? (
          <button
            type="button"
            onClick={() => onChange(NO_FILTERS)}
            className="inline-flex h-11 min-w-11 items-center justify-center rounded-md px-2.5 text-label font-medium text-muted-foreground hover:bg-accent"
          >
            Clear
          </button>
        ) : null}
        <span className="ml-auto text-caption text-muted-foreground">{sort}</span>
      </div>

      {/* Below 768: one button with the count, and the sheet. */}
      <button
        type="button"
        popoverTarget={FILTER_SHEET_ID}
        aria-label={count > 0 ? `Filters, ${count} on` : "Filters"}
        className="inline-flex h-11 items-center gap-2 rounded-full border border-input px-4 text-label font-medium hover:bg-accent md:hidden"
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        Filters
        {count > 0 ? (
          <span
            data-slot="filter-count"
            className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-caption font-semibold text-primary-foreground"
          >
            {count}
          </span>
        ) : null}
      </button>
      <div
        id={FILTER_SHEET_ID}
        popover="auto"
        role="dialog"
        aria-label="Filter picks"
        className="inset-x-0 top-auto bottom-0 mx-auto w-full max-w-lg rounded-t-xl border bg-popover p-0 text-popover-foreground backdrop:bg-background/60"
      >
        <div className="flex flex-col gap-4 px-4 pt-3 pb-4">
          <div className="flex items-center justify-between">
            <h2 className="text-section font-semibold">Filter picks</h2>
            <div className="flex items-center gap-1">
              {count > 0 ? (
                <button
                  type="button"
                  onClick={() => onChange(NO_FILTERS)}
                  className="inline-flex h-11 min-w-11 items-center justify-center rounded-md px-3 text-label font-medium text-muted-foreground hover:bg-accent"
                >
                  Clear
                </button>
              ) : null}
              <button
                type="button"
                popoverTarget={FILTER_SHEET_ID}
                popoverTargetAction="hide"
                aria-label="Close"
                className="inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
              >
                <X aria-hidden className="size-4.5" />
              </button>
            </div>
          </div>
          <Controls filters={filters} onChange={onChange} conferences={conferences} stacked />
          <button
            type="button"
            popoverTarget={FILTER_SHEET_ID}
            popoverTargetAction="hide"
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-label font-semibold text-primary-foreground hover:opacity-90"
          >
            Show {shown} {shown === 1 ? "pick" : "picks"}
          </button>
        </div>
      </div>
    </div>
  );
}
