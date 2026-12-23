---
id: TASK-107
title: Build Settings › General, Contests and Account
status: Ready
depends_on: [TASK-106]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-107 — Build Settings › General, Contests and Account

## Goal

Settings lets you switch between dark, light and match-system, choose your default contest and time zone, see your contests, and sign out. The theme applies on every page, from the first paint.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.8, part 2 of 3 (TASK-106 is the API, TASK-108 shows kickoffs in the chosen zone).
- Screen: S-13 (`docs/05-ui-design-brief.md` › Screen inventory). Product: `docs/01-product.md` › F-45 AC-1.
- Design: `design/handoff/designs/App States Desktop.dc.html` and `App States Mobile.dc.html` (`frame="settings"`, `section`, `saveError`; mobile `frame="more"`); `Palette Login Settings.dc.html` 5d–5e; `Pass A - Decisions.dc.html` A2a, b, d, e, f, h; `Pass C3 - Alerts Settings Shell.dc.html` C12c and C12f (save failed); `Pass B - New Screens.dc.html` B8a (the More sheet's account row); light in `Pass D` (D13).
- Reference screenshots: `design/handoff/screenshots/24-settings-general-desktop.png`, `27-more-mobile.png`.
- Decisions: D-086 (General · Contests · Alerts · Account), D-095 (themes), D-096, D-153 (previews have no session), D-157, D-191 (sections as URLs).
- *From TASK-054 (PR #137):* the shell's Account row was left out: the sidebar's bottom row and More's Account section (GitHub login, "Signed in with GitHub", B8a). It belongs here.
- **Theme:** dark is on `:root` and `.light` on `<html>` switches (`web/app/globals.css`, `tokens.css`). `web/app/layout.tsx` draws `<html>` before any page has its API response, so the choice needs another way in, such as a cookie written when it's saved. "Match system" must follow the device without editing `tokens.css`, a protected copy. The plan picks the mechanism.
- **Account:** the session holds the GitHub id, not the login (`web/auth.config.ts`). Storing the login at sign-in covers new sessions only: a session made before this ships lasts up to 90 days without one. The avatar is initials, as the board draws it, because an image from GitHub would be a third-party request the Lighthouse gate forbids.
- "Add contest" is drawn, but its flow isn't designed, so it's left out. Alerts arrives in M11: unless the owner says otherwise, its nav item is drawn disabled with "Later".
- **Pattern to copy:** `web/app/contest/` for server actions that write through `web/lib/api.ts` and show a failed save.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: `/settings` opens on General with the saved theme, default contest and time zone selected (on the seeded DB: Dark, Splash work league with "You 12-8 · 3rd of 14", and Eastern Time with the device toggle off). Each change saves at once and is still there after a reload.
- [ ] AC-2: With Light saved, the first HTML of every signed-in page and its loading state is already light, with no dark flash (e2e checks the class on `<html>` in the server's response). Match system follows the browser's colour-scheme setting, including when it changes while the page is open.
- [ ] AC-3: Turning on "Use this device's time zone" shows the detected zone. Turning it off shows a zone picker, and the preview kickoff follows the choice (Texas vs Oklahoma: 7:30 PM ET, 6:30 PM CT).
- [ ] AC-4: When a save fails, the control goes back to the saved value and C12c's message appears with Retry, which saves it.
- [ ] AC-5: Contests lists each live contest with its default marker, platform, rules summary, record and a link to its Contest page. Account shows the GitHub login, or "GitHub account" when the session has none, and Sign out, which ends the session and lands on `/login`. The sidebar and the More sheet show the account row.
- [ ] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and tap targets in `main` are at least 44 px. Radio groups and the toggle work by keyboard and have names. Loading and error states follow the other screens. `web/e2e/settings.spec.ts` covers AC-1, AC-2 and Sign out, restoring the seeded settings afterwards. `routes.mjs` has a `settings` route with a budget from this PR's fixture run.

## Out of scope

- Showing kickoffs in the chosen zone outside the preview (TASK-108).
- Settings › Alerts and push permission (M11).
- Adding or editing a contest.
- Redesigning any screen for light mode: a colour that fails contrast in light is reported, not restyled.

## Files likely touched

- `web/app/settings/page.tsx`, `loading.tsx`, `error.tsx`, `actions.ts`, `general.tsx`, `contests.tsx`, `account.tsx` and tests — new
- `web/lib/settings.ts`, `settings.test.ts` — new; `web/lib/api.ts`
- `web/app/layout.tsx`, `web/app/globals.css` — the theme
- `web/auth.config.ts`, `web/lib/auth-config.test.ts` — the GitHub login
- `web/components/shell/sidebar.tsx`, `mobile-tabs.tsx`, `app-shell.test.tsx` — the account row
- `web/e2e/settings.spec.ts` — new; `scripts/perf/routes.mjs`, `budget.json`; `docs/02-architecture.md` › Performance checks

## Verification

- Automated: `pnpm --dir web exec vitest run lib/settings.test.ts app/settings components/shell lib/auth-config.test.ts`; `pnpm --dir web exec playwright test e2e/settings.spec.ts`.
- Manual (ui-verifier, against shots 24 and 27): switch to Light and open This Week, Picks and Rankings; stop the API and change the zone → expected: light everywhere, then the save-failed message with the old zone still selected.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

## Plan

_Written by /plan-batch or /implement-task Phase 1. Approved by the user (plan_status: approved) before any code is written._

## Review log

_Filled by /implement-task. One line per round._

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds:
- Review rounds:
- First-pass AC FAILs:
- Plan revisions after approval:
