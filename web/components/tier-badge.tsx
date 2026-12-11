import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";

// TierBadge (design/README.md › Components; D-063): one violet hue in three lightness steps, and
// the letter is always printed, so colour is never the only signal. C gets a 1px outline because
// its fill sits close to the card.

export type Tier = "A" | "B" | "C";

const tierVariants = cva("inline-flex shrink-0 items-center justify-center font-bold", {
  variants: {
    size: {
      default: "size-5 rounded-sm text-caption",
      // The Number on Game Detail (Game Detail Desktop board): 28px, beside the large edge pill.
      lg: "size-7 rounded-md text-body",
    },
    tier: {
      A: "bg-tier-a text-tier-a-foreground",
      B: "bg-tier-b text-tier-b-foreground",
      C: "bg-tier-c text-tier-c-foreground ring-1 ring-inset ring-tier-b",
    },
  },
  defaultVariants: { size: "default" },
});

type TierBadgeProps = {
  /** null when the game is not a pick. */
  tier: Tier | null;
  /** Adds the words ("Tier A") after the letter. */
  label?: boolean;
  /** `lg`: 28px, for The Number. */
  size?: "default" | "lg";
  loading?: boolean;
};

export function TierBadge({ tier, label, size, loading }: TierBadgeProps) {
  if (loading) {
    return <span aria-hidden className="block size-5 shrink-0 rounded-sm bg-secondary" />;
  }
  if (tier === null) {
    return (
      <span title="No pick" className="inline-flex w-5 justify-center text-muted-foreground">
        —
      </span>
    );
  }

  const badge = <span className={cn(tierVariants({ tier, size }))}>{tier}</span>;
  if (!label) return badge;
  return (
    <span className="inline-flex items-center gap-1.5">
      {badge}
      <span className="text-label font-medium">Tier {tier}</span>
    </span>
  );
}
