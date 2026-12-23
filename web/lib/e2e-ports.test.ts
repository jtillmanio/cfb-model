import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import * as testEnv from "../e2e/test-env";

// Each git worktree runs e2e on its own ports (D-196), so two sessions never share a server.

const URLS = [
  "WEB_URL",
  "API_URL",
  "COLD_PREVIEW_URL",
  "COLD_API_URL",
  "SWITCH_WEB_URL",
  "SWITCH_API_URL",
  "CONTEST_WEB_URL",
  "CONTEST_API_URL",
  "FRIDAY_WEB_URL",
  "FRIDAY_API_URL",
] as const;

const dirs: string[] = [];
function checkout(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "e2e-ports-"));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("e2e ports", () => {
  it("keeps the main checkout's and CI's ports when there is no .env.worktree", () => {
    const urls = testEnv.e2eUrls(testEnv.portOffset(checkout({}), {}));
    expect(URLS.map((name) => new URL(urls[name]).port)).toEqual([
      "3100", "8001", "3101", "8002", "3102", "8003", "3103", "8004", "3104", "8005",
    ]);
  });

  it("moves every port by the worktree's offset, to ports no other slot uses", () => {
    const root = checkout({ ".env.worktree": "E2E_PORT_OFFSET=10\n" });
    expect(testEnv.portOffset(root, {})).toBe(10);
    const ports = [0, 10, 20, 30, 40, 50, 60, 70, 80].flatMap((offset) =>
      Object.values(testEnv.e2eUrls(offset)).map((url) => new URL(url).port),
    );
    expect(new Set(ports).size).toBe(ports.length);
  });

  it("lets a variable already set win, and refuses a value that is not a slot's", () => {
    const root = checkout({ ".env.worktree": "E2E_PORT_OFFSET=10\n" });
    expect(testEnv.portOffset(root, { E2E_PORT_OFFSET: "30" })).toBe(30);
    for (const bad of ["7", "90", "-10", "ten"]) {
      expect(() => testEnv.portOffset(root, { E2E_PORT_OFFSET: bad })).toThrow("E2E_PORT_OFFSET");
    }
  });

  it("knows a linked worktree (.git is a file) from the main checkout", () => {
    const main = checkout({});
    mkdirSync(join(main, ".git"));
    expect(testEnv.isLinkedWorktree(main)).toBe(false);
    expect(testEnv.isLinkedWorktree(checkout({ ".git": "gitdir: elsewhere\n" }))).toBe(true);
  });
});
