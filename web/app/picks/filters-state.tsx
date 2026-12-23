"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";

import { type Filters, NO_FILTERS } from "@/lib/picks";

// Picks' filters (TASK-093), shared by the Week and Past weeks tabs. The provider sits in the
// route's layout, which Next keeps mounted while only the query changes, so a tab change keeps them.
// They belong to one week: another week starts clear, and going back does too.

type State = { week: string; filters: Filters };

const Context = createContext<{ state: State; setState: (next: (now: State) => State) => void } | null>(null);

export function PicksFiltersProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ week: "", filters: NO_FILTERS });
  return <Context value={{ state, setState }}>{children}</Context>;
}

function useFiltersState() {
  const context = useContext(Context);
  if (context === null) throw new Error("Picks' filters need PicksFiltersProvider");
  return context;
}

/** Records the week on screen, on every tab, so filters left behind on another week are dropped. */
export function PicksFiltersWeek({ week }: { week: string }) {
  const { setState } = useFiltersState();
  useEffect(() => {
    setState((now) => (now.week === week ? now : { week, filters: NO_FILTERS }));
  }, [week, setState]);
  return null;
}

/** The filters for `week` (none yet when the last ones were another week's) and their setter. */
export function usePicksFilters(week: string): [Filters, (filters: Filters) => void] {
  const { state, setState } = useFiltersState();
  const set = useCallback((filters: Filters) => setState(() => ({ week, filters })), [week, setState]);
  return [state.week === week ? state.filters : NO_FILTERS, set];
}
