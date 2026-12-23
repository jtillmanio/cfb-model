# Commands

The full command list. `CLAUDE.md` › Commands keeps the ones used daily. Windows; commands also run under `cmd.exe /c` (the hooks do). `.claude/kit.json` is the source of truth for verification (`verify.fast` after every edit, `verify.full` for the test-runner); keep this table and the one in `CLAUDE.md` in sync with it.

| Purpose | Command |
|---|---|
| Install dependencies | `pnpm bootstrap` (worktrees: `pnpm install --frozen-lockfile`, `uv --directory python sync`) |
| Dev server | `pnpm dev` (web :3000, API :8000) |
| Typecheck | `pnpm typecheck` (`next typegen && tsc`, the dispatcher's `tsc`, pyright) |
| Lint | `pnpm lint` (ESLint on `web/`, `infra/dispatcher/` and `scripts/`, ruff) |
| Unit / integration tests | `pnpm test` (Vitest in `web/` and `infra/dispatcher/`, pytest; pytest reads only `TEST_DATABASE_URL`) |
| Specific test files | `uv --directory python run pytest <paths>`, `pnpm --dir web exec vitest run <paths>`, `pnpm --dir web exec playwright test <paths>`, `pnpm --dir infra/dispatcher exec vitest run <paths>` (paths relative to `python/`, `web/` or `infra/dispatcher/`; `testAudit.runners` routes them the same way) |
| End to end | `pnpm test:e2e` (after `pnpm db:migrate:test` and `pnpm db:seed`) |
| Production build | `pnpm build` |
| Migrations | `pnpm db:migrate` (dev), `pnpm db:migrate:test`, `pnpm db:check` (one head, models match) |
| Seed | `pnpm db:seed` (fixture; test DB only) |
| API types | `pnpm api:types` (rewrites `web/lib/api-types.ts` from the API's OpenAPI schema; run it after any change to an API response model, and add `--check` to see whether the file is current. `pnpm test` fails when it isn't, D-155) |

## Worktrees

Each git worktree gets its own test database and e2e ports, so two sessions can test at once (D-196). The main checkout and CI are unaffected.

1. Once per extra slot, create an empty database on the test server, named after the test database with a suffix: `<name>_2`, then `<name>_3` (up to `_9`).
2. In the worktree: `uv --directory python run python -m db worktree-slot` (worktree setup runs it). It writes `.env.worktree` with the slot's `TEST_DATABASE_URL` and `E2E_PORT_OFFSET`.
3. Before its first tests: `pnpm db:migrate:test`, then `pnpm db:seed`.

| Checkout | Test database | Web ports | API ports |
|---|---|---|---|
| main, CI | `<name>` | 3100–3104 | 8001–8005 |
| slot n | `<name>_n` | 3100–3104 + 10(n−1) | 8001–8005 + 10(n−1) |

A worktree never reuses a listening server. Removing the worktree frees its slot. If `db:migrate:test` says "Can't locate revision", the database still has a removed branch's migration: drop it and create it again.

## CI scope

CI's `verify` job always runs. On a pull request that changes only `backups/`, `docs/`, `.claude/` or root-level markdown it skips the e2e browser install, `pnpm build`, `pnpm test:e2e` and the e2e artifact upload (`.github/workflows/ci.yml`, step `scope`). To see what CI would decide for your branch:

```
node scripts/ci-scope.mjs --base origin/main
```

It prints `full: <why>` or `skip: <why>`. With no `--base`, a base that isn't in the clone, or a failed diff, it says `full`. The rules are `scripts/lib/ci-scope.mjs`, tested by `web/lib/ci-scope.test.ts`. `verify.full` (and `/verify`) always run everything.

## The post-edit typecheck

`verify.fast` runs `node scripts/typecheck/run.mjs`, not `pnpm typecheck` directly. It runs `pnpm typecheck` from the repo root and exits with its exit code, but on a failure prints only the first 10 errors (each with up to 4 detail lines) and a count of the rest, so one broken edit doesn't put the whole log in Claude's context. Output it can't parse falls back to the last 40 lines. Run `pnpm typecheck` yourself for the full log. The logic is `briefTypecheck` in `scripts/typecheck/brief.mjs`, tested by `web/lib/typecheck-brief.test.ts`.

tsc's exit code depends on its incremental cache, not on the wrapper: the first failing run after a source change exits 2 (it wrote `.tsbuildinfo`), and later runs on the same tree exit 1.
