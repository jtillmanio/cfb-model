import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

// Values `next start` runs with in e2e (playwright.config.ts) and the session fixture signs with.
// Test-only and not secret: production and previews each have their own AUTH_SECRET (02 › Auth).
export const TEST_AUTH_SECRET = "e2e-only-auth-secret-never-used-outside-playwright-0001";
export const TEST_GITHUB_ID = "4242";
// Signs the API's JWT (TASK-003) in the web servers; the API verifies it (TASK-004). CI's job env
// in .github/workflows/ci.yml sets the same value for pytest: change both together.
export const TEST_API_JWT_SECRET = "e2e-only-api-jwt-secret-never-used-outside-tests-0001";

// Ports. The main checkout and CI use the ones below as written; a git worktree moves them all by
// E2E_PORT_OFFSET from its .env.worktree (`python -m db worktree-slot`, D-196), so two sessions'
// servers never meet. A variable already set wins.
const REPO_ROOT = join(__dirname, "..", "..");

export function portOffset(root: string, env: Record<string, string | undefined>): number {
  const file = join(root, ".env.worktree");
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, "utf8")).E2E_PORT_OFFSET : undefined;
  const raw = env.E2E_PORT_OFFSET ?? fromFile ?? "0";
  const offset = Number(raw);
  if (!(offset >= 0 && offset <= 80 && offset % 10 === 0)) {
    throw new Error(`E2E_PORT_OFFSET must be 0, 10, ... 80, not ${raw}.`);
  }
  return offset;
}

// A worktree's .git is a file naming the main checkout's; the main checkout's is a directory.
export function isLinkedWorktree(root: string): boolean {
  const git = join(root, ".git");
  return existsSync(git) && statSync(git).isFile();
}

export const IN_LINKED_WORKTREE = isLinkedWorktree(REPO_ROOT);

export function e2eUrls(offset: number) {
  const url = (port: number) => `http://127.0.0.1:${port + offset}`;
  return {
    // The default `next start` and its API.
    WEB_URL: url(3100),
    API_URL: url(8001),
    // A second `next start` set up like a Vercel preview (VERCEL_ENV=preview and no GitHub client,
    // D-153) whose API answers only after a delay, as a database waking from idle does
    // (cold-api.mjs; TASK-002).
    COLD_PREVIEW_URL: url(3101),
    COLD_API_URL: url(8002),
    // A third `next start`, set up like the first, whose API sits behind a switch (switch-api.mjs;
    // TASK-054): a journey stops and restarts the API and counts the page's server-side API calls.
    SWITCH_WEB_URL: url(3102),
    SWITCH_API_URL: url(8003),
    // A fourth `next start`, set up like the first, whose API's clock is the Contest screen's
    // fixture time, Thu 2026-10-08 10:00 PM ET (docs/02 › Test-only sign-in and clock; TASK-072).
    CONTEST_WEB_URL: url(3103),
    CONTEST_API_URL: url(8004),
    // A fifth `next start` and its API, set up like the fourth with the clock at Fri 2026-10-09
    // 8:12 PM ET, after UNLV @ Boise State's kickoff and before the rest (TASK-073, journey 4).
    FRIDAY_WEB_URL: url(3104),
    FRIDAY_API_URL: url(8005),
  };
}

export const {
  WEB_URL,
  API_URL,
  COLD_PREVIEW_URL,
  COLD_API_URL,
  SWITCH_WEB_URL,
  SWITCH_API_URL,
  CONTEST_WEB_URL,
  CONTEST_API_URL,
  FRIDAY_WEB_URL,
  FRIDAY_API_URL,
} = e2eUrls(portOffset(REPO_ROOT, process.env));
