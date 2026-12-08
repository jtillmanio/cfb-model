# 04 — Model Design (with a modeling primer)

This doc is both the model spec and a guide to the ideas behind it. Sections marked **Concept** explain a modeling idea the first time we need it.

## 1. What exactly are we predicting?

The core target is **game margin**: `home_points − away_points`. Everything else derives from it:

- **Model spread** = `−pred_margin` (if we think home wins by 6, our line is home −6)
- **Cover probability** for the home team at market spread `s`: `P(margin + s > 0)`
- **Win probability**: `P(margin > 0)`
- **Total** comes from a second model (pace × efficiency) later

**Concept: predicting a distribution, not a number.** A prediction of "home by 6" is really the center of a bell curve. CFB game margins scatter around a good prediction with a standard deviation (σ) of roughly 15–17 points; we'll measure it exactly. If we predict +6 and the line is home −3, then:

```
P(home covers) = P(margin > 3) = Φ((6 − 3) / σ) = Φ(3 / 16) ≈ 0.574
```

where Φ is the standard normal cumulative distribution. So a **3-point edge is worth about a 57% cover probability**. That's huge in betting terms, and it shows why edges have to be measured in points *and* probabilities. (Real margins have "key numbers" like 3, 7, 10 and 14 where games cluster, so we'll later refine the plain bell curve with an empirical distribution.)

**Concept: break-even and expected value.** At −110 you risk 110 to win 100. Break-even win rate = 110 / 210 = **52.38%**. Expected value per unit risked = `p × (100/110) − (1 − p)`. At p = 0.574 that's **+9.6%**, a strong bet in theory, *if the 57.4% is real*. The whole game is making sure the probability is real (it's *calibrated*).

## 2. The modeling ladder

We climb in rungs. Each rung must **beat the previous one in the backtest** to earn its complexity. You'll understand every step because we build them in order.

### Rung 0: Baselines (what we must beat)
| Baseline | Prediction | Why it matters |
|---|---|---|
| Home-field only | home by ~2.5 | The dumbest possible model; any model must crush it |
| Last season's final ratings | carry over | Shows how much in-season info adds |
| **Closing line** | market's number | The real benchmark. Accuracy close to it is the goal |
| SP+ / FPI (from CFBD) | their spreads | Public models; are we competitive? |

### Rung 1: Simple power ratings (margin-based, "Massey" style)

Give every team one number, its *rating*, so that for any game:

```
predicted_margin = rating_home − rating_away + HFA × (not neutral_site)
```

We find the ratings that best explain all game results so far, solving a least-squares regression where each game is one equation.

**Concept: regression as "solving lots of equations at once."** With 130 FBS teams and ~800 games, there are more equations than unknowns, so no ratings fit perfectly. Least squares picks the ratings that minimize total squared error. That's opponent adjustment for free: beating a strong team by 3 helps more than beating a weak team by 3, because the opponent's rating is in the equation.

Refinements we'll test:
- **Margin cap / diminishing returns:** a 63–0 blowout isn't 9× more informative than a 7-point win. Cap at about 28, or use a log transform.
- **Recency weighting:** week-10 games count more than week-1 games.
- **FCS opponents:** pool them so they don't distort FBS ratings. Rung 1 uses one pool for every FCS team: the lake holds only games with an FBS team in them, so an FCS team has one or two games a season, with nothing to sort them into tiers by (TASK-033, D-134).

How Rung 1 is built (TASK-033, D-134): the least squares runs on this season's games only, and the FBS ratings average zero, so a rating is points better than the average FBS team. Last season's final rating, regressed toward zero, is the prior, blended in as "Preseason priors" below describes, with a linear decay. σ is the root-mean-square error of the model's own week-by-week predictions of last season, so it's measured out of sample. Notebook #2 (`python/notebooks/02-ratings-by-hand.py`) solves one week by hand.

### Rung 2: Opponent-adjusted efficiency ratings (the core model, v1)

Scoring margin is noisy: turnovers, a bad bounce, garbage time. **Efficiency** (EPA/play, success rate) is more stable and more predictive, so we rate offenses and defenses on that.

For each efficiency stat (e.g. offensive EPA/play, excluding garbage time), fit:

```
stat(offense O vs defense D, game g) = μ + off_O − def_D + home_adj + ε
```

This gives every team an **offensive rating** and a **defensive rating** per stat, adjusted for the opponents they've faced.

**Concept: ridge regression (regularization).** In week 3 a team has played 2 games, and plain least squares will overreact to them. **Ridge regression** adds a penalty that pulls every rating toward zero (average) unless the data strongly says otherwise. A small sample gets heavily shrunk; a large sample barely at all. One knob (`alpha`) sets the strength, and we tune it in the backtest. This is one of the most useful ideas in all of sports modeling.

Stats to rate (all from CFBD advanced stats, garbage time excluded):
- EPA/play, overall + rushing + passing (offense and defense)
- Success rate
- Explosiveness
- Points per opportunity (finishing drives), field position, havoc
- Special teams (Phase 5)

The full list of units and metrics, and how the unit ratings add up to the overall rating, is in § 10.2. What ridge shrinks toward (the FBS average or the team's conference tier) is § 10.4.

Then a **margin model** turns efficiency matchups into points:

```
pred_margin = β₀·HFA + β₁·(off_epa_home − def_epa_away) − β₂·(off_epa_away − def_epa_home) + β₃·(…success rate…) + …
```

fit on historical games with plain linear regression (interpretable coefficients; you can see how many points each unit of EPA is worth).

How Rung 2 is built (TASK-036, D-137): the per-stat fit is the equation above with `home_adj` as `h·s` (s = +1 when the offense is at home, −1 away, 0 at a neutral site), on this season's games only, recency-weighted like Rung 1. Ridge penalizes each team's offense and defense rating by `ridge_alpha` and leaves `μ`, `h` and any tier terms (§ 10.4) unpenalized; one least-squares solve rates every input at once, and ratings are shifted so FBS teams average zero. FCS teams are one pool, as in Rung 1. The prior is last season's final per-stat ratings regressed toward the anchor; TASK-037 adds returning production, talent and recruiting and fits its weights and decay ("Preseason priors" below). The margin model uses a coefficient per input for offense and another for defense, `pred_margin = HFA·(not neutral) + Σ b_off·(off_home − off_away) + Σ b_def·(def_home − def_away)`, fit on the FBS-vs-FBS games of every season before the one predicted, from the ratings entering each game's week, once a season; σ is its residual RMSE. Because it's symmetric it collapses to one points rating per team, `Σ b_off·off + b_def·def`, so a prediction has Rung 1's shape: HFA plus the home rating minus the away rating. The inputs are the six § 10.2 v1 ids; the spec is `engine/specs/efficiency-v1.json`.

### Preseason priors and blending (crucial for CFB)

In weeks 1–4 we barely know anything about this year's team. The **prior** is our best pre-season guess:

```
prior_rating = a·(last season's final rating, regressed toward the mean)
             + b·(returning production %)
             + c·(talent composite)
             + d·(recruiting, last 4 classes)
```

with weights fit on history. In-season data then gradually takes over:

```
rating_week_N = w(N)·prior + (1 − w(N))·in_season_rating
```

where `w(N)` decays from ~1.0 in week 1 toward ~0.1 by week 8–10. We fit the decay curve in the backtest rather than guessing it.

**Concept: regression to the mean.** Teams that were extreme last year (very good *or* very bad) tend to drift back toward average, partly because some of their extremeness was luck and partly from roster turnover. Every prior should be shrunk toward average, and returning production tells us how much.

How Rung 2's prior is built (TASK-037, D-138): per stat and side, `prior − anchor = a·(last season's final − anchor) + b·RP + c·talent + d·recruiting`, the anchor being the team's tier level last season (§ 10.4), so the tier term enters only through the anchor. Each extra component is centred on its anchor group's mean that season (the team's tier last season under `shrink_toward: tier`, all FBS under `zero`), so a team missing one (no staged row, or a name that matched no team) counts as its tier's average; `fitted_params` reports how many rated teams lacked each (`prior_missing_<component>`). The weights are least squares on target seasons before the one predicted, the target being each team's rating from that season's games alone after its last game. With `components: [last_season]` the prior keeps § 2 Rung 2's regression by setting. The decay is `w(N) = k/(k + N − 1)`, the prior counting as `k` weeks of games, and `k` is fit with the margin model on earlier seasons: each candidate on a log grid from 0.1 to 10 re-blends those games' prior and in-season gaps, and the one whose margin fit leaves the smallest squared error is kept. The inputs (`engine/sports/cfb/preseason.py`): returning production is CFBD's `percentPPA` for the season, clipped to [0, 1]; talent is last season's 247 composite (this season's can't be dated, so it's assumed known only after its season; CFBD's 0 for a team with no composite counts as missing); recruiting is the mean `points` of the last four classes. CFBD gives these no publication date, so each source has an assumed one, and the backtest refuses a value assumed published at or after its season's first `as_of`. Returning production is offense-only, so a defense rating gets no roster-turnover signal from it.

**Result (TASK-037, D-138), pooled 2016–2023 validation, 5,954 games:** the four components with the fitted decay MAE 13.03 against v1's last season with linear decay 13.15, a difference of −0.13 (95% interval −0.22 to −0.03), so they beat it and `engine/specs/efficiency-v1.json` uses them. Weeks 1–3: 13.47 against 13.74, −0.27 (−0.64 to +0.08), larger but on 1,049 games not yet clear. Most of the gain is the fitted curve: last season alone with it is 13.08 (−0.08 against v1, −0.14 to −0.02), and the three components on top of that are −0.05 (−0.12 to +0.01), not a clear win by themselves. Fitted for 2023, a team keeps about 30–55% of last season's distance from its tier's level (the regression to the mean), returning production is worth about 11.5 points between 0% and 100% returning, recruiting about 0.11 points per recruiting-ranking point, and talent nothing beyond recruiting; `k` is about 5, so the prior still carries 0.39 of the rating in week 9, a slower fade than the guess above. Reading this season's talent instead of last season's gains 0.01 points (−0.02 to +0.00): no sign it carries in-season knowledge worth the risk.

**Recheck on the final v1 (TASK-043, D-144),** `ridge_alpha` tuned from {1, 2, 3, 5, 8}: the four components 13.05 against last season alone with the fitted decay 13.10 (`engine/specs/efficiency-v1-last-season-prior.json`), −0.05 (−0.12 to +0.01); weeks 1–3 −0.16 (−0.44 to +0.12). Still not a clear win, but not a loss, so v1 keeps the four; last season alone went 676-658-24 ATS (50.7%) against v1's 54.4%.

**Concept: Bayesian thinking (informally).** Prior + evidence produces an updated belief, and the more evidence we have, the less the prior matters. Ridge regression and prior blending are both practical versions of this. We don't need full Bayesian machinery (PyMC) for v1, but it's a natural v3 upgrade that gives uncertainty for free.

### Rung 3: Machine-learning layer (test it, don't assume it)

Feed matchup features (rating differences, unit-vs-unit mismatches, rest days, travel distance, altitude, conference game, week of season) into a **gradient-boosted tree model** (LightGBM) that predicts the *residual* of the Rung 2 model.

**Concept: overfitting.** A flexible model can memorize noise in past games and look amazing in-sample while failing on new games. The defenses are walk-forward validation (below), few features, strong regularization, and the rule that **it ships only if it beats Rung 2 out of sample.** In sports, linear rating models often win, and that's fine.

### Rung 4: Situational adjustments
- **Manual overrides** (QB injuries, suspensions) via `manual_adjustments`: the market reacts to these and our stats don't know about them.
- **Rest/travel/timezone**, **altitude**, **weather** (totals).
- Each one is evaluated separately and kept only if it improves the backtest.

### Totals model (Next)
`pred_total = f(pace_home, pace_away, off/def efficiency, weather, dome)`, with the same ladder approach applied to points scored by each team.

## 3. Simulation: games and seasons

### Simulating a single game thousands of times
This is a reasonable idea, but whether it helps depends on *what* gets simulated.

**Concept: Monte Carlo.** You estimate a probability by randomly generating many possible outcomes and counting. Simulate 10,000 games, see the home team cover in 5,740, and the cover probability is ≈ 57.4%.

- **Simulating from our bell curve adds nothing.** If each simulated game just draws a margin from Normal(pred_margin, σ), 10,000 draws reproduce exactly what the formula `Φ(edge/σ)` gives instantly. Same answer, more compute.
- **Simulating the game's *structure* can add something.** A *possession/drive-level* simulator plays out a game: each team's drives end in TD, FG, punt or turnover with probabilities taken from its offense-vs-defense ratings, and pace sets the number of drives. Three things come out of that which a bell curve misses:
  1. **Key numbers**: margins cluster on 3, 7, 10 and 14 because scores come in 3s and 7s. That matters for half-point line decisions (−2.5 vs −3.5).
  2. **Margin and total together**: a fast, high-scoring game has wider margin swings. One simulation gives consistent spread, total and win probabilities.
  3. **Lopsided shapes**: big mismatches aren't symmetric bell curves.
- **The catch:** a drive simulator has many more moving parts to get wrong. In published work it rarely beats a well-calibrated ratings model on spread accuracy. Its edge is in the *shape* of the distribution.

**Recommendation:** for v1, get key numbers cheaply by replacing the plain bell curve with an **empirical margin distribution** (how real CFB margins scatter around a prediction, measured from history). Then try a drive-level simulator as a Phase 7 research experiment, which ships only if it improves calibration around key numbers or the totals model. (TASK-038 built it, and v1 kept the normal curve after all: see the result below.)

How it's built (TASK-038, D-139; `engine.core.probability.EmpiricalMargin`): a probability on every whole-number margin, the normal curve's density at it times a **key-number weight** for the margin's size (0 to 50; 1 beyond), renormalized. A weight is how often earlier seasons' games ended at that margin, either way, against how often a plain normal curve around their predictions expected it, `(observed + 25) / (expected + 25)`, the 25 pseudo-games pulling a rare size toward 1. The games are the ones the season's margin model was fit on, each at its fitted margin (so only seasons before the one predicted), and σ is still the margin model's. The weights go in `fitted_params` (`margin_weight_<n>`), so the API evaluates the distribution without the training stack. On a whole-number line the margin can land exactly on it: the push. A displayed cover or win probability leaves it out (P(cover | no push)), since a push is refunded and ATS win % and calibration leave it out too, and the side the model likes is the one likelier to cover, which near a key number can differ from the side the edge leans to (home by 2.4 against −2.5 when home by 3 is common). The backtest grades each row with the distribution its season predicted with.

**Result (TASK-038, D-139), pooled 2016–2023 validation, 5,954 games, `efficiency-v1.json` otherwise unchanged:** the weights find the key numbers (fitted for 2023: margin 3 lands 2.45× as often as the bell curve says, 7 2.28×, 10, 14, 17 and 21 1.3–1.6×, a tie 0.17×), but the Brier score of the cover probability is 0.2617 against the normal curve's 0.2611, and of the win probability 0.1823 against 0.1822. Calibration is about the same and poor under both: games the model gives 65%+ cover at 53%, those at 52.5–65% at 47–52%. The model is overconfident against the closing line, and that swamps anything the shape of the curve can add. So **v1 keeps `distribution: normal`**; the empirical distribution is built and can be tested again once a per-game σ (M19.2), or some other calibration of the displayed probability, brings the probabilities closer to the line. Market shrinkage didn't: M4.4 kept k = 1 (§ 4, D-141), so this comparison stands.

### Simulating seasons (definitely worth it)
Monte Carlo really earns its place here, because season outcomes are **path-dependent**: who makes a conference title game depends on the results of dozens of other games and on tiebreakers. There's no clean formula, but simulation handles it easily:

```
repeat 10,000 times:
    for each remaining game: draw a result using its win probability
    apply conference tiebreakers → title game participants → simulate title game
    record each team's final record, conference champion, (later) CFP field
aggregate → expected wins, P(8+ wins), P(conference title), …
```

- **Projected final records and conference title odds** (Next): straightforward once ratings exist.
- **CFP odds** (Later): needs a model of the 12-team selection (5 highest-ranked conference champions + 7 at-large by committee ranking). We'd approximate the committee from our ratings plus résumé features (record, strength of record from §7), validated against past rankings. Fun, but the committee is the noisiest part.
- **Concept: rating uncertainty within a season.** A team's true strength is uncertain too. Good simulations draw each team's rating once per simulated season (rating ± its uncertainty) before simulating games. Otherwise the odds come out overconfident: a team that's secretly overrated fails *all* its games together, not independently.

## 4. From predictions to picks

```
edge_pts   = pred_margin + spread_home          # >0 → like home, <0 → like away
raw_prob   = Φ(k × |edge_pts| / σ)              # what the pick rules read (min_prob)
model_prob = Φ(k_d × k × |edge_pts| / σ)        # prob our side covers, as displayed and stored
EV         = model_prob × payout − (1 − model_prob)
```

`k` is the market shrinkage and `k_d` the display shrinkage (both below; v1's k is 1). `k_d` calibrates the probability shown without moving which games are picked. At `k_d = 1` the two probabilities are the same.

Pick rules (tuned in backtest, not guessed):
- Recommend when `|edge_pts| ≥ threshold` **and** `raw_prob ≥ min_prob`. Within a season every game has the same σ, so `model_prob` rises with `|edge_pts|` and the two are one dial; v1 tunes the threshold and leaves `min_prob` at 0.5 (inactive). **v1 (TASK-039):** the threshold is tuned per season from {2, 3, …, 8} points, and 2016–2023 chose 6, 7, 7 and then 8 (the result is below).
- **Tiers:** A / B / C by edge bucket, where each tier's historical hit rate is shown in the UI. They don't change which games are picked, so they're fixed, not tuned: v1's are C 6, B 9, A 11 points, the tertiles of the validation picks' edges. A pick below C is allowed and has no tier. Confidence plays, with levels taken from the calibrated cover probability, are § 10.7.
- Skip early-season games where the prior still dominates, if the backtest says those picks don't perform. Not wanted for v1 (TASK-043, D-144): weeks 1–3 of the final v1's 2016–2023 validation went 151-138-4, **52.2% on 289 graded picks** (95% interval 46.5–57.9%), against 54.4% pooled, and weeks 10–12 were weaker still (49.1%). 289 picks can't tell 52% from 54%, and a skip read off this breakdown would be tuned on validation; a skip setting tuned on earlier seasons, like the threshold, is a later variant's to test.
- Never pick a game with an FCS team (D-047): `core.picks.pick_game` asks the sport's `pickable` first. Under the empirical margin (§ 3), a game whose liked side is the one the edge leans against is a pass.
- Re-evaluate when the line moves. A pick is locked to the line it was made at (`line_snapshot_id`), and a new line creates a new pick that supersedes the old one.

### Contest mode (generic pick'em; Splash is the default preset)
Pick logic reads the contest's `ContestRules` (see [03-data-model.md](03-data-model.md)), so nothing below is Splash-specific. For your league (4 picks/week from CFB + NFL, per-game kickoff lock, 1 point per win), it works out as follows:

- **No vig:** break-even is 50%, not 52.4%. Every pick only has to beat a coin flip.
- **Fixed number of picks:** instead of "everything above a threshold," we **rank the eligible slate by cover probability against the contest's line** and recommend the top N (4). The full ranking stays visible, so you can see how close #5 was.
- **Contest line vs market:** when the contest's line differs from current consensus (contest −3, market −5.5), the market's number is strong information by itself. The ranking combines the model's view with the contest-vs-market gap. This is the one edge that also works for games the model doesn't cover, like NFL before Phase 8.
- **Per-game locks:** each game locks at its own kickoff, so a Thursday pick can't be revisited Saturday. Lines can still move until kickoff, so the Contest screen shows when the line you'd get now differs from when you last looked.
- **Mixed sports:** until the NFL model exists, NFL games are ranked only on the contest-vs-market gap and labeled "no model."

**How the Contest page ranks a week (TASK-071, D-174; `engine/core/contest.py`):**
- **A game the model predicts** (CFB) ranks on its displayed cover probability against the contest line, `displayed_prob` at the edge `blended_margin + contest spread`, from the shown version's newest prediction: the same numbers `/slate` shows against the market's line.
- **A game with no model** (NFL) ranks on its **market-implied** probability. Take the market's line as the expected margin and ask how often the side the contest line favours covers the contest's number: `P = Φ(gap / σ_NFL)`, with `gap` the points the contest gives that side beyond the market and `σ_NFL = 13.5`. A 1.5-point gap is about 54%, 1 point 53%, 0.5 points 51%, and no gap 50% with no side. It is shown as approximate ("~54%"): NFL margins cluster on 3 and 7, so a half point across a key number is worth more than a normal curve says (a key-number version is roadmap Phase 8's).
- **Order:** probability, highest first; ties by edge (a no-model game counts as 0), then kickoff, then game. A game that has kicked off leaves the open ranking (its place before kickoff is kept) until every game has, when the whole slate is ranked again (D-095).
- **Top N:** the first `picks_per_period` games **with a model**, since the model's stored contest picks are CFB only (D-170) and the record grades exactly those. **Next best** is the first open game ranked below the Nth: "how close #5 was".

**Concept: the winner's curse in top-N picks.** If you rank 75 games by model edge and take the top 4, those 4 are disproportionately games where the model *overestimated* its edge: big errors float to the top. This is why picking a few games from a big slate needs **shrinking toward the market** (below) even more than threshold betting does. The backtest will measure it: we'll check the "top 4 per week" strategy's real hit rate against the hit rate its probabilities predicted.

### When you pick: end of week
You pick late in the week, near the closing line, which is the hardest line to beat. Since Splash's lines stay live until kickoff, they probably track the market closely too. So the **primary evaluation line is the closing line** (or the contest line, in contest mode), not the opener. Early-week edges that vanish by Friday don't help you. The backtest also reports results against opening lines, for anyone who bets early.

**Concept: shrinking toward the market.** When our model disagrees with the market by 10 points, the market is usually right: we've probably missed news. Many sharp bettors blend `final = k·model + (1−k)·market` and bet only when the *blended* number still clears the threshold. We'll test whether this improves pick ROI; it often does, by filtering out the model's wildest (and wrongest) takes.

**Concept: why shrinkage is one dial with the threshold.** The blended edge is `k × edge`, so "blended edge ≥ 3 at k = 0.5" picks exactly the games "edge ≥ 6 at k = 1" does. On ATS, k and the threshold can't be told apart. What k changes is the displayed cover probability, Φ(k·edge/σ). So k is tuned on the **cover Brier score** (the mean squared error of the displayed probability; lower is better) over the tuning seasons, and the threshold is tuned on ATS at that k (§ 9.2).

**Result (TASK-039, D-141), pooled 2016–2023 validation, 5,954 games, the same model settings:** with k tuned (it chose 0.1 to 0.3), ATS was **53.7% on 868 graded picks** (95% interval 50.4–57.0%, ROI +2.5%); at k = 1 it was **55.1% on 906** (51.8–58.3%, ROI +5.1%). § 9.6's bar keeps shrinkage only if its ATS is at least k = 1's, so **v1 fixes k at 1**. Shrinkage did make the probabilities far more honest: cover Brier 0.2500 against 0.2611, and one calibration bin off (55–57.5% predicted, 49.4% covered) against six at k = 1 (65%+ predicted, 53.3% covered). The calibration gate still fails at k = 1, so the go/no-go (M4.7) needs another way to calibrate the displayed probability.

**Concept: calibrating what's shown, on its own.** A probability is *calibrated* when the games it calls 60% cover about 60% of the time. Which games are picked depends only on the edge clearing the threshold, so the number shown next to a pick can be corrected separately. σ is the model's typical miss against the final score (about 16 points), but the market already prices most of what the model knows, so most of an edge against the line is noise. The **display shrinkage** `k_d` says how much of the edge to believe when showing a probability: `model_prob = Φ(k_d·k·edge/σ)`. The pick, its side, edge and tier, and the `min_prob` cut all read the blended margin before it. `k_d` is tuned per season on the cover Brier score over the tuning seasons, after the threshold (§ 9.2). It's a display-only version of k: k = 1 keeps the ATS result, and `k_d` makes the probability honest.

**Result (TASK-042, D-143), pooled 2016–2023 validation, the same 5,954 games:** `efficiency-v1.json` tunes `k_d` from {0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1}, and 2016–2023 chose 0.1, 0.25, 0.2, 0.15, 0.1, 0.15, 0.15 and 0.1. The picks are identical with and without it (499-407-9, 55.1%, ROI +5.1%), and the cover Brier falls from 0.2611 to **0.2500**. The calibration gate improves from six bins off to one, but **still fails**: 55–57.5% shown, 46.6% covered, on 131 games (+9.1 points). Of those 131 games, 59 are from 2017, the season that chose 0.25. With `k_d` the displayed probability is 50–55% for 95% of games, so a pick at an edge of 8 points shows 52–53%, against picks' 55.1% hit rate. With 131 games, a bin's hit rate has a standard error of about 4.4 points, so § 9.4's ±3 tolerance is tighter than the sampling noise of a bin near 100 games; the go/no-go (M4.7) reads this result.

**Concept: Kelly staking (Later).** Kelly sizes a bet proportional to edge: `stake = (p·(b+1) − 1) / b`. Full Kelly is far too aggressive given model uncertainty, so if we use it at all it'll be ¼ Kelly with a cap. Until the model proves itself, flat 1-unit picks.

## 5. Validation: how we know it works

**Concept: walk-forward backtesting and leakage.** To simulate reality, we "replay" history week by week: to predict week N of 2019, the model sees *only* data from before week N of 2019. Then it predicts, we score it, and we move to week N+1. **Leakage** is any way future information sneaks in, e.g. using season-total stats, a rating computed with the full season, or tuning hyperparameters on the test years. It makes backtests look amazing and live results look terrible. Our defenses:

- `as_of` timestamps on every feature row, and assertions that no input postdates the game.
- The harness drives everything by `(season, week)` and calls the same code path as production.
- **Split by seasons:** tune on 2014–2021, validate on 2022–2023, hold out 2024–2025 as a final exam that's looked at rarely. The **2026 season (in progress) becomes live paper trading.**

### Metrics we report for every model version
| Metric | What it tells us |
|---|---|
| MAE / RMSE of margin | Raw accuracy (compare to closing line on the same games) |
| ATS win % vs opening and vs closing lines | Would picks have made money? |
| ATS win % by edge bucket (0–1.5, 1.5–3, 3–5, 5+) | Do bigger edges win more often? If not, the edge isn't real |
| Units / ROI at −110 | Profit view |
| **Calibration**: predicted cover prob vs actual hit rate | Are our probabilities honest? |
| Avg **CLV** of picks | Are we beating the closing number? |
| Breakdown by week-of-season, conference tier, spread size | Where the model is strong or weak |

**Concept: why opening vs closing lines both matter.** The **closing line** (right before kickoff) is the most accurate number, since it has absorbed all the news and sharp money. Beating closing lines in a backtest is the gold standard. But in real life you bet *earlier*, closer to the **opening/early-week line**, which is softer. So we evaluate against both: closing tells us if the model is truly smart, and opening tells us if it's practically profitable. Since you pick late in the week, closing (and contest lines) are what we optimize for.

### Go / no-go to "production"
A model version becomes `production` only if, on the validation seasons:
1. Margin MAE is within ~0.5 pt of the closing line (or better),
2. ATS win % on qualifying picks is > 52.4% vs **closing** lines with a monotonic edge-bucket trend,
3. Calibration error is small (predicted 58% ≈ actual 55–61%),
4. Results are consistent across seasons, not driven by one lucky year.

(For contest-only use, 50%+ would technically be enough, but we hold the stricter sportsbook bar so a "production" model means something.)

## 6. Config-driven models & the model lab

### Every model is a spec
To make "create and customize a model in the UI" possible, and to make versions reproducible, **a model is fully described by a declarative `ModelSpec`** (a pydantic model, stored as `model_versions.spec`). The code is a generic engine that reads the spec. The v1 shape (`engine/core/spec.py`, D-130):

```yaml
spec_schema_version: 1      # which shape this spec has
base: efficiency            # rating family: power | efficiency | (later) ml-residual
inputs:                     # which opponent-adjusted stats to rate (power takes none)
  - {stat: pass_epa_per_play, weight: fit}
  - {stat: rush_epa_per_play, weight: fit}
  - {stat: success_rate, weight: fit}
  - {stat: rush_success_rate, weight: 0.0}   # excluded
hyperparameters:
  ridge_alpha: 150
  recency_half_life_weeks: {tune: [4, 6, 8]}  # the backtest picks one per season
  margin_cap: 28
home_field: fit             # or a fixed number, e.g. 2.0
prior:
  components: [last_season, returning_production, talent, recruiting]
  regression: 0.3           # how far last season's rating moves toward the mean
  weights: fit
  decay: {type: fitted}     # or {type: linear, zero_at_week: 8}
distribution: empirical     # or normal
picks:
  min_edge_pts: 3.0
  min_prob: 0.55
  market_shrinkage_k: 0.7
  tiers: {A: 5.0, B: 3.5, C: 2.5}
```

Each weight is either **`fit`** (learned from data by the backtest) or **fixed** at a number you choose. A setting (a hyperparameter, prior or pick-rule number) is a number or `{tune: [...]}`, the candidates the backtest chooses between using earlier seasons only (§ 9.1). A model is built from the spec once each tuned setting is fixed to one candidate. The spec's JSON Schema generates the model-builder form in the UI, so the form can never offer an option the engine doesn't support. Each `stat` names an entry in the input registry (§ 10.6), which holds its label and plain-English definition. An id is one metric and split (`pass_epa_per_play`), and offense and defense are both rated from it. The spec has no name: a version's name lives on `model_versions`, so renaming a model never changes its spec.

### Two kinds of numbers: settings vs learned weights
**Concept: hyperparameters vs parameters.** *Parameters* (weights) are what the model **learns** from data: "1.0 EPA/play is worth 28 points," "home field = 2.3." *Hyperparameters* are settings **you choose** that control how learning happens: the ridge `alpha`, the recency half-life, the margin cap. The backtest tunes hyperparameters by trying values and keeping the best on the validation seasons.

- The spec holds your choices (hyperparameters and any fixed weights).
- `model_runs.fitted_params` holds what the model learned. The **"View weights" screen** shows both, side by side, with plain-English labels.

### The lab workflow
1. **Clone** the production model (or any version) into a new `dev` version.
2. **Edit** the spec in the form: drop a stat, fix home field at 2.0, change the prior decay.
3. **Run backtest**: the API queues a run and triggers the GitHub Actions `backtest` workflow. A few minutes later the report appears.
4. **Compare** it against production on the same games: metrics, calibration, record by edge bucket.
5. **Promote** it to `candidate`, then `production`, only if it passes the go/no-go gates (the UI shows a checklist).

**Concept: backtest overfitting.** This is the main danger of a model lab. Try 50 variants and keep the best, and you've partly found the variant that got luckiest on those seasons, not the best model. Statisticians call it "multiple comparisons," or the garden of forking paths. Our protections:
- **Holdout seasons stay locked.** Day-to-day comparisons use validation seasons only. A holdout evaluation happens only at promotion, and the lab records each time it's used.
- **The lab shows how many variants have been tried** since the last production model, as a reminder to be skeptical of small improvements.
- **Prefer simple wins.** A variant that improves by 0.05 points of MAE after 30 tries is noise. We'll eventually put a rough significance check on comparisons.
- **Hand-set weights are for learning.** Fixing a weight by gut usually underperforms fitting it, and the backtest will show you that. That's a feature: it's one of the fastest ways to build intuition.

### Engineering contract
Every model implements the same interface, so backtests, production runs, the lab and the API treat them identically:

```python
class RatingModel(Protocol):
    def fit(self, games: GameHistory, as_of: datetime) -> Ratings: ...

class GamePredictor(Protocol):
    def predict(self, game: GameContext, ratings: Ratings, as_of: datetime) -> Prediction:
        """Returns pred_margin, margin_sd, home_win_prob, drivers."""
```

- `drivers` is a list of `(label, points)` contributions, such as "Home pass offense vs away pass defense: +3.1". The UI renders it as "why this pick."
- Models are pure functions of their inputs + `spec`. Same inputs + same spec give the same output, which is what makes versioning meaningful.
- The light "rating → prediction" math and `ModelSpec` validation live in `engine.core`, so the API can run hypothetical matchups and validate lab specs without the training stack.

## 7. Rankings beyond the betting model: seasons, programs, coaches

Built in Phase 6, after the betting model. Everything here reuses the rating machinery above; what changes is the question being asked.

### Two questions a ranking can answer
- **Predictive:** "who wins on a neutral field next week?" These are the weekly power ratings from §2. They weight recent games more and use only data from before kickoff.
- **Retrospective:** "who had the best season?" This has two versions:
  - **Best team (hindsight rating):** one rating fit on the whole season at once, every game weighted equally, no preseason prior blending. Because it looks back from the end, a September game is judged with the opponent's *final* strength, not the guess at the time.
  - **Best résumé (strength of record):** given a team's schedule, how likely is it that a benchmark team (the 25th-best that season) would have done at least as well? A 15-0 run against a hard schedule might be a 0.3% feat; 11-2 against a soft one might be 21%. Rank by that probability, lowest first. This is roughly what the CFP committee rewards, so the CFP odds model (§3) reuses it. From Phase 5 it's also computed every week with the predictive ratings (§ 10.5); the season-final version here reuses that code with hindsight ratings.

**Concept: retrodiction vs prediction.** Using the whole season to rate a team is fine when the question is about the past. It's leakage the moment a prediction uses it (§5). So hindsight ratings are their own *kind* of rating, stored separately, and the backtest harness and production predictions are tested to refuse them. The next season's preseason prior keeps using the predictive end-of-season rating, so the betting model's code path never touches hindsight ratings.

**Concept: Poisson binomial.** The chance of winning at least *k* of *n* games, where each game has its own win probability, has an exact answer. You build it up one game at a time (a small dynamic program), so strength of record needs no simulation.

### Comparing across seasons and eras
A rating means "points better than the average FBS team *that season*." Two things make +25 in 2008 and +25 in 2024 not quite equal: scoring environments change (2010s offenses widened margins), and the "average FBS team" changes as FBS grows. So history shows two scales:
- **Raw rating** (points), for comparisons within an era.
- **Within-season z-score / percentile**: `(rating − season mean) / season SD`, for comparisons across eras. A +2.8 z-score is "about as dominant relative to its season" whatever the year.

### Programs over a period
A program ranking summarizes its season-final hindsight ratings over a chosen span: all time (back to the history start year), the last N seasons, or a custom range such as a conference era. It reports average rating (the default sort), peak season, worst season, and top-10 finishes. These are aggregates of stored ratings, so they're views.

### Coaches
- **Raw ratings credit the coach for the program.** Alabama's baseline is not Vanderbilt's, so a coach's average team rating mostly measures where they work.
- **Value over expectation** is the default measure. For each season, `hindsight rating − preseason prior` (the §2 prior: last season regressed toward the mean, returning production, talent, recruiting). Average it over the coach's seasons. A positive number means their teams kept playing better than the roster and history predicted.
- **Why not compare before and after the hire?** Regression to the mean. A coach who inherits a fluke bad year looks like a turnaround artist for free. The prior already expects that rebound, so it doesn't give credit for it.
- **Shrink short tenures.** Four great seasons is weaker evidence than seventeen good ones. Pull each coach's average toward zero by an amount based on seasons coached, the same idea as ridge regression (§2).
- **The recruiting judgment call.** The prior includes talent and recruiting, but recruiting is partly the coach's own work, so controlling for it removes credit they earned. Show both: *controlling for recruiting* (coaching only) and *crediting recruiting* (a prior without talent or recruiting, so roster-building counts).
- **Partial seasons.** Mid-season firings and interim coaches need games attributed to the coach who coached them. Partial seasons count by the share of games coached, and tiny interim stints are shown but flagged as too small to judge.
- **Cheap extras for the coach page:** record against the spread, and record in close games (one score or less), which is mostly luck and worth showing as such.

### How far back
Scores go back to the 1800s; the play-level stats behind the efficiency model only go back to about the mid-2000s (exact year confirmed in Phase 1). Seasons before that use a **scores-only** hindsight rating (Rung 1 from §2, which works unchanged), and the UI labels which kind each season uses. Games and coach data are season-level API calls, so going back to the 1970s costs roughly 50–100 calls.

## 8. Learning path (you'll build these alongside the phases)

1. **Notebook: explore the data.** Margin distributions, home-field advantage over time, closing-line accuracy.
2. **Notebook: build Rung 1 by hand.** Least-squares ratings for one season, then see the ratings and residuals.
3. **Notebook: from ratings to probabilities.** σ, the normal CDF, and a first calibration plot.
4. **Backtest harness**: Rung 1 walk-forward over 2014–2023, then read the report.
5. **Rung 2**: ridge, priors, blending, and comparing reports.
6. **Pick logic + thresholds**: edge buckets, market shrinkage.

Recommended reading as we go: *The Logic of Sports Betting* (Miller & Davidow); Bill Connelly's SP+ methodology write-ups; CFBD blog tutorials (their opponent-adjusted stats and ridge regression posts follow this approach closely).

## 9. Evaluation protocol (fixed 2026-10-07)

This section fixes how every model version is judged. It wins over § 5 where the two differ: it replaces § 5's season split and turns "monotonic edge-bucket trend" and "consistent across seasons" into numbers (D-076, D-077). § 5's metric list and § 6's holdout and variant-counter rules still apply. Everything here runs through the walk-forward harness, the same code path as production.

### 9.1 Seasons

| Seasons | Role | Why |
|---|---|---|
| 2014 | Warm-up only: ratings are computed, nothing is scored | The preseason prior needs last season's final rating, and the lake starts in 2014 |
| 2015 | Tuning only | The first season with a full prior. It gives the 2016 evaluation something to tune on |
| 2016–2023 | Validation, rolling-origin (below) | Eight seasons, about 1,200 qualifying picks |
| 2024–2025 | Holdout, locked | The final exam, run only at promotion |
| 2026 | Live paper trading | From the end of Phase 3 |
| 2027 | First fully live season | The roadmap's real target |

**Concept: rolling-origin validation.** To score validation season Y:
1. Choose the settings (hyperparameters and pick rules) using only seasons 2015 through Y−1.
2. Fit the learned weights only on games played before the one being predicted.
3. Predict Y week by week, then move on to Y+1.

Every validation prediction is a true out-of-sample prediction, made with settings chosen without seeing that season. Eight seasons of that is about four times the evidence of § 5's two-season split. With ~300 picks, a win % has a standard error of about ±3 points, so 52.4% and 55% look alike; with ~1,200 it's about ±1.5. The costs: settings are re-tuned eight times, and 2016's settings are tuned on 2015 alone, so they're noisier. Both are accepted.

The **pooled validation result** is all 2016–2023 predictions taken together. It's what the Performance and Lab screens label "Validation 2016–2023".

**Holdout.** At promotion, settings are tuned on 2015–2023 and the candidate runs once on 2024–2025. The harness refuses holdout seasons unless it gets a holdout flag and a written reason, and it records every holdout run, so the Lab can show how often the final exam has been opened. A failed holdout sends the candidate back. The next variant may not be tuned to fix the holdout specifically, because that turns the holdout into another validation set.

### 9.2 Leakage rules

**Concept: leakage**, again (§ 5): any path by which information from after kickoff reaches a prediction. Each rule below closes one path, and each gets a test ([02 › Testing strategy](02-architecture.md#testing-strategy)).
- **Unit of work is (season, week).** Ratings "entering week N" use only games that finished before week N. Feature rows carry `as_of`, and the harness asserts no input postdates it. The feature tables set `as_of` to the week's first kickoff and count a game as finished 4 hours after its own kickoff, and the rebuild fails if a row reads a game that didn't finish by its `as_of` (D-127).
- **The postseason is one week.** CFBD files every bowl and CFP round under postseason week 1, so the harness scores it as one unit with one `as_of`, the first bowl's kickoff: a later CFP round is predicted from the ratings entering the bowls, not from the rounds before it. That's leak-free but slightly stale for the last few games (D-131). Production rates it the same way: each Sunday until the last game, the weekly job re-rates postseason week 1 at that same `as_of`, so the ratings never change and the CFP games are predicted once their teams are known (D-150).
- **A CFP round can be predicted after the rounds before it** (D-151). The data has no round names, so a postseason game's `round` comes from the bracket's shape: 1 + the highest round of any earlier game of its week either team played. Bowls and the first CFP round are round 1, the 4-team title game round 2, the 12-team quarterfinals, semifinals and title game rounds 2–4. The feature tables carry a row per team per round, each with its own `as_of` (the round's first kickoff) and checked like any week. A spec's `postseason: rounds` makes the harness fit each later round at its own `as_of`, on every game finished by then, the earlier rounds among them; round 1 and the regular season are predicted exactly as with `one_week`, the default. On 2016–2023 it changes only the eight title games: postseason MAE 14.18 vs 14.20, −0.01 (−0.04 to +0.01), no clear harm, so it's adopted. Live, `engine rate` and the weekly job rate a `rounds` version the same way, storing the round as the postseason `week` (D-161). The job rates the highest round with a game still to come whose teams are both known, not the round of the earliest kickoff: bowls are round 1 and run past the quarterfinals. A Sunday run can't count games played between that Sunday and the round's `as_of`, as the backtest does, so live ratings can be up to a few days of bowls behind it. v1 stays `one_week` until a `rounds` version runs live (TASK-063).
- **Learned weights are fit on seasons before the one being predicted** (an expanding window). This covers the margin-model coefficients, prior weights, decay curve, σ and the empirical margin distribution. They are refit once per season; team ratings update weekly.
- **Preseason inputs** (talent, returning production, recruiting) use the values published before that season.
- **Market lines are targets and pick-time inputs, never rating features.** Market shrinkage blends with the line being evaluated, which is known at pick time. No rating or margin model trains on lines.
- **Other systems' ratings (SP+, FPI, Elo and the other computer rankings of § 11.6) count only with values published before the game.** As benchmarks, a season-final value makes the comparison a "hindsight benchmark" that can't count as a baseline the model beat. As optional model inputs (D-146), a source enters a prediction or a backtest only for weeks where we hold a value with an `as_of` before that week's kickoff: a snapshot we took, or a dated archive. A season-final value never enters.
- **Hindsight ratings (§ 7) are never read** by the harness or by production predictions.
- **Weather uses forecast snapshots only.** Seasons without snapshots run the totals backtest without weather (D-040).
- **Tuning targets:** model settings are tuned to minimize margin MAE, not ATS. ATS is far noisier, and tuning on it overfits faster. Pick rules are tuned after them, on the rows those settings produce (TASK-039, D-141): market shrinkage k on the cover Brier score of every eligible tuning-season game (on ATS it is the same dial as the threshold, § 4), then the thresholds (min edge, min cover) on ATS against closing lines over the tuning seasons, only on choices backed by at least 200 graded picks (with none, the one with the most picks, flagged in the report), with the display shrinkage at 1; then the display shrinkage `k_d` on the cover Brier score at those rules (TASK-042, D-143: it changes only the probability shown). Tier thresholds don't change which games are picked, so they are fixed, not tuned.

### 9.3 Lines, games and grading
- **Closing line (backtest):** from CFBD `/lines`, the "consensus" provider's spread when present, otherwise the median spread across providers. Each game records which source it used. The **opening line**, for CLV and opening-line picks, comes from the books that quoted both an opener and a close for the game: their opener and their own close, each by the same consensus-else-median rule, so CLV compares one set of books with itself. Consensus never quotes an opener, and in the lake only Bovada, DraftKings and ESPN Bet do, from 2021 (partly until 2023), so validation seasons 2016–2020 have no CLV (TASK-031, D-132). Live, the `game_market` view's closing line is CFBD's untimed `closing` row (a pull at or after kickoff) when present, else the last snapshot *that quoted a spread* before kickoff (or before the end of `game_date` in Eastern time when the kickoff is TBA), and NULL until that cutoff has passed (D-120).
- **Eligible games:** FBS vs FBS with a final score and a closing line, for both MAE and picks (no picks on FBS-vs-FCS games, D-047). Postseason games are included and also reported on their own.
- **Pushes** count in records (W-L-P), are left out of win % (31-24-1 is 31 / 55 = 56.4%), and earn 0 units.
- **Units** are priced at −110: a win is +1.0u, a loss −1.1u. ROI = units won ÷ units risked.
- **Contest backtest:** historical contest lines don't exist, so closing lines stand in for them, with the Splash rules (4 picks a week, push = 0).
- **CLV in the backtest** is measured on picks made at the opening line, against the close. Picks made at the close have CLV 0 by definition. Live CLV is measured from each pick's own snapshot.

### 9.4 Metrics and targets

"Gate" means a target in the go/no-go to `production` (§ 5). The other rows are reported on every backtest.

| Metric | How it's computed | Target | Gate? |
|---|---|---|---|
| Margin MAE vs the closing line | Pooled validation: model MAE − closing-line MAE, on the same games | ≤ +0.5 pts | Gate |
| Margin RMSE | Same games | Reported | — |
| ATS win % vs closing | Qualifying picks, pooled validation, pushes excluded, 95% interval shown | > 52.4% | Gate |
| Edge trend | For every eligible game: does the edge side cover, regressed on the edge size (logistic regression). The § 5 buckets (0–1.5, 1.5–3, 3–5, 5+) are shown alongside | Slope's 95% interval above zero. One bucket may dip | Gate |
| Consistency | ATS per validation season | No more than 2 of 8 seasons below 50%, and pooled ATS stays > 52.4% with the best season removed | Gate |
| Calibration | The cover probability the app displays (after market and display shrinkage, § 4), in 2.5-point bins from 50–52.5% up to 65%+ | Every bin with ≥ 100 picks within ±3 points of its actual hit rate | Gate; it also turns off the "uncalibrated" label everywhere |
| Avg CLV | Opening-line picks against the close | > 0 pts | Reported; ≤ 0 is a warning |
| ROI | Units at −110 | Reported (it follows from ATS) | — |
| Win % by pick bucket | Picks only: 2.5–3.5, 3.5–5.0, 5.0–7.0, 7.0+ | Display only | — |
| Contest top 4 | Each week's top 4 by cover % against the close, pooled | Hit rate > 50%. Average predicted cover minus actual hit rate ≤ 3 pts | Reported. A larger gap is the winner's curse (§ 4) and calls for more shrinkage |
| Win probability | Brier score of `home_win_prob` vs the market-implied probability | Reported | — |
| Breakdowns | By week of season, conference tier, spread size, favorite/underdog | Reported | — |
| Holdout (at promotion only) | 2024–2025, ~260 picks | ATS > 50% and MAE gap ≤ +0.5 | Promotion check. With so few picks this can catch a broken model but can't prove a good one |

The design fixture shows v1.0 in production while its calibration table is overconfident at the top (62.5% predicted → 58.9% hit). Its published summary (D-189) gives those bins 520 and 310 games, so the gate is `fail` and the app shows the "uncalibrated" label, quoting the failing bin with the most games, 62.5% → 58.9% (D-190). The fixture is illustrative, and real numbers replace it.

### 9.5 What "beats" means

**Concept: paired comparison and the bootstrap.** To compare model A with baseline B:
1. Score both on exactly the same games and take, per game, the difference in absolute error.
2. Resample whole **weeks** with replacement 10,000 times, recomputing the mean difference each time.
3. If the middle 95% of those means lies entirely below zero, A beats B. If the interval includes zero, the gain could be luck.

Why weeks: games in the same week share news, weather and line moves, so treating them as independent overstates certainty. The same procedure applies to ATS comparisons, on win %.

### 9.6 The baseline each phase must beat

| Phase | What's new | Must beat | Bar |
|---|---|---|---|
| 0 | Nothing modeled | — | — |
| 1 | Data pipeline | — | Records the benchmark: closing-line MAE for 2014–2025, the number every later phase is compared with. Data-quality checks pass. **Recorded 2026-10-20 (TASK-021, commit `a78e0e3`): 12.38 points pooled over 9,085 final FBS-vs-FBS games**, by season from 11.81 (2025) to 13.05 (2016); notebook #1 (`python/notebooks/01-explore.py`) has the table. CFBD's `consensus` line stops in late 2023, so 2024–2025 use the median across books (§ 9.3) |
| 2 | Rung 1 power ratings | Home-field only (home by the fitted home-field value), and last season's final ratings carried over | Lower MAE than both on pooled validation (§ 9.5). The closing line and SP+/FPI are reported alongside, but beating them isn't required yet. **Met 2026-10-26 (TASK-033, D-134), `engine/specs/power-v1.json` over 5,954 games: MAE 13.29 against home field only 16.51 (difference −3.22, 95% interval −3.54 to −2.88) and last season carried over 15.06 (−1.77, −2.03 to −1.50)**; the closing line is 12.43 (+0.86). SP+ and FPI have no game to compare: every staged rating is season-final, so each is a hindsight benchmark |
| 3 | Rung 2 (v1): efficiency ratings, priors, margin model, pick rules | Rung 1 | Lower MAE than Rung 1 (§ 9.5) **and** every gate in § 9.4. Market shrinkage stays only if validation ATS with it is at least as good as without it (k = 1). **Not met 2026-10-31 (TASK-043, D-144).** Final v1 (`engine/specs/efficiency-v1.json`, spec hash `50d9e5812819`), pooled 2016–2023, 5,954 games, run `backtests/20261031T043227249121Z-50d9e5812819`: against Rung 1 (`backtests/20261031T043229165788Z-064e84947bdf`) MAE 13.05 vs 13.29, −0.24 (95% interval −0.41 to −0.08), a win (weeks 1–3 −0.51, −1.04 to −0.02). The four prior components against last season alone with the fitted decay (`efficiency-v1-last-season-prior.json`, `backtests/20261031T043228056261Z-a3db08a12b8b`): −0.05 (−0.12 to +0.01), weeks 1–3 −0.16 (−0.44 to +0.12), not a clear win but not a loss, so v1 keeps the four (§ 2 › Preseason priors). Gates: MAE gap +0.63 (+0.50 to +0.75), **fail**; ATS 54.4% on 630-528-19 (51.5–57.3%, ROI +3.9%), pass; edge trend slope +0.021 (+0.007 to +0.036), pass; consistency 2 of 8 seasons below 50% (2017 46.3%, 2019 49.4%) and 54.2% without 2020, pass; calibration **fail**: 55–57.5% shown, 46.5% covered on 142 games (+9.3). `ridge_alpha` from {1, 2, 3, 5, 8} chose 5, 3, 3, 3, 2, 2, 2, 2. Week of season (MAE gap, picks' win %): weeks 1–3 +1.14, 52.2% on 289; 4–6 +0.57, 56.6%; 7–9 +0.40, 59.9%; 10–12 +0.53, 49.1%; 13+ +0.44, 58.0%; postseason +0.88, 51.3%. Conference tier: Power 4 vs Power 4 +0.47, 52.0%; Power 4 vs G5 +0.95, 56.9%; G5 vs G5 +0.69, 55.1%. Holdout 2024–2025, opened once (`backtests/20261031T044034859090Z-50d9e5812819`, settings tuned on 2015–2023): ATS 47.3% on 86-96-3 (40.1–54.5%), **fail**; MAE gap +0.61 (+0.39 to +0.84), **fail**. v1 is not promoted: the owner paper-trades it as `candidate` through 2026, with the "uncalibrated" label shown |
| 4 | No model change (the web app) | — | The app shows exactly what the engine computed: API values equal engine output for the fixture and for each live week |
| 5 | Season simulations | The same simulation with ratings frozen at the preseason prior | Lower Brier score (the mean squared error of a probability; lower is better) for final win totals and conference-title odds, measured at weeks 4, 8 and 12 of 2016–2023 |
| 5 | CLV, weather flags, manual adjustments | — | Information only. Adjusted and pure-model results are tracked separately, with no gate |
| 5 | Unit ratings, opponent-removed stats, SOS and SOR, for display (§ 10) | — | Correctness checks: unit contributions sum to the overall rating; our garbage-time-filtered EPA/play matches CFBD's on a fixture week; the opponent-removed views equal the lake's feature table on the fixture; exact SOR matches a 100,000-run simulation within 0.5 points |
| 5 | New model inputs from § 10 (M19.1) and a game-specific σ (M19.2) | Production v1 | Each input on its own: lower MAE (§ 9.5), with ATS and calibration no worse. σ: lower Brier score on cover probability, with calibration no worse |
| 5 | Confidence levels (§ 10.7) | — | On pooled validation, each higher level has a higher hit rate than the one below it |
| 6 | Hindsight ratings, résumé, programs, coaches | No predictive baseline: these answer questions about the past | Correctness checks: exact strength of record matches a 100,000-run simulation within 0.5 points; the leakage test proves predictions can't read hindsight ratings; efficiency and scores-only hindsight ratings are reported side by side for 2014–2025 |
| 7 | ML residual layer (Rung 3) | Production Rung 2 | Lower MAE (§ 9.5), with ATS and calibration no worse on validation |
| 7 | Totals model | The closing total | The spread gates applied to totals: MAE within +0.5 of the closing total, O/U win % > 52.4%, the edge trend and calibration |
| 7 | Drive-level simulator | The empirical margin distribution | Lower Brier score on cover probability for games whose line is within 1 point of 3, 7, 10 or 14, with overall calibration no worse |
| 7 | CFP odds | "The 12 best by our rating, with the 5 highest-rated conference champions in" | Lower Brier score on past committee selections |
| 8 | NFL model | NFL home-field only, and last season's ratings carried over | The Phase 2 and Phase 3 bars, against NFL closing lines. Until it passes, NFL contest games are ranked on the contest-vs-market gap only |

## 10. Ratings depth: units, schedule strength, confidence (added 2026-10-20)

From the owner's feature list of 2026-10-20 (F-46 to F-51 in [01 › Feature index](01-product.md#feature-index-ids-priorities-outcomes)). Most of this is computed for **display** first, and a piece enters **predictions** only when the backtest shows it helps (D-117). It's built in Phase 5 (M18–M19 in [08-tasklist.md](08-tasklist.md)), except the conference-tier test (§ 10.4, M4.1) and SOS (§ 10.5, M3.7), which v1 needs.

### 10.1 Shown vs used
Every stat below is computed for every team entering every week, with the same point-in-time rule as everything else (§ 9.2), so the Rankings time machine works on it too. Showing a stat never requires the model to use it. A `ModelSpec` lists the inputs that feed predictions, and each input stays only if the model beats the version without it (§ 9.5, § 9.6).

**Concept: descriptive vs predictive stats.** Some stats describe a season well and predict the next game badly. Turnover margin is the classic case: it explains a lot of past results and very little of future ones, because fumble recoveries are close to a coin flip. Yards per game describes how much a team gained but mixes in pace (more plays, more yards); yards per play doesn't. So the app shows plenty of stats and labels the noisy ones, and the model uses the stable ones.

### 10.2 Units and the metric catalog
The model rates each unit separately, then combines the units into the overall rating (F-46):
1. **Rate each metric** with the Rung 2 ridge fit (§ 2): every team gets an opponent-adjusted offense and defense number per metric.
2. **Convert to points** with the margin model (§ 2), whose coefficients say how many points of margin each unit is worth.
3. **Sum:** overall rating = offense + defense + special teams, each in points versus an average FBS team on a neutral field. The design fixture already works this way (Ohio State: +14.1 offense + 13.3 defense = +27.4), with special teams at 0 until it's rated. Because the parts add up exactly, the drivers waterfall (F-05) and the inputs explainer (F-50) can show where every point comes from.

How Rung 2 does it (TASK-038, D-139): each input is a unit. A team's offense in points is `Σ b_off·off` and its defense `Σ b_def·def` over the inputs, from the same blended ratings the prediction uses, so they sum to its rating in every week, prior-heavy weeks included (the prior is blended per stat and side). `engine rate` writes them to `team_ratings.off_rating`, `def_rating` and `components` (`{input id: {off, def}}`); special teams stays NULL. A prediction's drivers are home field (0 at a neutral site) plus two per input: the home offense against the away defense, `b_off·off_home − b_def·def_away`, and the away offense against the home defense, `b_def·def_home − b_off·off_away`, labelled from the input registry with "home" and "away" for the UI to name. They add up to the predicted margin exactly, with no remainder. The six v1 inputs overlap (overall, rushing and passing versions of two stats), so single drivers can be large and pull against each other while their sum is right; grouping them into rushing and passing units is a test for M19.1.

A unit the margin model doesn't use (say, line play) still gets an opponent-adjusted rating on its own scale and a percentile, shown as display only.

| Unit | Offense metrics (defense rates the same ones, allowed) | Source | Use |
|---|---|---|---|
| Overall | EPA/play, success rate, explosiveness (EPA on successful plays), explosive-play rate, yards per play, points per drive, points per game | advanced stats, plays, drives, box score | EPA/play and success rate are v1 inputs; the rest are display, tested in M19.1 |
| Rushing | rush EPA/play, rush success rate, yards per carry, explosive-run rate | advanced stats, plays | Rush EPA/play and success rate are v1 inputs |
| Passing | dropback EPA/play, pass success rate, net yards per attempt (sacks counted), explosive-pass rate, sack rate, interception rate | advanced stats, plays | Pass EPA/play and success rate are v1 inputs |
| Line play (offensive line, defensive line) | line yards, stuff rate, power success, sack rate; defense adds front-seven havoc | advanced stats, plays | Display; tested in M19.1 |
| Down and distance | standard-downs and passing-downs success rate, third-down conversion rate | advanced stats, plays | Display |
| Finishing drives | points per opportunity (drives that reach the opponent's 40), red-zone touchdown rate | drives | Tested in M19.1 |
| Havoc (defense) | havoc rate (tackles for loss, forced fumbles, interceptions and passes defended per play), split front seven and defensive backs | plays | Tested in M19.1 |
| Special teams | field-goal points over expected by distance, net punting, kick and punt return EPA, average starting field position | plays, drives | `team_ratings.st_rating`; tested in M19.1 |
| Pace and style | plays per game, seconds per play, standard-downs run rate | plays | Display; the totals model (F-11) reads pace |
| Turnovers | turnover margin, fumble-recovery rate | box score, plays | Display only, labeled "mostly luck" |

- **Garbage time** is left out wherever it can be. CFBD's advanced stats come filtered (TASK-018 pulls only that variant). Metrics we compute from plays use the same score-by-quarter thresholds as CFBD (confirmed from CFBD's docs at M18.1), and a test checks that our filtered EPA/play matches CFBD's on a fixture week. Box-score stats (points and yards per game) can't be filtered, so they're display only and labeled as unfiltered.
- **Thresholds that are definitions, not fits** (what counts as an explosive play, what counts as a scoring opportunity) are set at M18.1's plan gate and recorded in the input registry (§ 10.6).
- The catalog will grow; the owner may add metrics. Each one is a registry entry plus a feature column.

### 10.3 Opponent-removed stats
**Concept: taking the team out of its opponents' numbers.** Ohio State's offense gains 480 yards a game. Is that good? Compare it with what its opponents' defenses allow everyone else: in their games *not* against Ohio State, they allowed 352. Ohio State's offense was 128 yards a game better than those defenses' typical opponent (F-47). Leaving Ohio State's games in would let its own 480 inflate "what these defenses allow" and make it look worse than it is.
- Computed per metric, for offense and defense, entering each week: the team's average, its opponents' average with games against the team removed, and the difference (plus the ratio, for count stats).
- It's opponent adjustment one level deep: it can't see that the opponents' other opponents were weak too. The ridge fit (§ 2) solves every level at once, so ridge ratings are what predict, and the opponent-removed numbers are the version you can check by hand. The team page shows both; the opponent-removed version is tested as a model input in M19.1.
- They're aggregates of per-game facts, so in Postgres they're SQL views (hard rule 1), with a test that the views match the lake's feature table on the fixture.

### 10.4 Shrinking toward the right average: conference tiers
**Concept: what ridge shrinks toward.** Ridge (§ 2) pulls every team toward the FBS average until the data says otherwise. In September a G5 team that beat two weak opponents by 40 gets pulled toward "average," but the average G5 team is well below the average Power 4 team, so the anchor is wrong and early-season G5 ratings run high. Shrinking toward the team's tier (Power 4, G5, FCS) fixes the anchor. In the ridge fit that means adding unpenalized tier terms, which the non-conference games estimate.
- `ModelSpec` option `shrink_toward: zero | tier | conference`. `conference` gives each conference its own level, but it needs enough non-conference games to estimate (about 4 per team, mostly in September), so it may be too noisy. The backtest decides.
- The preseason prior (§ 2) can carry the same tier term.
- The tier map is per season (the Pac-12 counts as a power conference through 2023; Notre Dame counts as Power 4) and lives in `sports/cfb` code, not a table.
- M4.1 tests `tier` against `zero` for v1: the change is small, and early-season G5 ratings are a known weak spot of plain ridge. `conference` waits for M19.1.
- **Result (TASK-036, D-137), pooled 2016–2023 validation, 5,954 games, the specs otherwise identical:** `tier` MAE 13.15 against `zero` 13.34, a difference of −0.19 (95% interval −0.28 to −0.11), so `tier` beats `zero` and `engine/specs/efficiency-v1.json` uses it. The gain is where this section expected it: Power 4 vs G5 games 13.36 against 14.61, weeks 1–3 13.74 against 14.54. Against Rung 1 (`power-v1.json`) on the same games, Rung 2 with `tier` is 13.15 against 13.29, −0.14 (−0.30 to +0.01): the interval includes zero, so it isn't yet a clear win; § 9.6's Phase 3 bar is judged on all of v1 at M4.7. With `tier`, the prior regresses toward the tier's level, and the tier terms are the cross-tier games' estimate (about Power 4 +8.5, G5 −8.5, FCS −31.6 points entering 2019 week 10). The tier map is `engine/sports/cfb/teams.py`; `engine tiers --seasons 2014-2025` maps all 1,566 staged FBS team-seasons (790 Power 4, 776 G5).

### 10.5 Schedule strength: SOS and SOR every week
- **SOS (strength of schedule):** the average rating of the opponents a team has played, using ratings entering the current week, adjusted for where each game was played. Rankings and the team page show its rank (F-17, F-18). It's an aggregate of stored ratings, so it's a view (`team_schedule_strength`, M3.7). M18.4 adds remaining and full-season SOS (F-48).
- **SOR (strength of record):** the § 7 résumé measure computed every week instead of only at season's end: the chance that a benchmark team (the 25th best by the current ratings) would have at least this team's record against this team's schedule so far (F-48). It needs Φ and the Poisson binomial (§ 7), so the engine computes it in each model run and stores it as a model output tied to that run, like `season_simulations` (schema proposal at M18.4). Ranking by it is a view. M12.6's season-final résumé reuses the same code with hindsight ratings.
- **As model inputs:** tested in M19.1, with low expectations. Opponent-adjusted ratings already *are* a schedule adjustment, so SOS mostly counts it twice. SOR measures wins rather than strength, and the margin information is already in the ratings. Their real uses are the rankings, the résumé and the CFP committee model (§ 3).

### 10.6 One input registry
Every metric the engine can compute is registered once in `engine.core`: id, label, plain-English definition, unit, which direction is better, data source, garbage-time handling, first season available, and whether it's labeled noisy. `ModelSpec` inputs reference registry ids. The weights view (F-35), the model builder (F-38), the inputs explainer (F-50) and every unit display read their labels and definitions from it, so each metric is described in one place and the builder can't offer one the engine doesn't compute.

**Inputs explainer (F-50).** Lab › Inputs shows one card per input: what it is and how it's computed, why it matters (what it predicts, and how stable it is from week to week), whether this version uses it or it's display only, its learned weight in plain English ("one standard deviation better pass EPA/play is worth 2.1 points of margin"), its share of the spread in overall ratings, and the league distribution with a chosen team marked. The builder (§ 6) shows the same card beside each input's toggle.

### 10.7 Confidence plays
A confidence play is a pick the model is most sure of (F-49). The tempting version is a confidence score built from the edge, but that's just the edge again. The honest version: **confidence is the calibrated cover probability**, and the work is making that probability reflect everything that should make the model more or less sure.
- **Rating uncertainty:** in week 3, or after heavy roster turnover, ratings are rough, so the margin's spread should be wider and the cover probability closer to 50%. M19.2 makes σ game-specific (from each team's rating uncertainty, games played and prior weight) and keeps it only if calibration improves.
- **Size of the disagreement with the market:** very large edges are often missed news. Market shrinkage (§ 4) already handles this.
- **Agreement with other systems** (SP+, FPI): a candidate input, tested like any other, and only with values published before the game (§ 9.2).
- **Confidence levels** are bins of that probability, and each shows its backtest hit rate ("High: plays like this covered 59% in validation"). Each play lists its reasons: edge, rating certainty, line movement since the pick, agreement with benchmarks. Levels come from the stored `model_prob` and cutoffs in the spec and are never stored (hard rule 1). Whether levels replace the A/B/C edge tiers or sit beside them is decided at M19.3's plan gate.

### 10.8 Position-group ratings (research, moved to Phase 5 on 2026-11-01)
Rating quarterbacks, receivers, running backs and both lines from player-level data (CFBD's player PPA and usage endpoints) would let the model react to a missing starter without a manual adjustment (F-51). It's research in Phase 5, right after unit ratings (M19.6, was M16.5 in Phase 7; § 11.7): the player endpoints' call cost is estimated first, and it ships only if it beats production out of sample (§ 9.6).

## 11. Résumé, quads, matchup preview, computer rankings and many models (added 2026-11-01)

From the owner's list of 2026-11-01 (F-52 to F-59 in [01 › Feature index](01-product.md#feature-index-ids-priorities-outcomes)), decided in D-146 and D-147. The rule of § 10.1 holds: everything is computed for display, entering every week and point-in-time, and a piece enters predictions only when the backtest shows it helps. Built in Phase 5 after ratings depth (M20–M23 in [08-tasklist.md](08-tasklist.md)), except logos (MVP, M5.2) and the builder (Phase 7, M14).

### 11.1 Résumé ranking
**Concept: résumé vs strength, again.** A power rating asks "who would win next week?"; a résumé asks "who has done the most with their schedule so far?" A team that keeps winning close games against good opponents has a strong résumé and a merely good rating. § 7 and § 10.5 already define the résumé number, SOR. F-52 builds a ranking around it and shows the reasons:
- **Rank** by SOR, entering the chosen week. SOR is the résumé rating; no composite score is planned, because a weighted blend of the parts below would be one more set of weights with nothing to fit them to. If one turns out to be wanted, its plan gate decides how it's fit.
- **Game difficulty:** the chance that the benchmark team (the 25th best, as in SOR) would lose this game, given the opponent's rating entering the chosen week and the site (home field from the version's fitted value). It orders a team's wins and losses.
- **Best wins:** wins ordered by difficulty. **Best losses:** losses ordered the same way, the ones that cost least. **Bad losses:** losses a benchmark team would have won at least 80% of the time (the cutoff is set at M20.1's plan gate).
- **Offensive and defensive results:** per game, how the offense did against what that opponent's defense allows everyone else, and the defense likewise. It's § 10.3's opponent-removed difference computed per game instead of per season, in points per drive and EPA/play, with the season figure as their average. Unlike a rating it isn't regressed toward a prior, because the question is what happened.
- **Time machine:** at a past week, every game is judged with the ratings entering that week, so the résumé shows as it stood then. The season-final version reuses all of this with hindsight ratings (§ 7, F-26, M12.6).
- **Storage:** difficulty, best and bad results and quad records are aggregates of stored games and ratings, so they're views (hard rule 1). SOR is M18.4's per-run model output. The per-game offensive and defensive results are views over `team_game_stats` (M18.5).

### 11.2 Quad records
College basketball's NET sorts every game into four quadrants by the opponent's rank and the site, so a résumé reads as "4-1 in Q1 games." F-53 does the same.
- **Rank** is among FBS teams by the version's rating entering the chosen week. FCS opponents are always Q4.
- **Site shifts the cutoffs,** because a road game against #30 is harder than a home game against #30. The starting cutoffs are the NET's, scaled from its ~364 teams to FBS's ~136, and are finalized at M20.1's plan gate:

  | Quad | Home | Neutral | Away |
  |---|---|---|---|
  | Q1 | 1–11 | 1–19 | 1–28 |
  | Q2 | 12–28 | 20–37 | 29–50 |
  | Q3 | 29–60 | 38–75 | 51–90 |
  | Q4 | 61+, FCS | 76+, FCS | 91+, FCS |

- A smooth alternative, binning games by § 11.1's difficulty instead of rank tables, is offered at the plan gate. It carries the same idea without cliffs at the cutoffs.
- **As a model input** (M20.5), with low expectations, like SOR (§ 10.5): a quad record counts wins and throws away the margins the ratings already use. The input is point-in-time: entering week N, games before week N are binned with the ratings entering week N.

### 11.3 Pick preview
F-54 puts the whole matchup on one panel of Game Detail. It needs no new model math; every number is already stored or is a view:
- The Number's figures (model line, cover and win probability), plus the confidence level and its hit rate (F-49).
- The two teams side by side: overall, offense, defense and special-teams ratings with ranks; unit and position-group ratings with percentiles; SOS, SOR, résumé rank and quad records; best wins and most important results (§ 11.1); and computer rankings (§ 11.6).
- **Best matchups:** the unit pairings with the largest share of the predicted margin (each side's offense against the other's defense, per unit), read from the prediction's drivers (§ 10.2). They add up to the margin, so the preview and the drivers waterfall can't disagree.
- **Why, in plain sentences:** the top drivers, each rendered from a template ("Ohio State's pass offense against Purdue's pass defense: +6.4"). No LLM; Claude-written summaries stay F-39.
- An upcoming game shows values entering its week. A finished game shows them frozen at kickoff, as Game Detail already does.

### 11.4 Every input visible
F-55 makes the team page show everything the model could know about a team entering the chosen week: each registry input (§ 10.6) with its raw value, opponent-adjusted rating, percentile, whether the selected version uses it, and its contribution in points (`team_ratings.components`). Derived inputs are included: the prior's parts (last season's rating, returning production, talent, recruiting) and its remaining weight, the tier term (§ 10.4), SOS and SOR, quad records, computer rankings and position groups. Some of these, the prior's parts in particular, aren't stored per team and week today, so M21.1 proposes where they go (schema change: stop and ask). The labels come from the registry, never from `web/`.

### 11.5 How the model works, in the app
F-56 is a Lab page that walks through the pipeline (data → ratings → margin → probability → pick → grading) with the selected version's live numbers from its spec and `fitted_params`: home field, the prior's weight this week, the ridge strength, the margin model's coefficients, σ, market shrinkage and the pick thresholds. It ends with a worked example on one of this week's games, from ratings to cover %. The prose comes from [model-guide.md](model-guide.md), kept in one place so the page and the guide can't drift; how is decided at M21.6's plan gate.

### 11.6 Computer rankings
**Concept: ensembling.** Systems built differently make different mistakes, and a blend of several independent forecasts often beats each one, which is why composites like Massey's exist. The catch for betting: the market already watches these systems, so any edge from them will be small. Each source has to earn its place like any input.
- **Sources:** CFBD's SP+, FPI, Elo and SRS to start. A survey (M22.1) lists others (for example Massey's composite and the systems inside it), with whether each keeps dated weekly history, its terms of use and robots.txt, and the effort to scrape it. The owner picks which to collect.
- **Shown** on the team profile and the pick preview with each source's rank, rating and as-of date, beside ours. F-23's comparison view (M10.7) reads the same data.
- **Optional inputs:** each source is a registry input (`ext.sp_plus`, `ext.elo`, …), off by default. A model version turns on any set of them (D-146), so the owner can keep models with and without them side by side (§ 11.8).
- **Point-in-time is the hard part** (§ 9.2). A source enters a backtest only for weeks where we hold a value published before kickoff. CFBD's Elo appears to come by week (confirmed at M22.1). For a source with only season-final values in CFBD, we snapshot it weekly into the raw lake from now on, and look for a dated archive to scrape. Every week not snapshotted is lost for good, so the snapshot task (M22.2) can run before the rest of Phase 5. A backtest of a model using a source covers only the seasons the source covers, and the report says so.
- **In production,** a missing or stale value (`as_of` older than the source's usual publishing day) fails that model's weekly run loudly rather than predicting with an old number. A scraped source that breaks stops only the models that use it.

### 11.7 Position groups, sooner
F-51 moves from Phase 7 to Phase 5 (M19.6), right after unit ratings (M18.3), at the owner's request (D-146). The research rules of § 10.8 are unchanged: estimate the player endpoints' call cost first and get the owner's OK, then rate position groups (QB, running backs, receivers, both lines) entering each week, show them on the team profile and the pick preview as display only, and use them in a model only if it beats the version without them.

### 11.8 Many models, side by side
The owner wants several models at once, each configured differently (with or without computer rankings, position groups, conference shrinkage…), managed from the app (F-59, D-147). The engine already treats a model as a `ModelSpec` and a version as a frozen spec (§ 6), so this is mostly running and showing more than one:
- **Active versions:** every `candidate` or `production` version rates and predicts in the weekly job, and each keeps its own live record (`model_record` is already per version). `dev` versions run only on demand, `retired` ones never. Whether `candidate` is the right "active" marker or a new column is needed is decided at M23.1's plan gate.
- **Which one drives picks:** one version per market is `production` and drives the default picks and the contest ranking (D-135's unique index). The owner switches it from the app, through M14.4's go/no-go checklist once that exists. Any active version's line and picks can be viewed on This Week and Game Detail; a version that hasn't passed the gates is labeled so.
- **Delete** is a soft delete (`deleted_at`): the version leaves every list and stops running, and its runs, ratings, predictions and picks stay (hard rule 2, D-135's `ON DELETE RESTRICT`). It can be restored. The app asks for confirmation, because it's the owner's data.
- **Create and edit:** cloning a version and changing its inputs and settings is F-38's builder (Phase 7, M14). Until then new versions are spec files, and the Phase 5 Lab lists, activates, pauses, switches and deletes them.
- **Guardrails:** every version created counts toward the variants-tried counter (§ 6), and the holdout stays locked. Each active version adds to the weekly job's run time, which must stay within ≤ 10 min (D-092), so M23.1 sets a cap on active versions.
