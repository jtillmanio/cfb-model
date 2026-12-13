import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachable } from "@/components/shell/api-unreachable";
import { AppShell } from "@/components/shell/app-shell";
import { getGame } from "@/lib/api";
import {
  bandView,
  explainer,
  type Game,
  gapView,
  headerView,
  numberView,
  panelsShown,
  parseGameId,
} from "@/lib/game";
import { raceWakeNote } from "@/lib/login";

import { GameFrame, GameHeader } from "./game-header";
import { GameLoading } from "./loading";
import { MathProvider, MathToggle } from "./math-mode";
import { GamePanels } from "./panels";
import { StatusBand } from "./status-band";
import { TheNumber } from "./the-number";

export const metadata: Metadata = { title: "Game · CFB Model" };

type Result = { ok: true; data: Game | null } | { ok: false };

// Game Detail (S-03, TASK-091). This Week's pattern (D-157): the page's one call (`/games/{id}`,
// TASK-090) carries the shell's data, so the shell is drawn here around the content; a failed call
// is drawn on the server ("API unreachable" inside the shell, no saved copy, D-096); an unknown id
// is not-found inside the shell, never a 500. A non-numeric id makes no call at all.
//
// Below The Number, `GamePanels` lays out the drivers, the margin distribution, Line movement, the
// unit matchup and the (disabled) adjustment control (TASK-092); the Plain English / Show the math
// switch in the header changes their explanation text.
export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  // Request-time data: never prerendered at build, streamed behind loading.tsx.
  await connection();
  const { id: raw } = await params;
  const id = parseGameId(raw);
  if (id === null) notFound();

  const request = `GET /api/py/games/${id}`;
  const call: Promise<Result> = getGame(id).then(
    (data) => ({ ok: true, data }),
    (error: unknown) => {
      console.error(`${request} failed`, error);
      return { ok: false };
    },
  );

  // Settled within 1.5 s: draw the page.
  if ((await raceWakeNote(call)) === "ready") return <GameView result={await call} id={id} />;

  // Still waiting: the skeleton with the "Waking up the database…" note, until the same call
  // settles (D-072, D-097). No second call is made.
  return (
    <Suspense fallback={<GameLoading wake />}>
      <GameWhenAwake call={call} id={id} />
    </Suspense>
  );
}

async function GameWhenAwake({ call, id }: { call: Promise<Result>; id: number }) {
  return <GameView result={await call} id={id} />;
}

function GameView({ result, id }: { result: Result; id: number }) {
  const path = `/games/${id}`;
  if (!result.ok) {
    return (
      <AppShell active="this-week" path={path} shell={null} state="error">
        <GameFrame title="Game">
          <h1 className="text-section font-semibold">Couldn&apos;t load this game</h1>
          <ApiUnreachable request={`GET /api/py/games/${id}`} />
        </GameFrame>
      </AppShell>
    );
  }
  if (result.data === null) notFound();
  const game = result.data;
  const header = headerView(game);
  const band = bandView(game);
  const calibrated = game.shell.calibrated;
  return (
    <AppShell active="this-week" path={path} shell={game.shell} state="ready">
      <GameFrame title={header.title}>
        <MathProvider>
          <GameHeader view={header} actions={panelsShown(game) ? <MathToggle /> : null} />
          {band && <StatusBand band={band} calibrated={calibrated} />}
          <TheNumber view={numberView(game)} gap={gapView(game)} explainer={explainer(game)} calibrated={calibrated} />
          <GamePanels game={game} />
        </MathProvider>
      </GameFrame>
    </AppShell>
  );
}
