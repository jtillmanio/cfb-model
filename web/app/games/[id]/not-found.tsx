import Link from "next/link";

import { AppShell } from "@/components/shell/app-shell";

import { GameFrame } from "./game-header";

// An id with no game (the API's 404), or one that isn't an id at all: said plainly inside the
// shell, with the way back to This Week (AC-5). Not an error state: the server answered.
export default function GameNotFound() {
  return (
    <AppShell active="this-week" path="/" shell={null} state="ready">
      <GameFrame title="Game not found">
        <section className="flex flex-col items-start gap-3 rounded-lg border bg-card px-4 py-6">
          <h1 className="text-section font-semibold">Game not found</h1>
          <p className="text-body text-muted-foreground">
            There&apos;s no game with this address. It may have been removed from the schedule.
          </p>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-md border border-input px-4 text-body font-medium hover:bg-accent"
          >
            Back to This Week
          </Link>
        </section>
      </GameFrame>
    </AppShell>
  );
}
