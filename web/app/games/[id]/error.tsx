"use client";

import { ApiUnreachable } from "@/components/shell/api-unreachable";

// A fallback for anything page.tsx doesn't catch itself. page.tsx draws "API unreachable" inside
// the shell when its one API call fails; this boundary only sees an unexpected error, and it
// draws no shell, so the shell's code never ships to the browser (D-157).
export default function GameError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-304 px-4 py-6 md:px-6">
      <h1 className="mb-6 text-section font-semibold">Couldn&apos;t load this game</h1>
      <ApiUnreachable request="GET /api/py/games/{id}" retry={retry} />
    </main>
  );
}
