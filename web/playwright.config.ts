import { defineConfig, devices } from "@playwright/test";

import {
  API_URL,
  COLD_API_URL,
  COLD_PREVIEW_URL,
  CONTEST_API_URL,
  CONTEST_WEB_URL,
  FRIDAY_API_URL,
  FRIDAY_WEB_URL,
  IN_LINKED_WORKTREE,
  SWITCH_API_URL,
  SWITCH_WEB_URL,
  TEST_API_JWT_SECRET,
  TEST_AUTH_SECRET,
  TEST_GITHUB_ID,
  WEB_URL,
} from "./e2e/test-env";

// E2E runs `next start` + uvicorn against the seeded test DB (APP_ENV=test routes the API
// through the test-DB guard). Run `pnpm db:migrate:test` and `pnpm db:seed` first.
// CI runs `pnpm build` as its own step (with API_URL set in ci.yml, since next.config bakes the
// /api/py rewrite at build time); locally this builds first so a stale .next can't pass.
const WEB_PORT = Number(new URL(WEB_URL).port);
const API_PORT = Number(new URL(API_URL).port);
const COLD_API_PORT = Number(new URL(COLD_API_URL).port);
const COLD_PREVIEW_PORT = Number(new URL(COLD_PREVIEW_URL).port);
const SWITCH_API_PORT = Number(new URL(SWITCH_API_URL).port);
const SWITCH_WEB_PORT = Number(new URL(SWITCH_WEB_URL).port);
const CONTEST_API_PORT = Number(new URL(CONTEST_API_URL).port);
const CONTEST_WEB_PORT = Number(new URL(CONTEST_WEB_URL).port);
const FRIDAY_API_PORT = Number(new URL(FRIDAY_API_URL).port);
const FRIDAY_WEB_PORT = Number(new URL(FRIDAY_WEB_URL).port);
const isCI = !!process.env.CI;
// A worktree never reuses a listening server: it could be another checkout's code (D-196).
const reuseExistingServer = !isCI && !IN_LINKED_WORKTREE;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      command: `uv --directory ../python run uvicorn api.main:app --port ${API_PORT}`,
      url: `${API_URL}/api/py/health`,
      // The API's clock (APP_ENV=test honours FIXTURE_NOW) sits at the slate's fixture time, Sat
      // 2:15 PM ET (docs/02 › Test-only sign-in and clock). A journey at another fixture time
      // starts its own API server.
      env: {
        APP_ENV: "test",
        FIXTURE_NOW: "2026-10-10T14:15:00-04:00",
        GIT_COMMIT_SHA: process.env.GITHUB_SHA ?? "local",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 60_000,
    },
    {
      command: isCI
        ? `pnpm start --port ${WEB_PORT}`
        : `pnpm build && pnpm start --port ${WEB_PORT}`,
      url: `${WEB_URL}/login`,
      // Sign-in: the session fixture (e2e/fixtures.ts) signs with the same test secret. A GitHub
      // client ID and secret that GitHub would refuse, so /login draws its button as in dev and
      // production; no test presses it. AUTH_TRUST_HOST because `next start` is
      // NODE_ENV=production off Vercel.
      env: {
        API_URL,
        AUTH_SECRET: TEST_AUTH_SECRET,
        AUTH_ALLOWED_GITHUB_ID: TEST_GITHUB_ID,
        AUTH_GITHUB_ID: "e2e-github-client-id",
        AUTH_GITHUB_SECRET: "e2e-github-client-secret",
        AUTH_TRUST_HOST: "true",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 180_000,
    },
    // The cold preview (TASK-002): the same build, started after the one above, set up like a
    // Vercel preview: VERCEL_ENV=preview, so the gate lets every request in as the allowlisted
    // user (D-153, TASK-059), and no GitHub client (empty, so the repo's .env.local can't fill it
    // in). Its API answers 3 s late (e2e/cold-api.mjs).
    {
      command: "node e2e/cold-api.mjs",
      url: `${COLD_API_URL}/api/py/health`,
      env: { COLD_API_PORT: String(COLD_API_PORT), COLD_API_TARGET: API_URL, COLD_API_DELAY_MS: "3000" },
      reuseExistingServer,
      timeout: 60_000,
    },
    {
      command: `pnpm start --port ${COLD_PREVIEW_PORT}`,
      url: `${COLD_PREVIEW_URL}/login`,
      env: {
        API_URL: COLD_API_URL,
        VERCEL_ENV: "preview",
        AUTH_SECRET: TEST_AUTH_SECRET,
        AUTH_ALLOWED_GITHUB_ID: TEST_GITHUB_ID,
        AUTH_GITHUB_ID: "",
        AUTH_GITHUB_SECRET: "",
        AUTH_TRUST_HOST: "true",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 60_000,
    },
    // The switched server (TASK-054): the same build and env as the first, but its API sits behind
    // e2e/switch-api.mjs, which a journey turns off and on and asks for a request count.
    {
      command: "node e2e/switch-api.mjs",
      url: `${SWITCH_API_URL}/api/py/health`,
      env: { SWITCH_API_PORT: String(SWITCH_API_PORT), SWITCH_API_TARGET: API_URL },
      reuseExistingServer,
      timeout: 60_000,
    },
    {
      command: `pnpm start --port ${SWITCH_WEB_PORT}`,
      url: `${SWITCH_WEB_URL}/login`,
      env: {
        API_URL: SWITCH_API_URL,
        AUTH_SECRET: TEST_AUTH_SECRET,
        AUTH_ALLOWED_GITHUB_ID: TEST_GITHUB_ID,
        AUTH_GITHUB_ID: "e2e-github-client-id",
        AUTH_GITHUB_SECRET: "e2e-github-client-secret",
        AUTH_TRUST_HOST: "true",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 60_000,
    },
    // The Contest screen's servers (TASK-072): the same build and env as the first, with the API's
    // clock at Thu 2026-10-08 10:00 PM ET, the contest journeys' time (docs/02 › Test-only sign-in
    // and clock).
    {
      command: `uv --directory ../python run uvicorn api.main:app --port ${CONTEST_API_PORT}`,
      url: `${CONTEST_API_URL}/api/py/health`,
      env: {
        APP_ENV: "test",
        FIXTURE_NOW: "2026-10-08T22:00:00-04:00",
        GIT_COMMIT_SHA: process.env.GITHUB_SHA ?? "local",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 60_000,
    },
    {
      command: `pnpm start --port ${CONTEST_WEB_PORT}`,
      url: `${CONTEST_WEB_URL}/login`,
      env: {
        API_URL: CONTEST_API_URL,
        AUTH_SECRET: TEST_AUTH_SECRET,
        AUTH_ALLOWED_GITHUB_ID: TEST_GITHUB_ID,
        AUTH_GITHUB_ID: "e2e-github-client-id",
        AUTH_GITHUB_SECRET: "e2e-github-client-secret",
        AUTH_TRUST_HOST: "true",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 60_000,
    },
    // The Contest screen at Fri 2026-10-09 8:12 PM ET (TASK-073): UNLV @ Boise State has kicked off,
    // and its picks are closed.
    {
      command: `uv --directory ../python run uvicorn api.main:app --port ${FRIDAY_API_PORT}`,
      url: `${FRIDAY_API_URL}/api/py/health`,
      env: {
        APP_ENV: "test",
        FIXTURE_NOW: "2026-10-09T20:12:00-04:00",
        GIT_COMMIT_SHA: process.env.GITHUB_SHA ?? "local",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 60_000,
    },
    {
      command: `pnpm start --port ${FRIDAY_WEB_PORT}`,
      url: `${FRIDAY_WEB_URL}/login`,
      env: {
        API_URL: FRIDAY_API_URL,
        AUTH_SECRET: TEST_AUTH_SECRET,
        AUTH_ALLOWED_GITHUB_ID: TEST_GITHUB_ID,
        AUTH_GITHUB_ID: "e2e-github-client-id",
        AUTH_GITHUB_SECRET: "e2e-github-client-secret",
        AUTH_TRUST_HOST: "true",
        API_JWT_SECRET: TEST_API_JWT_SECRET,
      },
      reuseExistingServer,
      timeout: 60_000,
    },
  ],
});
