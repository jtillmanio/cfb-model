---
id: TASK-093
title: Step Picks through weeks and filter Past weeks
status: Review
depends_on: [TASK-086]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: dbcaead
---

# TASK-093 — Step Picks through weeks and filter Past weeks

## Goal

Picks can be stepped back and forward through the season's weeks, and its filters narrow Past weeks the way they narrow this week's picks.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.9.
- *From TASK-086 (PR #197), at plan:* `/picks` takes `season`, `season_type` and `week` and shows a static week label ("Week 6"); there is no picker, because the response carries no list of weeks. A stepper needs `GET /api/py/picks` to say which weeks exist (or have picks), which is an API change (`python/api/src/api/picks.py`, `web/lib/api-types.ts`).
- *From TASK-086, spec review:* `Picks Desktop.dc.html` draws the filter row on Past weeks as well, filtering each week's rows with it and ending each week with an "N of M picks match filters" footer. TASK-086 filters the Week tab only (`web/app/picks/picks-filters.tsx`, `web/lib/picks.ts` `filterRows`); the filters' state lives in the Week tab's client island, so reusing it on Past weeks means lifting or sharing that state. The filters need the conference of each past pick, which `PickOut` already carries (TASK-086 added `conference` to the teams).
- Design: `design/handoff/designs/Picks Desktop.dc.html`, `Picks Mobile.dc.html`; shots `design/handoff/screenshots/11-picks-desktop.png`, `12-picks-mobile.png`.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [x] AC-1: Given the fixture at Week 6, when the week control is stepped back, then `/picks` shows Week 5's picks and the URL carries `week=5` (expected: tab label "Week 5 · 15"; record strip unchanged because it is the season to date).
- [x] AC-2: Given Week 1, when the control is stepped back, then it is disabled (expected: no earlier week offered), and given the newest week, stepping forward is disabled.
- [x] AC-3: Given Past weeks, when "Tier C" is chosen, then each week group lists only its tier-C picks with a footer "N of M picks match filters" (expected: N and M equal the counts in the response; a group with none shows the no-match state).
- [x] AC-4: Given a filter set on Week, when the tab changes to Past weeks and back, then the filter is still applied (expected: the same chips are active).
- [x] AC-5: At 390, 768 and 1440 neither control adds sideways scroll and every control is at least 44px each way.

## Out of scope

- The Best lines tab (TASK-087).
- A season picker or a week 0 / bowl-season selector beyond the weeks the response lists.
- New filters beyond TASK-086's (tier, conference, favorite/underdog, home/away).

## Files likely touched

- `python/api/src/api/picks.py`, `python/api/tests/test_api_picks.py` — the list of weeks.
- `web/lib/api-types.ts` — regenerated.
- `web/lib/picks.ts`, `web/lib/picks.test.ts` — week stepping and the filtered Past weeks groups.
- `web/app/picks/picks-page.tsx`, `web/app/picks/past-weeks.tsx`, `web/app/picks/week-picks.tsx`, `web/app/picks/picks-filters.tsx` — the control and the shared filters.
- `web/e2e/picks.spec.ts` — the ACs above.

## Verification

- Automated: `web/e2e/picks.spec.ts` (AC-1 to AC-5), `web/lib/picks.test.ts`, `python/api/tests/test_api_picks.py`.
- Manual: open `/picks`, step back to Week 5 and to Week 1 → expected: the week and its picks change, the stepper stops at both ends.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Candidate decision: how Picks steps through weeks (the season's list on `/picks`' record statement, the shell's shared control at 44px) and shares its filters between tabs (layout state, one conference list); amends D-163 and D-191 → docs/decisions.md § D-197 (approved at plan)
- The week box read "This week" over a stepped week's figures → not tracked: done in this PR (plan revision)
- `next dev` doesn't hydrate pages opened at `127.0.0.1`, which gave the UI verifier a false failure; approved by the owner at close-out → .claude/project/ui-verifier.md § Open `localhost`, not `127.0.0.1` (fixed in this PR)
- Picks' two empty states are worded for the coming week when reached on an earlier one → docs/tasks/TASK-109-picks-stepped-week-empty-states.md (new, Draft)
- The development database is at migration `0005`, so the dev server's screens answer "Couldn't reach the server" → not tracked: already in docs/owner-checklist.md § Actions
- `next dev` writes an untracked `web/AGENTS.md` (Next's upgrade reminders) → not tracked: deleted each time; harmless unless staged
- The e2e AC-5 test doesn't open the phone's filter sheet → not tracked: the UI verifier measured it and every control is 44px

## Plan

Approved by the owner 2026-12-23, with the three choices below.

**Steps**

1. **API weeks list.** `PicksOut` gains `weeks: list[SlateWeekOut]`: the asked season's weeks with a game, oldest first, week 0 left out (the rule of `slate.WEEKS_SQL`, limited to `slate_week`'s season; empty in the off-season with no week asked). The wave is already 6 queries, so the rows ride `RECORD_SQL` as one more `UNION ALL` arm (`breakdown = 'listed'`, null figures); `picks_from` keeps them out of the records. Regenerate `web/lib/api-types.ts`.
2. **Week control.** Picks passes `weekNav` to the shell (`shown`, `coming`, `weeks` from the response). `WeekNav` gains an optional, serializable link base (path plus the kept `tab`), because `WeekPicker` is a client component and can't be given a function; `weekHref` takes it and defaults to `/`. The coming week is `/picks` (with its tab), another is `/picks?season=2026&week=5[&tab=…]`. Arrows at xl, the label opens the list at every width, as on This Week. One season is listed, so Week 1 has no step back.
3. **44px control.** The shared arrows, label buttons and list targets are 44px each way at every width (they were 32px from 768). This changes This Week too.
4. **Shared filters.** A client provider in a new `web/app/picks/layout.tsx` holds the filters with the week they belong to, so they survive a tab change and clear on a new week (today's rule). Week and Past weeks read it. Read the layout docs in `node_modules/next/dist/docs/` first.
5. **One conference list.** `conferenceOptions` runs once over the response's picks (this week's and past weeks'), so a chip and `Other` mean the same on both tabs. `PastRow` gains `side`/`fav`, `venue` and `conference`; `filterRows` takes any row with those fields and `tier`.
6. **Past weeks.** The filter row above the groups (sort note "Newest week first"). With a filter on, each group lists its matching rows and ends "N of M picks match filters"; none matching shows the no-match state with Clear filters. The group header stays the whole week's record from the response.

**Revision (approved by the owner at close-out, after the UI check)**

7. **The week box's heading.** It read "This week" over a stepped week's figures; it is now that week's name ("Week 5"), and "This week" on the coming week. Adds `web/app/picks/picks-record-strip.tsx` and its test. The owner also approved a note in `.claude/project/ui-verifier.md`.

**Choices approved**

- The larger week control applies to This Week as well.
- The conference chips come from all the response's picks, so the Week tab's chips may change.
- The board's unfiltered footer on each past week is left out: no AC asks for it.

**Files** (20 as approved at plan, at the project's limit; 23 with the close-out revision below; * = not in Files likely touched)

- `python/api/src/api/picks.py`, `python/api/tests/test_api_picks.py`: the weeks list and its tests
- `web/lib/api-types.ts`: regenerated
- `web/lib/slate.ts`*, `web/lib/slate.test.ts`*: `weekHref`'s link base
- `web/lib/picks.ts`, `web/lib/picks.test.ts`: past rows' filter fields, filtered groups, shared conferences
- `web/components/shell/week-picker.tsx`*, `top-bar.tsx`*, `app-shell.tsx`*, `app-shell.test.tsx`*: the link base, 44px targets, comments that say only This Week steps
- `web/app/picks/layout.tsx`* (new), `web/app/picks/filters-state.tsx`* (new): the provider
- `web/app/picks/page.tsx`*, `picks-filters.tsx`, `week-picks.tsx`, `week-picks.test.tsx`*, `past-weeks.tsx`, `past-weeks.test.tsx`*
- `web/e2e/picks.spec.ts`

`web/app/picks/picks-page.tsx` is in Files likely touched but isn't expected to change.

**Test strategy**

- AC-1: `picks.spec.ts` "stepping back opens Week 5" (arrow at 1440, the list's sheet on a phone): URL has `week=5`, tab reads "Week 5 · 15", the season figures are the same text before and after. `test_api_picks.py`: `weeks` is 1 to 6 on the fixture whichever week is asked, only the asked season's, week 0 out, still 6 queries.
- AC-2: `picks.spec.ts` at Week 1 (Previous disabled) and Week 6 (Next disabled); `app-shell.test.tsx` for Picks' links and a one-season list.
- AC-3: `past-weeks.test.tsx` and `picks.test.ts` on built weeks (some, none matching); `picks.spec.ts` "Tier C" with N and M counted from the unfiltered rows.
- AC-4: `picks.spec.ts` sets a filter on Week, opens Past weeks and returns, same chips active; and a new week starts clear.
- AC-5: `picks.spec.ts` at 390, 768 and 1440: no sideways scroll, 44px for every control in `main` and the top bar's week control, list open and closed.
- Regression: `this-week.spec.ts` "week stepping" passes unchanged.

**Risks**

- AC-4 relies on Next keeping the layout mounted when only the query changes; the e2e test proves it. If it fails, ask before moving the filters to the URL.
- `test_the_records_are_read_through_the_asked_week_alone` and the plan tests read `RECORD_SQL`; the new arm must not make them grade more.

## Review log

Verify R1 PASS → R2 PASS (after the revision) | Audit R1 PASS → R2 PASS | Spec R1 APPROVE → R2 APPROVE | Schema R1 APPROVE | UI R1 NOT RUN (dev database at 0005) → R1 on the test database PASS → R2 PASS

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2
- Review rounds: 2
- First-pass AC FAILs: 0
- Plan revisions after approval: 1
