import "server-only";

import { auth } from "@/auth";

import type { components } from "./api-types";
import { mintApiToken } from "./api-token";
import type {
  AliasesIn,
  AliasesOut,
  ContestEntry,
  ContestPage,
  ContestStanding,
  ImportConfirm,
  ImportIn,
  ImportPreview,
  Side,
  StandingIn,
} from "./contest";
import type { Game } from "./game";
import type { Performance } from "./performance";
import type { Picks } from "./picks";
import { previewUserId } from "./preview";
import type { Slate, SlateWeek } from "./slate";
import type { TeamsResponse } from "./teams";

// On Vercel, API_URL is injected by the service binding in vercel.json; locally the API runs
// on :8000 (`pnpm dev`). The browser never calls the API: only server code imports this file.
const LOCAL_API_URL = "http://127.0.0.1:8000";

// Above Neon's worst measured wake (6 s), so a cold start shows the skeleton, not an error (D-097).
const TIMEOUT_MS = 10_000;

function apiUrl(path: string): string {
  const base = process.env.API_URL ?? LOCAL_API_URL;
  return new URL(path, base.endsWith("/") ? base : `${base}/`).toString();
}

async function get<T>(path: string, headers?: HeadersInit): Promise<T> {
  const response = await fetch(apiUrl(path), {
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`GET /${path} failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

// Every route but health: a fresh short-lived JWT for the signed-in GitHub user, minted per
// request (02 › Auth, D-105). On a Vercel preview that user is the allowlisted one, session or
// not (D-153). Without a session or a usable secret, nothing is sent.
async function signedGet<T>(path: string): Promise<T> {
  const githubId = previewUserId() ?? (await auth())?.user?.id;
  if (!githubId) throw new Error(`GET /${path} needs a signed-in session.`);
  const token = await mintApiToken(githubId);
  return get<T>(path, { Authorization: `Bearer ${token}` });
}

/** A write's answer: its status and JSON body, so a refusal (a 4xx with a `detail`) reaches the
 *  screen. A network failure, a timeout or a 5xx throws, as a read's failure does. */
export type Posted<T> = { ok: true; status: number; body: T } | { ok: false; status: number; body: unknown };

async function signedPost<T>(path: string, payload: unknown): Promise<Posted<T>> {
  const githubId = previewUserId() ?? (await auth())?.user?.id;
  if (!githubId) throw new Error(`POST /${path} needs a signed-in session.`);
  const token = await mintApiToken(githubId);
  const response = await fetch(apiUrl(path), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status >= 500) throw new Error(`POST /${path} failed with ${response.status}`);
  const body: unknown = await response.json().catch(() => null);
  return response.ok
    ? { ok: true, status: response.status, body: body as T }
    : { ok: false, status: response.status, body };
}

/** A delete's answer: 204 has no body, a refusal (a 4xx with a `detail`) reaches the screen. */
async function signedDelete(path: string): Promise<Posted<null>> {
  const githubId = previewUserId() ?? (await auth())?.user?.id;
  if (!githubId) throw new Error(`DELETE /${path} needs a signed-in session.`);
  const token = await mintApiToken(githubId);
  const response = await fetch(apiUrl(path), {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status >= 500) throw new Error(`DELETE /${path} failed with ${response.status}`);
  if (response.ok) return { ok: true, status: response.status, body: null };
  return { ok: false, status: response.status, body: await response.json().catch(() => null) };
}

export function getTeams(): Promise<TeamsResponse> {
  return signedGet<TeamsResponse>("api/py/teams");
}

// This Week: the current week's games with the model's numbers and the shell block (TASK-055).
// With no week the API picks the coming week; a stepped week passes season, type and week
// together (TASK-061).
export function getSlate(week?: SlateWeek | null): Promise<Slate> {
  if (!week) return signedGet<Slate>("api/py/slate");
  const query = new URLSearchParams({
    season: String(week.season),
    season_type: week.season_type,
    week: String(week.week),
  });
  return signedGet<Slate>(`api/py/slate?${query}`);
}

// Picks (S-07, TASK-086): the week's picks, the earlier weeks, the season's record and the shell
// block in one call (TASK-085). The week params are /slate's: none is the coming week.
export function getPicks(week?: SlateWeek | null): Promise<Picks> {
  if (!week) return signedGet<Picks>("api/py/picks");
  const query = new URLSearchParams({
    season: String(week.season),
    season_type: week.season_type,
    week: String(week.week),
  });
  return signedGet<Picks>(`api/py/picks?${query}`);
}

// Performance (S-08, TASK-089): the shown version's live record and breakdowns, and its backtest
// kept apart, with the shell block, in one call (TASK-088). The week params are /slate's (none is
// the shell's current week); `scope=all` is All-time.
export function getPerformance(week: SlateWeek | null, scope: "season" | "all"): Promise<Performance> {
  const query = new URLSearchParams();
  if (week) {
    query.set("season", String(week.season));
    query.set("season_type", week.season_type);
    query.set("week", String(week.week));
  }
  if (scope === "all") query.set("scope", "all");
  const text = query.toString();
  return signedGet<Performance>(text === "" ? "api/py/performance" : `api/py/performance?${text}`);
}

// Game Detail (S-03, TASK-091): one game's Number, line history and the rest of the page, with
// the shell block, in one call (TASK-090); null when there is no such game (a 404).
export async function getGame(gameId: number): Promise<Game | null> {
  try {
    return await signedGet<Game>(`api/py/games/${gameId}`);
  } catch (error) {
    if (error instanceof Error && error.message.endsWith("failed with 404")) return null;
    throw error;
  }
}

// Contest (S-02, TASK-072): the screen's one call, for a contest id or else your first live
// contest (D-175); null when you have none (a 404).
export async function getContest(contestId: number | null): Promise<ContestPage | null> {
  const query = contestId === null ? "" : `?${new URLSearchParams({ contest_id: String(contestId) })}`;
  try {
    return await signedGet<ContestPage>(`api/py/contest${query}`);
  } catch (error) {
    if (error instanceof Error && error.message.endsWith("failed with 404")) return null;
    throw error;
  }
}

// The import's writes (TASK-070, D-172), called only from the Contest page's Server Actions.
export function previewContestImport(contestId: number, body: ImportIn): Promise<Posted<ImportPreview>> {
  return signedPost<ImportPreview>(`api/py/contests/${contestId}/import/preview`, body);
}

export function saveContestAliases(contestId: number, body: AliasesIn): Promise<Posted<AliasesOut>> {
  return signedPost<AliasesOut>(`api/py/contests/${contestId}/aliases`, body);
}

export function confirmContestImport(contestId: number, body: ImportIn): Promise<Posted<ImportConfirm>> {
  return signedPost<ImportConfirm>(`api/py/contests/${contestId}/import/confirm`, body);
}

// Your picks and standing (TASK-071, TASK-073), called only from the Contest page's Server Actions.
export function addContestEntry(contestId: number, gameId: number, side: Side): Promise<Posted<ContestEntry>> {
  return signedPost<ContestEntry>(`api/py/contests/${contestId}/entries`, { game_id: gameId, side });
}

export function removeContestEntry(contestId: number, gameId: number): Promise<Posted<null>> {
  return signedDelete(`api/py/contests/${contestId}/entries/${gameId}`);
}

export function addContestStanding(contestId: number, body: StandingIn): Promise<Posted<ContestStanding>> {
  return signedPost<ContestStanding>(`api/py/contests/${contestId}/standings`, body);
}

// The only API route outside the auth gate; sign-in calls it to wake the database (TASK-002).
export type HealthResponse = components["schemas"]["HealthOut"];

export function getHealth(): Promise<HealthResponse> {
  return get<HealthResponse>("api/py/health");
}
