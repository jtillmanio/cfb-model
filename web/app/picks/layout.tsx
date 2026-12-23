import type { ReactNode } from "react";

import { PicksFiltersProvider } from "./filters-state";

// Holds the Picks filters above the page, so a tab change keeps them (TASK-093 AC-4).
export default function PicksLayout({ children }: { children: ReactNode }) {
  return <PicksFiltersProvider>{children}</PicksFiltersProvider>;
}
