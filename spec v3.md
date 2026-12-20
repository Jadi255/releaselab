# ReleaseLab: Calculation and Behaviour Specification

Version 2.6, 20 Dec 2026. Describes ReleaseLab **0.7.1** as built. Author: Jehad Nasereddin.

v2.5 (18 Dec 2026) was the target for 0.7.0 and stays in the project, with v2.0 to v2.4, as the record of the design steps (v2.0: 0.4.11 as built; v2.1: the descriptors TCR, TCR_full, TCS and T; v2.2: the one-value main view; v2.3: the rename to C′; v2.4: the reading on the common window; v2.5: no labels). v1.1 (29 Nov 2026) specified an SD-band method, removed in 0.4.0. ReleaseLab follows the manuscript word for word: LOWESS, isotonic regression and a monotone cubic, with the spread over a range of smoothing spans. Where this document says MUST there is no discretion. Where it says OPEN the author has not decided.

This version is a clean statement of the current build, not a list of changes to an older one: the history of the retired descriptors is in 0.1 and in the change log at the end.

---

## 0. Status and open items

### 0.1 What v2.6 changes **[v2.6]**

1. **The text now matches the build.** v2.5 said "not built yet" for the removal of the labels, T, TCR and TCR_full and for the redefinition of C′ as an average cost. These are built (0.7.0). v2.6 describes what 0.7.1 does.
2. **The cost ratio is back, in the main view, as a plain number.** The main table has four columns: Formulation, Levels, C′, Cost ratio (4.3.1). The cost ratio is the cost at the last common level divided by the cost at the first common level, per span, combined by `combine`, with its range across spans and the two levels it was taken between. It is stored as `costRatio` (4.1.1). It is **not** TCR under a new name: TCR fed a reading, the application now assigns no class, and the ratio is only a number the reader looks at. The reasons T and the reading were removed (the dependence on the levels, and on the other formulations in the run) still hold for the ratio, so it is always shown with its levels (4.1.1).
3. **Settings as built.** `dQ` 2, `Q_start` 1, six spans (0.4 to 0.9 in steps of 0.1), `robustIter` 0, `combine` mean (2.2). The 9.5 anchors are given for both these settings and the 0.5.2 settings.
4. **Fixes of the 0.6.1 departures** (found in the audit of 18 Dec 2026, fixed in 0.6.2; 9.6): the level grid now runs to the top level of the curve; the `method` text of the Settings sheet follows `combine`; the `divergentF` row is no longer written; the old-project loader slip is fixed; a non-zero mean at t = 0 is set to 0 on import with a corrected warning; models with three or more free parameters (Peppas–Sahlin) start from 100 starting points instead of 24 (5.2).
5. **Saved projects.** A project whose run lacks `cAvg` or `costRatio` in any descriptor opens flagged `outOfDate` (7.2). A saved `txLevels` of 10, 50 is read as 10, 50, 90.
6. **Details** holds, per formulation: Cost at 10 %, 50 % and 90 %, Cost at end, C′_common and C′, with a checkbox to show the ranges and levels (4.3), and then the pair changes and the level tables.

### 0.1.1 The descriptors, then and now

| Name | Fate | Why |
|---|---|---|
| F, F_full (0.4.11), TCR, TCR_full (v2.1 to v2.4) | **Retired.** Replaced by the plain **Cost ratio**, taken on the common window only (4.1.1) | They fed an advisory class. The own-range ratio is not reported. |
| raw dF_full, TCS (v2.1), dF_full (v2.2), C′ as a slope (v2.3, v2.4) | **Retired** | Cost is instantaneous; the slope of cost against Q was hard to read and depended on the levels |
| T, T_common, the advisory reading, `tFlatMax`, `tDivMin`, `flatLo`, `flatHi`, `wideRatio`, `divergentF` | **Retired** | A boundary fixed on one window fails on another: exact first-order cost gives T 1.58 over 26 to 96 % and about 0.79 over 6 to 82 %. On the author's modafinil run T was 0.83 for the crystalline drug he reads as divergent and 0.86 and 0.68 for the microwaved samples he reads as bounded, so no boundary separates them. A reading changed when a formulation was added or removed. |
| **C′** (average cost, min per %) | Main view | Total time divided by the % released, over the profile's own supported levels |
| **C′_common** | Details | The same over the common window |
| **C(10), C(50), C(90)**, **Cost at end** | Details | Anchor costs; "–" where the data do not reach |
| **Cost ratio** | Main view | c(last common level) ÷ c(first common level) |

`Tlag` and `Ti` in section 5 are time parameters of the fitted models and have nothing to do with the retired T.

### 0.2 Open items

1. **Match to the manuscript.** The method reproduces the paper's infill ratios to within a few percent (9.2). Exact agreement needs the paper's own script. The remaining difference lies inside the paper's own span range.
2. **Not tested on the author's machines.** The Windows installer, the `.rlab` association and the icons have not been run on the author's Windows machine. The macOS builds are unsigned and have never been run on a Mac.
3. **Robust LOWESS reference.** The core follows Cleveland's original robustness iterations, not current statsmodels (9.6 item 2). They differ only for `robustIter` > 0 in degenerate small windows. The default (0) is unaffected. Which one is the reference is OPEN.
4. **Default level step.** The build ships dQ 2 and Q_start 1 (the manuscript's levels 1, 3, 5, …, midpoints 2, 4, 6, …). The 9.5 anchors were first taken at dQ 2.5 and Q_start 0. Both are settings; which pair stays the default is not decided.
5. **Noise.** The ranges across spans measure smoothing sensitivity only. How the averages, the ratio and the anchors behave on noisy replicates has not been simulated.
6. **The letter.** The manuscript writes cost as lowercase c(Q) and the code names the cost matrix `C`. In dissolution work a capital C usually means concentration, and a prime usually marks a derivative while a bar (C̄) is the usual mark for an average. The author kept C′. A paper or table that uses it needs its own definition at first use. Which to write in the follow-up paper is not decided.
7. **Few points after truncation. Not built.** With 3 or 4 points left after truncation (the hot-melt profiles of the modafinil run, cut at 30 and 20 min) the level costs are mostly smoothing: Hotm1:2's sampling-time costs rise 0.148, 0.244, 0.457 while its smoothed level costs fall to 0.098 at 44 % and then rise. Whether the application should warn when fewer than five points remain, and what the anchors, C′ and the ratio should show then, is not decided.
8. **Window of the main values.** C′ is taken over each profile's own levels, the cost ratio over the common window (the levels every selected formulation reaches). Whether C′ should also be offered on the common window in the main view, or the ratio on each profile's own levels, is not decided. A ratio on the own levels is a small change; a profile with one supported level has no ratio on either.
9. **Golden values.** The v1.1 golden numbers belonged to the retired band method. Regression anchors are in 9.5.

---

## 1. What the MTC is

For a cumulative-release profile Q(t), strictly increasing in t:

    c(Q) = dt/dQ        units: min per % of dose

It is the time spent per increment released, the reciprocal of the instantaneous release rate, plotted against Q.

- Multiplying the release rate by λ rescales the curve by 1/λ. **Cost level** (size of c) and **cost shape** (how c changes with Q) are separate. Costs are ratios on each formulation's own dose and are dimensionless in shape.
- Curve shapes seen in the models: **flat** (zero-order, c = 1/k), **bounded rising** (Higuchi, c = 2Q/k²; Korsmeyer–Peppas with n < 1) and **divergent** (first-order, Hixson–Crowell, Weibull; c grows without bound near a ceiling). The application does not assign these (4.7).
- The main view reports **C′**, the average cost between the first and last level the data support (total time ÷ % released, min per %), and the **Cost ratio**, how much the cost changes between the first and last level the formulations share. The cost at 10, 50 and 90 % released is in Details. The reader decides the shape from these and the curves. The MTC is a comparative description and not a mechanistic one.
- The MTC describes release behaviour. It does not explain a mechanism. Section 8 lists the wording rules.

---

## 2. Inputs and data model

Per formulation (profile):

| Field | Meaning |
|---|---|
| `t[0..J]` | Sampling times in min, ascending, `t[0] = 0`. |
| `m[0..J]` | Mean % released, `m[0] = 0`. |
| `s[0..J]` | Standard deviation. **Optional**, default 0. Used only to draw error bars. |
| `n` | Number of replicates. **Optional.** Shown on the header chip, **not used in any calculation.** |

Entry modes:

- **Summary:** paste a table or import xlsx/csv with mean (and optionally SD and n).
- **Replicates:** raw replicate columns. The app computes `m` and `s` (sample SD, ddof = 1) and keeps the replicates.

Validation:

- Sort by time. Reject duplicate times, NaN and negative values. Require at least 3 points.
- If `t = 0` is missing, add `(0, 0, 0)` and tell the user. **[v2.6]** A non-zero mean at `t = 0` is set to 0 on import, with the warning "The t = 0 row had a mean of X; it was set to 0." (The MTC does not force it itself: a t = 0 mean of 2 instead of 0 moves the 75 % tablet's C(10) from 11.69 to 12.03.)
- Non-monotone means are **not** rejected. They are made non-decreasing by the isotonic step, and the user is told which times decrease.
- There is no zero-SD warning and no "n is required" error.

### 2.1 Excel and CSV import

- The first row is headers. Column 1 is time. The importer reads left to right.
- A column is an **SD column** if its header starts with ± or contains `SD`, `Std`, `StDev`, `StdDev` or `S.D.` as a separate word. Examples: `SD`, `Mod SD`, `50% infill SD (%)`, `A (SD)`. An SD column attaches to the release column to its left.
- A column headed `n`, `n=…`, `replicate(s)` or `no.` after a release column sets n for that formulation (the first whole number in it).
- Any other column starts a new formulation. Its name has a trailing `mean`, `average`, `release` and unit suffix removed, so `50% infill mean (%)` becomes `50% infill`.
- A formulation that has an SD column is expanded automatically.
- The workbook's sheets are offered for import. Only the chosen sheet is read. A notes sheet is never read, so n stated there must be entered by hand.

### 2.2 Settings and defaults

| Setting | Default (as built) | Notes |
|---|---|---|
| `spanLo`, `spanHi`, `spanStep` | 0.4, 0.9, 0.1 | Six smoothing spans, as the manuscript. The 9.5 anchors also use 0.40 to 0.90 in steps of 0.01 (51 spans). |
| `robustIter` | 0 | LOWESS robustness iterations (Step 1). Under Advanced. |
| `combine` | mean | How the per-span values are combined into the point (Step 5). Applies to costs and to every descriptor. Under Advanced. |
| `dQ` | 2 | Level step in %, used by the dQ-grid view, the level table and every descriptor. OPEN (0.2 item 4). |
| `Q_start` | 1 | First level. Under Advanced. OPEN (0.2 item 4). |
| `reachMin` | 0.9 | Fraction of spans that must reach a level or point for it to be shown. Under Advanced. |
| `txLevels` | 10, 50, 90 | Anchor levels (Q10, Q50, Q90), plus the last supported level. A level the data do not reach shows "–" and is never extrapolated. |

There are no class boundaries. The retired settings (`flatLo`, `flatHi`, `tFlatMax`, `tDivMin`, `wideRatio`, `divergentF`) are read from old projects and ignored. There is no SD floor, no fine time grid, no seed, no resample count and no method selector. The settings drawer exposes `dQ`, the span range and step. Q_start, `reachMin`, `robustIter` and `combine` are under Advanced. Settings are saved with the project. There is no option to work on the observed points: the calculation always uses the smoothed curve.

---

## 3. The MTC pipeline (the only method)

Run once per formulation and per smoothing span `f` in the span list.

### Step 1. LOWESS

Locally weighted linear regression of Q on t, on all points including the `t = 0` row.

- Neighbours: `k = floor(f · n_points)`.
- Weights: tricube on distance to the k-th nearest time.
- Robustness: `robustIter` iterations of bisquare reweighting (0 by default).
- Evaluated at the observed times. With `robustIter` 0 it matches the statsmodels `lowess` definition (verified to 1e-8). With more iterations see 0.2 item 3.

### Step 2. Isotonic regression

Pool-adjacent-violators on the LOWESS values, giving a non-decreasing `Q_s(t_j)` at the sampling times.

### Step 3. Monotone interpolation t(Q)

Take the unique isotonic Q values, each paired with its earliest time, and build a monotone cubic Hermite (PCHIP) `t(Q)`. There is no extrapolation: nothing is computed above `Q_s` at the last sampling time.

### Step 4. Cost

Two cost definitions, from the same smoothed curve. The Cost tab chooses what to plot (4.3).

**(a) Cost at the sampling times (default).** For sampling time `t_j`, per span:

    c(t_j) = ( t_{j+1} − t_{j−1} ) / ( Q_s(t_{j+1}) − Q_s(t_{j−1}) )

One-sided at the first and last time. The value is NaN where `Q_s` is flat over that stretch (denominator ≤ 1e-9). The x-position is `Q_s(t_j)`. No grid, no inversion and no interpolation of the cost.

**(b) Cost on a Q-level grid.** Levels `L = [Q_start, Q_start + dQ, …]` **[v2.6]** up to and including the last level not above the top Q reached (the loop runs to `top`, not to a multiple of `dQ` anchored at 0). Per level, `t(L_i)` from the PCHIP `t(Q)`. Then per interval:

    c_i = ( t(L_{i+1}) − t(L_i) ) / dQ         plotted at  Q_mid = ( L_i + L_{i+1} ) / 2

The descriptors of 4.1.1 are all taken on this grid, from the level costs `c_i`, per span.

### Step 5. Combine across spans

For every output point (time or level):

- **Point = mean or median** (setting `combine`) of the cost across spans. Wherever this document says "across spans", read the value chosen by `combine`.
- **Range = minimum and maximum** across spans. This range is a smoothing-sensitivity range. **It is not a confidence interval** and must never be labelled as one.
- A point is **shown** only if at least `reachMin` of the spans produced a finite value there.

### Step 6. Per-curve truncation

Each curve has an optional `tmax`. Points after it are dropped before smoothing, so a long plateau need not distort the fit. Curves can be included or excluded from a run. Truncation is stated in the figure footnote.

---

## 4. Outputs of the MTC module

### 4.1 Per formulation

1. **Cost at each sampling time:** `t`, `Q` (combined and range), `c` (combined, min, max), `reach`, shown flag.
2. **Level table:** `level`, `Q_mid`, `c`, `c_lo`, `c_hi`, `reach`, `plateau_flag`, shown flag.
3. **Smoothed curve:** `(tg, f)`, the combined curve over spans, exportable.
4. **Anchors:** cost at **Q10**, **Q50**, **Q90** (the `txLevels`) and at the **last supported level**, found by log-linear interpolation between supported midpoints. The combined value and the range across spans. A level the data do not reach shows "–".
5. **Descriptors** (4.1.1): **C′** and the **cost ratio** in the main view. In Details: **C′_common**, the cost at the first supported level, and the curve value at the last sampling time. Do not call that last value a ceiling unless the curve is flat there.
6. **Warnings:** non-monotone input, truncation, flat stretches (NaN costs).

#### 4.1.1 Descriptor definitions

All descriptors use the level costs of Step 4(b), per span, then combine across spans as in Step 5 (`combine`, minimum, maximum). A **supported level** is one that at least `reachMin` of the spans reach. For a profile, `a` and `b` are its first and last supported levels. For a run, `A` and `B` are the first and last levels supported in every selected formulation (the **common window**). `Q(i)` is the midpoint of level `i`, `c(i)` its cost, and level `i` covers the released range from `Q(i) − dQ/2` to `Q(i) + dQ/2`.

| Descriptor (stored field) | Per-span value | Units | Taken over |
|---|---|---|---|
| **C′** (`cAvg`) | the mean of `c(a), …, c(b)` | min per % | the profile's own levels |
| **C′_common** (`cAvgCommon`) | the mean of `c(A), …, c(B)` | min per % | the common window |
| **Cost ratio** (`costRatio`) | `c(B) / c(A)`, both finite and positive | none | the common window |

The levels have equal width, so the mean of their costs is the time from the lower edge of the first level to the upper edge of the last, divided by the % released between them:

    C′ = ( t(Q(b) + dQ/2) − t(Q(a) − dQ/2) ) / ( Q(b) − Q(a) + dQ )

A span contributes only if every cost `c(a)` to `c(b)` is finite (for the ratio, only `c(A)` and `c(B)` must be). A descriptor is shown only if at least `reachMin` of the spans contribute. The cost ratio exists only if the common window has at least two levels; otherwise its cell reads "–".

Properties, all MUST hold in the implementation:

- c(Q) is an instantaneous cost, a time per increment released. Its average over equal increments of Q is additive: the sum of `c(i) · dQ` is the total time. C′ is that average, a cost in the units of c. It is not a slope and not a derivative.
- C′ lies between the lowest and the highest level cost of its range. For a flat cost c = 1/k it equals c, and the cost ratio is 1.
- C′ carries minutes. A profile made 8 times faster has an 8 times smaller C′. Rescaling Q from % of dose to mg of a 250 mg dose divides it by 2.5. The cost ratio is dimensionless and does not change when all times are rescaled.
- C′ and the cost ratio depend on the levels they are taken between, so they MUST be shown with their levels wherever they appear (4.3.1). The common window changes with the formulations analysed together: the ratio of a formulation can change when another is added to or removed from the run. With one formulation the common window is its own range.
- C′ does not show the shape. A profile with a flat stretch followed by a steep rise can have the same C′ as a profile with one middling cost throughout. The cost ratio does not show it either: it compares two levels. Both MUST be read beside the anchor costs and the curve (4.7).
- C′ and the cost ratio MAY appear in the main table across formulations. The application MUST NOT sort, rank or colour them, or turn them into a verdict.
- Per span C′ is linear in the level costs. With `combine` = mean and the same spans contributing at every level, the combined C′ equals the mean of the combined level costs over `a` to `b`. This is a check (9.1).

### 4.2 Between formulations

- **Common midpoints:** levels supported in every selected formulation.
- **Pair changes** ("Change in cost between anchors", in Details): for each pair of anchors, the **ratio** and **difference** of anchor costs, as combined value and range across spans. There are no "resolved" or "significant" verdicts.
- **Shape comparison:** `c / c_ref` on the common midpoints, per span first, then combined value and range.
- The main view shows C′ and the cost ratio for each formulation (4.3.1). Details holds the anchors, the pair changes, the shape comparison and the descriptors of 4.1.1.

### 4.3 Cost tab

- Options bar above the chart:
  - **Points:** at sampling times (default) or on the dQ grid.
  - **Cost axis:** linear (default, starts at 0) or log.
  - **Error bars:** min–max across spans (default shown).
- Points are plotted at the combined value. Asymmetric error bars run from `c_min` to `c_max`. There is no shaded band.
- The Q-axis position of a time-mode point is the combined smoothed Q at that time, so grid lines coincide with the sampling times.
- Below the chart: the **main results table** (4.3.1), then a **Details** tile, collapsed by default, holding the Descriptors table, the pair changes, "Cost at each sampling time" and the level-by-level tables. Its open or closed state is saved with the project (`costOpt.detailsOpen`).
- The **Descriptors table** in Details has one row per formulation and the columns Formulation, Cost at 10 %, Cost at 50 %, Cost at 90 % (one column for each level of `txLevels`), Cost at end (with its level), C′_common and C′, with a tooltip on each header. The checkbox **Show ranges and levels** (`costOpt.descRanges`) adds the min to max across spans and the levels each value was taken between. There is no Reading, T, TCR or TCR_full column.
- The Details tile ends with a short glossary: Cost, C(10), C(50) and C(90), Cost at end, Cost ratio, C′ (C prime), C′_common, Range across spans and Level, one or two plain sentences each, with the units. The C′ entry says that it is the average cost over the levels shown, that it depends on release speed and on the levels, and that it does not show the shape, so it is read beside the anchor costs and compared between formulations only over the same levels.
- Every figure carries a footnote: dQ (grid mode only), LOWESS and span range, truncation if any, and "points: combined over spans; error bars: min to max across spans, not a confidence interval".

### 4.3.1 Main results table

One row per formulation, in sheet order, with four columns:

| Column | Content |
|---|---|
| Formulation | The name. |
| Levels | The first and last supported level midpoints in % released, and the step: `3.75 → 43.75 % (step 2.5)`. |
| C′ | The combined value, then the min to max across spans in brackets. The header reads `C′ (min per %)`; its tooltip reads "Average cost between the first and last level: the time taken divided by the % released". |
| Cost ratio | The combined value, then the min to max across spans in brackets, with `from → to %` (the first and last common level midpoints) under it. The header tooltip reads "Cost at the last level ÷ cost at the first level, over the levels every selected formulation reaches (shown under each value)". |

- Nothing else is in the table: no cost anchors and no label.
- If C′ is not shown (fewer than two supported levels, or fewer than `reachMin` of the spans contribute), the cell reads "–" with a one-line reason. The same holds for the cost ratio when the common window has fewer than two levels.
- The footnote is always present: "C′ = average cost between the first and last level = (time at the end of the last level − time at the start of the first level) / (% released between them), per smoothing span, combined by {combine}. Range: min to max across spans, a smoothing-sensitivity range and not a confidence interval. Cost ratio = cost at the last level ÷ cost at the first level, over the levels every selected formulation reaches (shown under each value), per span, combined the same way. Compare C′ between formulations only over the same levels." The truncation footnote follows when any curve is truncated.

Example from the infill data (the 9.5 reference run: `robustIter` 0, `combine` mean, dQ 2.5, Q_start 0, spans 0.40 to 0.90 in steps of 0.01):

| Formulation | Levels (% released) | C′ (min per %) | Cost ratio (6.25 → 16.25 %) |
|---|---|---|---|
| 50 % infill | 3.75 → 43.75 | 9.325 (8.915 to 9.549) | 1.093 (0.977 to 1.212) |
| 75 % infill | 3.75 → 28.75 | 15.806 (15.762 to 15.851) | 1.429 (1.293 to 1.574) |
| 100 % infill | 6.25 → 16.25 | 27.594 (26.879 to 28.260) | 4.154 (2.991 to 4.893) |

Each C′ is the average cost over the levels shown: the 100 % tablet spends 27.6 min on each % released between 5 and 17.5 %, the 50 % tablet 9.3 min on each % between 2.5 and 45 %. The two ranges differ, so the values are compared over the common window in Details (9.5). The ratios say that between 6.25 and 16.25 % released the 50 % tablet's cost barely changes, the 75 % tablet's rises about 1.4 times and the 100 % tablet's about 4 times. An average and a ratio do not show the shape: read them beside the cost at 10, 50 and 90 %.

### 4.4 Required plots

(A) Release profiles with ±SD error bars where SD was given. (B) Cost curves (4.3). (C) Normalised shape. Legend is stacked under the title, draggable, and snaps to the top, right, left or bottom. Export SVG and PNG.

### 4.5 Excel and CSV export

Workbook sheets, in order: `Data`, `Settings`, `Descriptors`, `Anchors`, `Changes`, then per formulation `MTC <name>` (level table with `c_median`, `c_lo`, `c_hi`), `Cost by time <name>`, `Curve <name>`, `Fits <name>`, then `GoF <measure>` (one sheet per measure, 6.5).

- `Settings` lists every setting of 2.2, including `robustIter`, `combine` and `txLevels`, then `method` (text) and `software` (name and version). **[v2.6]** The `method` text names the way spans were combined as `combine` says ("mean" or "median"). The retired settings (`flatLo`, `flatHi`, `tFlatMax`, `tDivMin`, `wideRatio`, `divergentF`) MUST NOT be written.
- `Descriptors` has one row per formulation with these columns: `profile`, `window_lo`, `window_hi`, `own_lo`, `own_hi`, `C_prime`, `C_prime_lo`, `C_prime_hi`, `C_prime_common`, `C_prime_common_lo`, `C_prime_common_hi`, `cost_ratio`, `cost_ratio_lo`, `cost_ratio_hi`, `ratio_level_lo`, `ratio_level_hi`, `cost_first_level`, `curve_at_last_sampling_time`. `window_*`, `own_*` and `ratio_level_*` are level midpoints in % released. The unit of the `C_prime` columns is min per %. The costs at 10, 50 and 90 % and at the last supported level are in the `Anchors` sheet. The headers are ASCII so that Excel and CSV readers handle them. There are no TCR, T or reading columns.
- NaN and Infinity MUST NOT be written to a numeric cell (Excel reports a corrupt file). They are written as empty cells.
- Sheet names are limited to 31 characters, stripped of `\ / ? * [ ] :`, and made unique with a ` (2)` suffix.
- CSV export writes one file per table, with empty cells for NaN.

### 4.6 Wording and guardrails

See section 8.

### 4.7 Classification is the reader's

The application assigns no class, label or reading to a formulation. It does not write Type I, II or III, "flat", "bounded", "divergent" or "Undetermined" beside a result, in the main table, in Details, in the export or in the help. The reader decides from:

- the cost at 10, 50 and 90 % released, and at the last supported level (Details; "–" where the data do not reach);
- C′, the average cost over the levels shown, and the cost ratio between the first and last common level (main view), and C′_common over the common window (Details);
- the cost curves (4.3) and the normalised shape plot (4.4), with their ranges across spans.

For orientation only, and not as a rule: in the 9.5 ladder a zero-order cost is the same at 10, 50 and 90 % (ratio 1), a Higuchi cost grows in proportion to Q (exact c(90)/c(50) is 1.8), and a first-order cost grows without bound near the ceiling (exact c(90)/c(50) is 5.0). The app MUST NOT turn that into a threshold.

**Retired rules.** The 0.4.11 rule (F band, F_full ≥ `divergentF` with a convexity test), the v2.1 to v2.3 rule (T over each profile's own range, with the whole range across spans tested) and the v2.4 rule (T over the common window, tested on its value) are all retired (0.1.1).

---

## 5. Kinetic model fitting module

### 5.1 Models

`t` in min, `Q` in %. An optional lag time `Tlag` replaces `t` with `max(t − Tlag, 0)`. It shifts time only and does not change the cost.

| # | Model | Q(t) | Free parameters |
|---|---|---|---|
| 1 | Zero-order | `k0·t` | k0 |
| 2 | First-order | `Qmax·(1 − exp(−k1·t))` | k1, Qmax (option: fix at 100) |
| 3 | Higuchi | `kH·√t` | kH |
| 4 | Hixson–Crowell | `100·[1 − (1 − kHC·t)³]` | kHC |
| 5 | Korsmeyer–Peppas | `kKP·tⁿ` | kKP, n |
| 6 | Peppas–Sahlin | `k1·tᵐ + k2·t²ᵐ` | k1, k2, m |
| 7 | Weibull | `Qmax·(1 − exp(−((t − Ti)/τ)^β))` | τ, β, Qmax (option: fix at 100), Ti (option) |
| 8 | Baker–Lonsdale | implicit: `(3/2)[1 − (1 − Q/100)^(2/3)] − Q/100 = k·t` | k |
| 9 | Hopfenberg | `100·[1 − (1 − k·t)ⁿ]` | k, n |
| – | Custom | user expression in `t` and named parameters | as written |

### 5.2 Fitting

- Data: the mean profile. The `t = 0` point is excluded. `N` is the number of points fitted.
- **Data-range limit per model.** Each model can be limited to points up to a given Q (%) or time (min). **Higuchi and Korsmeyer–Peppas default to Q ≤ 60 %.** The limit is shown in the results, and the footnote of each fit states it.
- **Weights (option):** None, By SD (weight 1/SD, available only if SDs were entered), or Relative (weight 1/y, so residuals are relative). Unweighted fits also get prediction bands.
- **Models fitted by default:** zero-order, first-order, Higuchi, Hixson–Crowell, Korsmeyer–Peppas, Peppas–Sahlin, Weibull. Baker–Lonsdale and Hopfenberg are off until selected.
- **Parameter overrides:** for any parameter the user can set a start value, lower and upper bounds, or a fixed value. Blank means automatic.
- **Algorithm:** bounded Levenberg–Marquardt with multi-starts inside the bounds. **[v2.6]** 24 starts for models with up to two free parameters and **100 for models with three or more** (Peppas–Sahlin). With 24 starts the 50 % tablet's Peppas–Sahlin fit stopped at SSE 18.2 (k1 −24, k2 15.6, m 0.16); 100 starts give SSE 10.05 (k1 0.268, k2 −0.00037, m 0.93), which is also what scipy finds. Parameters sitting on a bound are flagged.
- Reported per fit: parameters with standard errors from the Jacobian, confidence and prediction bands, SSE, RMSE, MAE, R², R²adj, AIC, AICc, BIC, MSC, ΔAICc, Akaike weight, lag-1 residual autocorrelation, Durbin–Watson, and warnings (bound hit, N too small, non-convergence).

### 5.3 Criteria

With `p` parameters and `SSR` (weighted if weights are on):

    R²      = 1 − SSR / Σ(y − ȳ)²
    R²adj   = 1 − (1 − R²)(N − 1)/(N − p)
    RMSE    = sqrt(SSR / N)           MAE = mean |residual|
    AIC     = N·ln(SSR / N) + 2p
    AICc    = AIC + 2p(p + 1) / (N − p − 1)        undefined if N − p − 1 ≤ 0
    BIC     = N·ln(SSR / N) + p·ln N
    MSC     = ln( Σ(y − ȳ)² / SSR ) − 2p / N
    ΔAICc_i = AICc_i − min AICc
    weight_i = exp(−ΔAICc_i / 2) / Σ exp(−ΔAICc_j / 2)

Compare AIC, AICc, BIC and SSE only between models fitted to the same points with the same weights. Models with different data-range limits are not directly comparable, and the app says so beside the table.

### 5.4 Warnings (always shown beside the ranking)

- AIC assumes independent errors, and dissolution residuals are autocorrelated. Show lag-1 autocorrelation and Durbin–Watson for each fit.
- Rankings cover only the models supplied. They do not show a mechanism.
- Models with different assumptions often fit almost equally well. A small ΔAICc is not a decision.

---

## 6. Model-fits window

The Model fits tab shows, in order:

1. **Models-and-options tile** (models to fit, weights, lag, fixed Qmax, custom expression) and the **Curves to fit** table (which formulations to fit). The table can open in an expanded full-window view.
2. **View selector:** Fits, Residuals, Cost implied. One panel per model, all selected formulations overlaid.
3. **Goodness-of-fit comparison table** (6.5).
4. **Results by model**, then the **ranking per formulation** (R², AICc, ΔAICc, weight).

### 6.1 Panels

- One legend **per panel**, listing the formulations. It is draggable and snaps to the top, right, left or bottom. Each panel remembers its position.
- Fits view: data points, fitted line, confidence or prediction band (option `conf` / `pred`).
- Footnote lines per panel: one per formulation, with N, the data-range limit and fit statistics. **For Korsmeyer–Peppas the footnote is the fitted equation**, for example `Mod: Q = 2.481 · t^0.7379 (N 5, ≤60%, R²adj 0.9522)`. A fitted lag time is written `(t − Tlag)`.

### 6.2 Model-implied cost (Cost implied view)

For each fitted model, its cost curve on the same axes as the model-free MTC. `Tlag` drops out.

| Model | Analytic cost c(Q) |
|---|---|
| Zero-order | `1/k0` |
| First-order | `1 / ( k1·(Qmax − Q) )` |
| Higuchi | `2Q / kH²` |
| Hixson–Crowell | `(1 / (300·kHC)) · (1 − Q/100)^(−2/3)` |
| Korsmeyer–Peppas | `(1/n) · kKP^(−1/n) · Q^(1/n − 1)` |
| Weibull | with `u = −ln(1 − Q/Qmax)`: `(τ/β) · u^(1/β − 1) / (Qmax − Q)` |
| Others | numerical: `c = 1 / (dQ/dt)` on a dense grid (dashed line) |

### 6.3 Model-free points on that view

- Points are the **same points as the Cost tab**: the combined cost at each sampling time, at the smoothed Q, with min–max error bars. They use the same options (Points, Cost axis, Error bars), which appear above the panels.
- The x-axis is "Amount released at the sampling time, Q (%)".
- On a linear axis the model lines are cut off above 1.6 × the highest model-free value (analytic costs near a plateau grow without bound). A log axis shows everything.
- The points need an up-to-date MTC result. If there is none, the view shows a **Calculate cost points** button that runs the MTC and stays on the Model fits tab.

### 6.4 Persistence

The chosen view, band type and measure for the comparison table are part of the project (`kin`).

### 6.5 Goodness-of-fit comparison table

- **Rows** are formulations. **Columns** are models. Each cell holds one measure, laid out like a results table.
- **Measure selector:** R² (default), adjusted R², RMSE, MAE, SSE, AIC, AICc, BIC, MSC.
- The **best model in each row** is highlighted: highest for R², adjusted R² and MSC, lowest for the others.
- A model fitted to a limited range shows its limit in small grey text in the cell. "–" means the model could not be fitted.
- A note states which direction is better and that models fitted to different points are not directly comparable.
- Excel export: one sheet per measure, `GoF <measure>`, with the same layout.

---

## 7. Application behaviour

### 7.1 Interface

- **Sheet:** Excel-like grid. Time column, then per formulation a release column. A formulation can **expand** to add SD (and a hidden n). The expand control is the `± ▸` button in the header.
- **n chip:** in every formulation header, whether or not the SD column is open. It reads `n=3` or `n=?`. **Double-click** to edit, Enter to commit. There is also a fill-n command. n is stored but does not change any result.
- Paste from Excel, import Excel/CSV, undo/redo.
- Tabs: Release, Cost (MTC), Model fits. The right pane can be expanded to the full window. The main view of the Cost tab is the table of 4.3.1.
- Settings drawer as in 2.2.
- A **Help** menu (topics, including "Reading the cost results (C′)") and an **About** dialog that shows the version and the Apache License 2.0 and NOTICE texts.

### 7.2 Project file

- Extension `.rlab`. JSON: `format: "releaselab"`, `version: 2`, with model (data), settings, `kin`, `legendPos`, `costOpt`, `run` (MTC result), `fits` (kinetics results) and `outOfDate`.
- **Results are always saved.** If the data or settings changed after the results were calculated, they are saved flagged in `outOfDate`. On opening they show the usual "Recalculate" bar instead of disappearing. Up-to-date results open without a bar.
- Entering or filling n does not mark results out of date. Renaming a formulation does not either.
- A saved MTC result without the current `nSpans` field (from before 0.4.6) is discarded on open.
- **[v2.6]** A saved run is flagged `outOfDate` unless every entry of `run.desc[]` holds both `cAvg` and `costRatio`. Fields of older versions (`dF_full`, `dF_common`, `TCS`, `T`, `TCR`, `TCR_full`, the reading) are deleted on open and never shown as C′ (a slope read as an average cost would be wrong). The retired settings are read and ignored. A saved `txLevels` of 10, 50 is read as 10, 50, 90. `costOpt` holds `detailsOpen` and `descRanges`.
- Opening a project from the command line, or by double-clicking, loads it. A second launch passes its file to the already-running window (single instance).

### 7.3 Installers

- **Windows:** a per-user NSIS installer, `ReleaseLab-Setup-<version>.exe`. No administrator rights. Installs to `%LOCALAPPDATA%\Programs\ReleaseLab` (or the folder from a previous install, read from the registry). Registers `.rlab` → `ReleaseLab.Project` for the current user, with the document icon for files and the app icon for the program. Opens files by double-click. Creates Start menu and desktop shortcuts and an Apps & features entry showing the version. Installing over an older version overwrites files in place; files removed in a newer version are not deleted, and a running instance can block the update, so the app should be closed first. Not signed: Windows SmartScreen may warn.
- **macOS:** unsigned zips for Apple Silicon (arm64) and Intel (x64), `ReleaseLab-<version>-mac-<arch>.zip`. Not tested on a Mac. See the README for the steps to open an unsigned app.
- ElectronJS. The calculation runs in the main process. Fitting runs in a worker so the UI stays responsive.
- Licence: Apache License 2.0 (`LICENSE`, `NOTICE`). The repository carries a `CITATION.cff`.

---

## 8. Wording and guardrails

- Never write "mechanism", "proves" or "confirms" for an MTC result. Use "release behaviour differs", "cost shape resembles".
- The min–max range is a **smoothing-sensitivity range**. Never call it a confidence interval and make no claim of statistical significance from it. Say so wherever a range appears.
- No extrapolation beyond the last sampling time.
- The application assigns no class. It never writes Type I, II or III, "flat", "bounded", "divergent" or "Undetermined" as a label on a formulation, and it has no TCR, TCR_full or T. The reader classifies from C(10), C(50), C(90), C′, the cost ratio and the curves (4.7).
- Costs compare shape and ratio, not absolute level, across formulations with different doses.
- Use the names C′, C′_common and Cost ratio. Do not write "F" or "F-value" for a descriptor, and do not write "dF_full", "dF_common", "TCS" or "TCR" in text the user sees. Write C′ as "C prime" in running text that is read aloud, and `C_prime` where a plain ASCII name is needed.
- C′ is the average cost over the levels shown, in min per %. It is not a slope, a derivative or a rate constant.
- C′ and the cost ratio are shown with their levels wherever they appear, are never sorted, ranked or coloured by the application, and are compared across formulations only over the same levels (C′_common; the ratio is already taken on the common window).

---

## 9. Verification

### 9.1 Automated checks in the repository

- **47 unit tests at 0.7.1** (`node --test test/*.test.js`; run `npm install` first, because the export test needs the `xlsx` package): zero-order gives a flat cost 1/k and C′ = 1/k with no label, T or TCR in the result; multiplying all times by 8 divides C′, C′_common and every anchor cost by 8; C′ lies between the lowest and the highest level cost of its range and equals their mean; the anchors Q10, Q50 and Q90 show "not reached" where the data stop short and are never extrapolated; mean and median differ; the level grid runs to the top level; the cost ratio of a flat cost is 1 and does not change when all times are rescaled; the infill ratios of 9.5 (skipped if the infill file is missing); cost at sampling times does not depend on dQ; LOWESS, isotonic and PCHIP match the reference implementation; export cells contain no NaN or Infinity; SD header recognition; the Peppas–Sahlin global optimum of 5.2 (skipped if the infill file is missing).
- **End-to-end checks (Electron)**, run as `DDSMTC_E2E=test/e2e-<name>.js xvfb-run -a electron --no-sandbox .`, each printing `[e2e] PASS` or `FAIL`: paper, smoke, fits, paste, full, legend, oldrun, import, save, help. They check the four-column main table, the collapsed Details tile and its columns, that no screen or help text contains TCR, T, a Reading or the retired boundaries, that an old project opens flagged `outOfDate`, and the help topics.

### 9.2 Comparison with the manuscript (infill data, 6.25 % to 16.25 % window)

| Quantity | Paper | ReleaseLab (combined over spans) |
|---|---|---|
| Cost ratios between infill levels (50 / 75 / 100 %) | 1.08 / 1.42 / 4.11 | 0.5.2 settings (`robustIter` 0, mean, 51 spans, dQ 2.5, Q_start 0): **1.09 / 1.43 / 4.15**. Built defaults (six spans, dQ 2, Q_start 1; window 4 to 16 %): 1.10 / 1.39 / 4.36. |
| 100 % infill cost, 6 % → 16 % released | about 12 → about 50 min per % | 12.3 → 49.8 (17 Dec run, median) |
| 100 % infill cost at 14 % | about 40 | 36.8 (range across spans 34.8–39.1) |

The paper's value sits at the top of the span range because the curve is steep there and isotonic pooling at the 240 min dip makes it unstable. Local-quadratic LOWESS and other window rules were tested and match worse than the local-linear, floor-window form used here.

### 9.3 Test fixture

The five-profile fixture (Mod, Micro1:1, Micro1:2, HotM1:1, HotM1:2) remains in `test/golden.json` for fits and for the end-to-end tests. Its cost values from v1.1 were produced by the retired method and are not valid targets.

### 9.4 Manual checks

- Zero-order data (Q = k·t) gives a flat cost of 1/k at every point and a cost ratio of 1.
- Raw check for the Mod profile: time to reach 40 % and 50 % by linear interpolation between the bracketing points (t = 30 → 60 covers 33.35 → 49.5, then 60 → 90 covers 49.5 → 62.35). The cost over 40–50 % is about 1.88 min per %. The smoothed value will differ a little.

### 9.5 Anchors

Computed with the reference implementation of Appendix A and checked against the core of the 0.7.1 source (agreement to the digits shown, for both settings below). Combined value, with the range across spans in brackets. A build MUST reproduce the combined values to 0.01 or the difference MUST be explained.

**Infill tablets at pH 1.2** (the author's dissolution data, 11 sampling times from 0 to 480 min, all points). C(50) and C(90) are "–" for all three: the data stop at 43.75, 28.75 and 16.25 % (46, 28 and 16 % at the built levels). All costs in min per %.

*0.5.2 settings:* `robustIter` 0, `combine` mean, 51 spans (0.40 to 0.90 in steps of 0.01), dQ 2.5, Q_start 0, reachMin 0.9. Common window 6.25 to 16.25 %.

| Tablet | Own levels (%) | C(10) | Cost at end (level) | C′ (own levels) | C′_common | Cost ratio (6.25 → 16.25 %) |
|---|---|---|---|---|---|---|
| 50 % | 3.75 to 43.75 | 6.197 (5.599 to 7.107) | 17.732 (15.348 to 20.833) at 43.75 | 9.325 (8.915 to 9.549) | 6.272 (5.753 to 7.137) | 1.093 (0.977 to 1.212) |
| 75 % | 3.75 to 28.75 | 11.692 (11.187 to 11.969) | 22.496 (20.996 to 24.596) at 28.75 | 15.806 (15.762 to 15.851) | 12.473 (12.229 to 12.768) | 1.429 (1.293 to 1.574) |
| 100 % | 6.25 to 16.25 | 18.370 (16.535 to 19.038) | 49.834 (45.331 to 52.411) at 16.25 | 27.594 (26.879 to 28.260) | 27.594 (26.879 to 28.260) | 4.154 (2.991 to 4.893) |

*Built defaults:* `robustIter` 0, `combine` mean, six spans (0.4 to 0.9 in steps of 0.1), dQ 2, Q_start 1, reachMin 0.9. Common window 4 to 16 %.

| Tablet | Own levels (%) | C(10) | Cost at end | C′ (own levels) | C′_common | Cost ratio (4 → 16 %) |
|---|---|---|---|---|---|---|
| 50 % | 4 to 46 | 6.202 | 21.548 | 9.898 (9.822 to 10.045) | 6.183 (5.700 to 7.104) | 1.097 (1.039 to 1.186) |
| 75 % | 2 to 28 | 11.702 | 22.418 | 15.290 (15.240 to 15.350) | 12.089 (11.778 to 12.494) | 1.394 (1.285 to 1.508) |
| 100 % | 4 to 16 | 16.394 | 48.284 | 24.302 (23.255 to 25.657) | 24.302 (23.255 to 25.657) | 4.360 (3.108 to 5.144) |

*0.4.11 settings* (`robustIter` 3, `combine` median, 51 spans, dQ 2.5, Q_start 0), for reference. C′ over the own levels: 9.387, 15.857 and 27.898; C′_common: 6.282, 12.770 and 27.898; C(10): 6.206, 12.098 and 19.700. With `combine` median the combined C′ is the median of the per-span averages and differs a little from the mean of the combined level costs (9.345 against 9.387 for the 50 % tablet); with `combine` mean the two are the same.

Over each tablet's own levels the averages are 9.3, 15.8 and 27.6, each about 1.7 times the one before; over the common window they are 6.3, 12.5 and 27.6. The 50 % tablet averages 6.3 over 6.25 to 16.25 % and 9.3 over its whole range, because its cost keeps rising beyond 16.25 % (C(10) 6.2, cost at end 17.7).

**Synthetic ladder.** Noise-free profiles sampled at the infill data's times (0, 30, 60, 90, 120, 180, 240, 300, 360, 420, 480 min): zero-order `Q = 100·t/480`, Higuchi `Q = 100·√(t/480)`, first-order `Q = 100·(1 − exp(−kd·t))` with `kd = ln(100)/480`. `robustIter` 3, `combine` median, 51 spans, dQ 2.5, Q_start 0. Common window 26.25 to 96.25 %, which covers the released range 25 to 97.5 %. The exact values come from the cost laws: zero-order c = 4.8; Higuchi c = 0.096·Q; first-order c = 480/ln(100)/(100 − Q) = 104.23/(100 − Q). Min per %.

| Profile | C(50), pipeline (exact) | C(90), pipeline (exact) | C′_common, pipeline (exact average over 25 to 97.5 %) |
|---|---|---|---|
| Zero-order | 4.800 (4.800) | 4.800 (4.800) | 4.800 (4.800) |
| Higuchi | 5.014 (4.800) | 8.185 (8.640) | 6.109 (5.880) |
| First-order | 2.238 (2.085) | 11.309 (10.423) | 5.217 (4.890) |

Zero-order is exact. For the curved profiles the pipeline is within 4 to 9 % of the exact values: the Higuchi cost is high at 50 % and low at 90 %, and the first-order cost is high at both. The ranges across spans cover the exact value in five of the six cases (not the first-order C′_common, 4.990 to 5.581 against 4.890). The Higuchi profile's own levels start at 26.25 %, so its C(10) is "–". Time scaling: with all times divided by 8 the costs and averages fall 8-fold.

### 9.6 Departures found in 0.6.1 and their status

Found by reading and testing the 0.6.1 source on 18 Dec 2026.

1. **Level grid stopped one level short** when `Q_start` was not a multiple of `dQ`. **Fixed in 0.6.2** (3 of 45 random profiles lost their last interval under the shipped defaults, and in the worst case the ratio of the last to the first level cost went from 11.2 to 4.6). With the fix the core agrees with the reference implementation to 4e-6 on random profiles under the shipped defaults.
2. **Robustness iterations follow Cleveland's original LOWESS, not current statsmodels.** With `robustIter` 0 the core agrees with statsmodels to 1.4e-8. With 1 to 3 iterations it agrees except in degenerate small windows (3 or 4 points per window, several residual weights at zero): in 6 of 150 random noisy profiles the fits differ by up to 37 percentage points. **OPEN** (0.2 item 3). It does not touch the defaults.
3. The `method` text of the Settings sheet always said "spans combined by the mean". **Fixed in 0.6.2.**
4. The Settings sheet wrote a `divergentF` row. **Fixed in 0.6.2.**
5. The loader for old projects tested `'C′_common' in x` where it meant `'dF_common' in x`. **Fixed in 0.6.2.**
6. A non-zero mean at t = 0 produced a warning but was not forced to 0. **Fixed in 0.6.2** (set to 0 on import).
7. Peppas–Sahlin could stop at a local optimum with 24 starting points. **Fixed in 0.6.2** (100 starts for models with three or more free parameters).

Checked and correct: LOWESS (it=0), isotonic regression and PCHIP against statsmodels, scikit-learn and scipy; cost, C′, C′_common and the cost ratio against the Appendix A code; the nine model equations and their analytic costs; R², adjusted R², RMSE, AIC, AICc, BIC and MSC from SSE (to 1e-15); parameter standard errors against scipy `curve_fit` (identical to 6 digits). Still not built: the warning for few points after truncation (0.2 item 7).

---

## Appendix A. Reference implementation (Python)

Needs numpy, scipy, scikit-learn and statsmodels. The JavaScript core matches it to 1e-6 (to 4e-6 on random profiles at the built defaults). `it` is `robustIter` and `combine` is the setting of that name. The defaults shown (`it` 0, mean, six spans, dQ 2, Q_start 1) are those of 0.7.1. To reproduce the anchors of 9.5 under the 0.5.2 settings pass `spans=np.round(np.arange(0.40, 0.9001, 0.01), 3)`, `dq=2.5` and `q_start=0.0`.

### A.1 Steps 1 to 5 (cost at the sampling times)

```python
import numpy as np
from statsmodels.nonparametric.smoothers_lowess import lowess
from sklearn.isotonic import IsotonicRegression
from scipy.interpolate import PchipInterpolator

def smooth_one(t, q, frac, it=3):
    """LOWESS (local linear, tricube, `it` robust iterations), then isotonic regression."""
    ys = lowess(q, t, frac=frac, it=it, delta=0.0, return_sorted=False)
    return IsotonicRegression(increasing=True).fit_transform(t, ys)

def t_of_q(t, qs):
    """Unique isotonic Q values, each with its earliest time, then PCHIP t(Q)."""
    qu, first = np.unique(qs, return_index=True)
    return PchipInterpolator(qu, t[first]), qu.min(), qu.max()

def cost_at_times(t, qs):
    """c(t_j) = (t_{j+1} - t_{j-1}) / (Q_{j+1} - Q_{j-1}), one-sided at the ends."""
    out = np.full(len(t), np.nan)
    for j in range(len(t)):
        a, b = max(j - 1, 0), min(j + 1, len(t) - 1)
        dq = qs[b] - qs[a]
        if dq > 1e-9:
            out[j] = (t[b] - t[a]) / dq
    return out

def combine_spans(C, combine="mean"):
    """Point = median or mean across spans (axis 0); range = min and max."""
    f = np.nanmedian if combine == "median" else np.nanmean
    return f(C, axis=0), np.nanmin(C, axis=0), np.nanmax(C, axis=0)

def mtc(t, q, span_lo=0.40, span_hi=0.90, step=0.1, it=0, combine="mean"):
    t, q = np.asarray(t, float), np.asarray(q, float)
    C = np.array([cost_at_times(t, smooth_one(t, q, f, it))
                  for f in np.arange(span_lo, span_hi + 1e-9, step)])   # spans x time points
    reach = np.mean(np.isfinite(C), axis=0)
    point, lo, hi = combine_spans(C, combine)
    return dict(point=point, lo=lo, hi=hi, reach=reach, shown=reach >= 0.9)
```

### A.2 Average cost, cost ratio and anchors on the level grid

Per span, the cost of each level interval on a fixed grid (NaN where the span does not reach it), then C′, C′_common, the cost ratio and the anchor costs as in 4.1.1 and 4.1. Checked against the anchors of 9.5 and against the core of the 0.7.1 source.

```python
SPANS = np.round(np.arange(0.40, 0.9001, 0.1), 3)      # the built default; the 9.5 anchors use step 0.01

def level_costs(t, q, frac, dq, q_start, n_levels, it=0):
    """Cost per level interval on a fixed grid; NaN where the span does not reach."""
    qs = smooth_one(t, q, frac, it)
    qu, first = np.unique(qs, return_index=True)
    out = np.full(n_levels, np.nan)
    if len(qu) < 3:
        return out
    g = PchipInterpolator(qu, t[first])
    levels = q_start + dq * np.arange(n_levels + 1)
    ok = (levels >= qu.min() - 1e-12) & (levels <= qu.max() + 1e-9)
    tl = np.full(levels.shape, np.nan)
    tl[ok] = g(levels[ok])
    return np.diff(tl) / dq

def level_matrix(t, q, dq=2.0, q_start=1.0, spans=SPANS, q_cap=130.0, it=0):
    n = int((q_cap - q_start) / dq)
    C = np.array([level_costs(np.asarray(t, float), np.asarray(q, float), f, dq, q_start, n, it)
                  for f in spans])
    mid = q_start + dq * (np.arange(n) + 0.5)
    return mid, C                              # C: spans x levels

def supported(C, reach_min=0.9):
    reach = np.mean(np.isfinite(C), axis=0)
    idx = np.where(reach >= reach_min)[0]
    return idx[0], idx[-1]                     # first and last supported level

def _summ(v, combine="mean"):
    mid = np.median(v) if combine == "median" else np.mean(v)
    return mid, v.min(), v.max()

def avg_cost(C, a, b, reach_min=0.9, combine="mean"):
    """C': the mean of the level costs a..b per span = time from the lower edge of level a to the
    upper edge of level b divided by the % released between them (min per %).
    A span counts only if every level a..b is finite. Returns combined value, min, max, or None."""
    seg = C[:, a:b + 1]
    ok = np.all(np.isfinite(seg), axis=1)
    return _summ(seg[ok].mean(axis=1), combine) if ok.mean() >= reach_min else None

def ratio_between(C, a, b, reach_min=0.9, combine="mean"):
    """Cost ratio: per span c(b) / c(a). Both costs must be finite and positive.
    Returns combined value, min, max, or None (also None if b <= a)."""
    if b <= a:
        return None
    ca, cb = C[:, a], C[:, b]
    ok = np.isfinite(ca) & np.isfinite(cb) & (ca > 0) & (cb > 0)
    if ok.mean() < reach_min:
        return None
    return _summ(cb[ok] / ca[ok], combine)

def _interp(mid, c, q):
    """Cost at q: log-linear between the two neighbouring level midpoints, NaN if either is missing."""
    j = int(np.searchsorted(mid, q - 1e-9))     # first midpoint >= q
    if j < len(mid) and abs(mid[j] - q) < 1e-9:
        return c[j] if c[j] > 0 else np.nan
    if j == 0 or j == len(mid) or not (c[j - 1] > 0 and c[j] > 0):
        return np.nan
    w = (q - mid[j - 1]) / (mid[j] - mid[j - 1])
    return float(np.exp(np.log(c[j - 1]) * (1 - w) + np.log(c[j]) * w))

def anchor(mid, C, q, reach_min=0.9, combine="mean"):
    """Cost at Q = q: combined value, min, max over spans; None where fewer than reach_min of the spans reach q."""
    per_span = np.array([_interp(mid, row, q) for row in C])
    if np.mean(np.isfinite(per_span)) < reach_min:
        return None
    reach = np.mean(np.isfinite(C), axis=0)
    comb = np.array([(np.nanmedian(C[:, i]) if combine == "median" else np.nanmean(C[:, i]))
                     if reach[i] >= reach_min else np.nan for i in range(C.shape[1])])
    v = per_span[np.isfinite(per_span)]
    return _interp(mid, comb, q), v.min(), v.max()

def descriptors(profiles, combine="mean", it=0, qs=(10, 50, 90), **kw):
    """profiles: {name: (t, q)}. C' on each own range, C'_common and the cost ratio on the common window,
    and the anchors at qs. Stored field names: cAvg, cAvgCommon, costRatio."""
    mats = {k: level_matrix(t, q, it=it, **kw) for k, (t, q) in profiles.items()}
    own = {k: supported(C) for k, (mid, C) in mats.items()}
    A = max(v[0] for v in own.values())        # first common level
    B = min(v[1] for v in own.values())        # last common level
    out = {}
    for k, (mid, C) in mats.items():
        a, b = own[k]
        out[k] = dict(window=(mid[A], mid[B]), own=(mid[a], mid[b]),
                      cAvg=avg_cost(C, a, b, combine=combine),
                      cAvgCommon=avg_cost(C, A, B, combine=combine),
                      costRatio=ratio_between(C, A, B, combine=combine),
                      anchors={q: anchor(mid, C, q, combine=combine) for q in qs},
                      cost_at_end=anchor(mid, C, mid[b], combine=combine))
    return out
```

---

Change log:
- **v2.6 (20 Dec 2026).** Rewritten as a statement of ReleaseLab 0.7.1 as built. The cost ratio returns to the main table as a plain number (`costRatio`, taken on the common window, shown with its levels, never sorted or coloured; 4.1.1, 4.3.1, 4.5) with no class attached. Settings recorded as built: six spans, dQ 2, Q_start 1, `robustIter` 0, mean (2.2). Fixes of 0.6.2 recorded (level grid to the top level, `method` text, `divergentF` row, old-project loader, t = 0 mean set to 0, 100 starting points for models with three or more parameters; 3, 5.2, 9.6). Saved-project handling updated (7.2). Anchors added for the built defaults, with the cost ratio (9.5); Appendix A gains `ratio_between` and the built defaults. The history of the retired descriptors moved into 0.1.1; the per-version "what changed" subsections of v2.1 to v2.5 are not repeated (those files stay in the project). Open items renumbered; item 7 (warning for few points after truncation) is still not built.
- **v2.5 (18 Dec 2026).** No label; TCR, TCR_full, T, T_common and the reading removed. C′ redefined as the average cost over the levels shown. Anchors at 10, 50 and 90 %. 
- **v2.4 (18 Dec 2026).** The advisory reading on the common window (superseded).
- **v2.3 (18 Dec 2026).** dF_full renamed C′; Details gains a glossary; audit of the 0.6.1 source.
- **v2.2 (18 Dec 2026).** One-value main view; Details tile; `robustIter` and `combine` specified.
- **v2.1 (18 Dec 2026).** Descriptors renamed (F → TCR and so on); advisory reading of TCR and T.
- v2.0 (17 Dec 2026), written for 0.4.11: band method removed, manuscript pipeline, cost at sampling times, error bars from the span range, goodness-of-fit table, implied-cost view, per-panel legends, import rules for SD headers, n chip, NaN-free export, results kept in saved projects.
