"use client";

import { createContext, type ReactNode, useContext, useState } from "react";

import { cn } from "@/lib/utils";

// Plain English / Show the math (Game Detail boards; F-05): one switch in the header that changes
// the explanation text under the drivers, the margin distribution and the unit matchup. It only
// swaps words: the bars, the curve and every number stay as drawn. The choice lives on the page
// (not stored); a game opens in Plain English.

type MathMode = { math: boolean; setMath: (math: boolean) => void };

const MathContext = createContext<MathMode>({ math: false, setMath: () => {} });

export function MathProvider({ children }: { children: ReactNode }) {
  const [math, setMath] = useState(false);
  return <MathContext.Provider value={{ math, setMath }}>{children}</MathContext.Provider>;
}

const SEGMENT =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-3 text-label whitespace-nowrap hover:bg-accent";

export function MathToggle() {
  const { math, setMath } = useContext(MathContext);
  return (
    <div
      role="group"
      aria-label="Explanation style"
      data-slot="math-toggle"
      className="flex shrink-0 items-stretch overflow-hidden rounded-md border border-input"
    >
      <button
        type="button"
        aria-pressed={!math}
        onClick={() => setMath(false)}
        className={cn(SEGMENT, !math ? "bg-accent font-semibold text-foreground" : "text-muted-foreground")}
      >
        Plain English
      </button>
      <button
        type="button"
        aria-pressed={math}
        onClick={() => setMath(true)}
        className={cn(SEGMENT, "border-l border-input", math ? "bg-accent font-semibold text-foreground" : "text-muted-foreground")}
      >
        <span aria-hidden className="font-mono">
          Σ
        </span>
        Show the math
      </button>
    </div>
  );
}

/** The panel's explanation: the plain-English sentence, or the same facts as the math. */
export function Explain({ plain, math, className }: { plain: string; math: string; className?: string }) {
  const mode = useContext(MathContext);
  return (
    <p data-slot="explain" data-mode={mode.math ? "math" : "plain"} className={cn("text-label text-pretty", className)}>
      {mode.math ? math : plain}
    </p>
  );
}
