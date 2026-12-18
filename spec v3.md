# ReleaseLab: Calculation and Behaviour Specification

Version 2.1, 18 Dec 2026. Describes ReleaseLab **0.4.11** as implemented, plus the changes marked **[v2.1]**, which are not built yet. Author: Jehad Nasereddin.

v2.0 (17 Dec 2026) stays in the project as the record of 0.4.11 as built. This file is the target for the next build. v1.1 (29 Nov 2026) specified an SD-band method (smoothest monotone curve inside the SD bands, by quadratic programming, with resampling for uncertainty). That method was removed in 0.4.0. ReleaseLab now follows the manuscript word for word: LOWESS, isotonic regression and a monotone cubic, with the spread over a range of smoothing spans. Where this document says MUST there is no discretion. Where it says OPEN the author has not decided.

---

## 0. Status and open items

### 0.1 What v2.1 changes **[v2.1]**

1. The descriptors are renamed and extended (section 4.1.1). The new names are TCR, TCR_full, TCS and T.
2. The 0.4.11 advisory class rule (two-level tests on F and F_full, with the convexity test) is **deprecated**. Section 4.7 replaces it with a reading of TCR and T together.
3. Wording guardrails are added for the new descriptors (section 8).
4. Regression anchors for the new descriptors are added (section 9.5), with a reference implementation (Appendix A.2).

| Name in 0.4.11 and v2.0 | Name from v2.1 | What it is |
|---|---|---|
| F | **TCR** (time-cost ratio) | Cost ratio between the last and first common levels |
| F_full | **TCR_full** | The same ratio over the profile's own supported levels |
| raw dF_full | **TCS** (time-cost slope) | Average rise of cost per % released, in min per % per %. Within one profile only |
| dimensionless dF_full | **T** | Endpoint exponent of cost against Q over the profile's own supported levels |

F is dropped because it reads as the F statistic and as the f1 and f2 factors of dissolution comparison. T is the uppercase descriptor. `Tlag` and `Ti` in section 5 are time parameters of the fitted models and have nothing to do with it.

### 0.2 Open items

1. **Advisory class rule** (section 4.7) is provisional. The boundaries are working values, not validated. The class is always shown with its rule and is never called a mechanism.
2. **Default level step** dQ = 2.5 % and Q_start = 0 % are the current defaults. Both are settings.
3. **Match to the manuscript.** The current method reproduces the paper's infill ratios to within a few percent (section 9.2). Exact agreement needs the paper's own script. The remaining difference lies inside the paper's own span range.
4. **Not tested on the author's Windows machine:** the `.rlab` file association and the new icons. Status as of 0.4.11.
5. **Golden values.** The v1.1 golden numbers belonged to the retired band method and no longer apply. Regression anchors are in section 9.
6. **[v2.1] OPEN: flat band default.** `flatLo` and `flatHi` default to 0.67 and 1.5 in 0.4.11. The author's recent runs used 0.85 and 1.25.
7. **[v2.1] OPEN: `tFlatMax` default.** 0.2 is proposed. It lies in the empty gap between zero-order (T = 0) and the lowest Type II value in the ladder (0.45). It has not been tested on real flat profiles.
8. **[v2.1] OPEN: T on the common window.** T is taken over each profile's own range, so two profiles are compared over different levels. On the infill data, T over the shared window reads differently from T over the own range (section 9.5). Whether to also report T on the common window is not decided.
9. **[v2.1] OPEN: noise.** The ranges across spans measure smoothing sensitivity only. How T and its boundaries behave on noisy replicates has not been simulated.
10. **[v2.1] OPEN: saved projects.** A `.rlab` saved by 0.4.11 holds no TCS or T. Proposed: open it with the usual "Recalculate" bar (results flagged `outOfDate`) rather than discard it.

---

## 1. What the MTC is

For a cumulative-release profile Q(t), strictly increasing in t:

    c(Q) = dt/dQ        units: min per % of dose

It is the time spent per increment released, the reciprocal of the instantaneous release rate, plotted against Q.

- Multiplying the release rate by λ rescales the curve by 1/λ. **Cost level** (size of c) and **cost shape** (how c changes with Q) are separate. Costs are ratios on each formulation's own dose and are dimensionless in shape.
- Shape classes: **Type I flat** (zero-order, c = 1/k), **Type II bounded rising** (Higuchi, c = 2Q/k²; Korsmeyer–Peppas with n < 1), **Type III divergent** (first-order, Hixson–Crowell, Weibull; c grows without bound near a ceiling).
- **[v2.1]** TCR measures how much cost rises between two levels. T measures what kind of rise it is: 0 for flat cost, 1 for Higuchi (c proportional to Q), above 1 for cost that climbs faster than Q. The Types are readings of these numbers (section 4.7). The MTC is a comparative classifier and not a mechanistic one.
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
- If `t = 0` is missing, add `(0, 0, 0)` and tell the user. A non-zero first mean is forced to 0 and the user is told.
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

| Setting | Default | Notes |
|---|---|---|
| `spanLo`, `spanHi`, `spanStep` | 0.40, 0.90, 0.01 | 51 smoothing spans. |
| `dQ` | 2.5 | Level step in %, used by the dQ-grid view and the level table. |
| `Q_start` | 0 | First level. |
| `reachMin` | 0.9 | Fraction of spans that must reach a level or point for it to be shown. |
| `txLevels` | 10, 50 | Anchor levels (Q10, Q50), plus the last supported level. |
| `flatLo`, `flatHi` | 0.67, 1.5 | **TCR flat band** (was the F band). OPEN: the author's recent runs used 0.85, 1.25 (0.2 item 6). |
| `tFlatMax` | 0.2 | **[v2.1]** Upper edge of "T near 0". OPEN (0.2 item 7). |
| `tDivMin` | 1.25 | **[v2.1]** Lower edge of the Type III reading of T. Where the Type II and Type III bands meet in the synthetic ladder (section 9.5). |
| `wideRatio` | 2 | Range-wide note on TCR. Since v2.1 it adds a note and no longer changes a label. |
| `divergentF` | 3 | **Retired in v2.1** with the old class rule. Kept in saved projects and ignored. |

There is no SD floor, no fine time grid, no seed, no resample count and no method selector. The settings drawer exposes `dQ`, the span range and step. Q_start, `reachMin` and the class boundaries are under Advanced. Settings are saved with the project. There is no option to work on the observed points: the calculation always uses the smoothed curve.

---

## 3. The MTC pipeline (the only method)

Run once per formulation and per smoothing span `f` in the span list (0.40, 0.41, …, 0.90).

### Step 1. LOWESS

Locally weighted linear regression of Q on t, on all points including the `t = 0` row.

- Neighbours: `k = floor(f · n_points)`.
- Weights: tricube on distance to the k-th nearest time.
- Robustness: 3 iterations (bisquare reweighting).
- Evaluated at the observed times. Matches the statsmodels `lowess` definition (verified to 1e-6).

### Step 2. Isotonic regression

Pool-adjacent-violators on the LOWESS values, giving a non-decreasing `Q_s(t_j)` at the sampling times.

### Step 3. Monotone interpolation t(Q)

Take the unique isotonic Q values, each paired with its earliest time, and build a monotone cubic Hermite (PCHIP) `t(Q)`. There is no extrapolation: nothing is computed above `Q_s` at the last sampling time.

### Step 4. Cost

Two cost definitions, from the same smoothed curve. The Cost tab chooses what to plot (section 4.3).

**(a) Cost at the sampling times (default).** For sampling time `t_j`, per span:

    c(t_j) = ( t_{j+1} − t_{j−1} ) / ( Q_s(t_{j+1}) − Q_s(t_{j−1}) )

One-sided at the first and last time. The value is NaN where `Q_s` is flat over that stretch (denominator ≤ 1e-9). The x-position is `Q_s(t_j)`. No grid, no inversion and no interpolation of the cost.

**(b) Cost on a Q-level grid.** Levels `L = [Q_start, Q_start + dQ, …]` up to the top reached. Per level, `t(L_i)` from the PCHIP `t(Q)`. Then per interval:

    c_i = ( t(L_{i+1}) − t(L_i) ) / dQ         plotted at  Q_mid = ( L_i + L_{i+1} ) / 2

The descriptors of section 4.1.1 are all taken on this grid, from the level costs `c_i`, per span.

### Step 5. Combine across spans

For every output point (time or level):

- **Point = median** of the cost across spans.
- **Range = minimum and maximum** across spans. This range is a smoothing-sensitivity range. **It is not a confidence interval** and must never be labelled as one.
- A point is **shown** only if at least `reachMin` of the spans produced a finite value there.

### Step 6. Per-curve truncation

Each curve has an optional `tmax`. Points after it are dropped before smoothing, so a long plateau need not distort the fit. Curves can be included or excluded from a run. Truncation is stated in the figure footnote.

---

## 4. Outputs of the MTC module

### 4.1 Per formulation

1. **Cost at each sampling time:** `t`, `Q` (median and range), `c` (median, min, max), `reach`, shown flag.
2. **Level table:** `level`, `Q_mid`, `c`, `c_lo`, `c_hi`, `reach`, `plateau_flag`, shown flag.
3. **Smoothed curve:** `(tg, f)`, the median curve over spans, exportable.
4. **Anchors:** cost at **Q10**, **Q50** and the **last supported level**, found by log-linear interpolation between supported midpoints. With the median and the range across spans.
5. **Descriptors** (defined in 4.1.1): the cost at the first supported level, **TCR** over the common window, **TCR_full** over the profile's own levels, **[v2.1]** **TCS** and **T** over the profile's own levels, and the curve value at the last sampling time. Do not call that last value a ceiling unless the curve is flat there.
6. **Warnings:** non-monotone input, truncation, flat stretches (NaN costs).

#### 4.1.1 Descriptor definitions **[v2.1]**

All descriptors use the level costs of Step 4(b), per span, then combine across spans as in Step 5 (median, minimum, maximum). A **supported level** is one that at least `reachMin` of the spans reach. For a profile, `a` and `b` are its first and last supported levels. For a run, `A` and `B` are the first and last levels supported in every selected formulation (the **common window**). `Q(i)` is the midpoint of level `i` and `c(i)` its cost.

A span contributes to a descriptor only if the costs it uses are finite and positive. A descriptor is shown only if at least `reachMin` of the spans contribute.

| Descriptor | Per-span value | Units | Taken over |
|---|---|---|---|
| **TCR** | `c(B) / c(A)` | none | the common window |
| **TCR_full** | `c(b) / c(a)` | none | the profile's own levels |
| **TCS** | `( c(b) − c(a) ) / ( Q(b) − Q(a) )` | min per % per % | the profile's own levels |
| **T** | `TCS · ( Q(a) + Q(b) ) / ( c(a) + c(b) )` | none | the profile's own levels |

T is the same as the ratio of two relative changes:

    T = [ (c(b) − c(a)) / (c(b) + c(a)) ]  /  [ (Q(b) − Q(a)) / (Q(b) + Q(a)) ]

Properties, all MUST hold in the implementation:

- TCR and T are unchanged when all times are multiplied by a constant (a faster or slower profile of the same shape) and when Q is rescaled (percent of dose or mg). TCS is not: a profile made 8 times faster has an 8 times smaller TCS.
- T is 0 for a flat cost and exactly 1 when `c` is proportional to `Q`. It is an endpoint (arc) estimate of the exponent in cost ∝ Q^T: exact at 0 and 1 and an approximation otherwise (Peppas n = 0.7 over 6.25% to 16.25% gives T = 0.45 against 0.43 for the exponent of the exact cost law).
- T depends on the levels it is taken between. Exact first-order cost gives 1.58 over 26 to 96%, 0.95 over 1.25 to 96% and 0.18 to 0.33 over ranges that end at 26 to 46%. The levels MUST be shown beside every T.
- A T above 1 does not prove a ceiling: a bounded Peppas curve with n of 0.40 to 0.45 gives 1.2 to 1.4 over 6.25% to 16.25%.
- TCS MUST appear only in per-profile views, with the note "within a profile only". It MUST NOT appear in a cross-formulation table, a ranking or a comparison.

### 4.2 Between formulations

- **Common midpoints:** levels supported in every selected formulation.
- **Pair changes:** for each pair, the **ratio** and **difference** of anchor costs, as median and range across spans. There are no "resolved" or "significant" verdicts.
- **Shape comparison:** `c / c_ref` on the common midpoints, per span first, then median and range.
- **[v2.1]** TCR is the descriptor compared across formulations. T and TCR_full are read per profile beside it.

### 4.3 Cost tab

- Options bar above the chart:
  - **Points:** at sampling times (default) or on the dQ grid.
  - **Cost axis:** linear (default, starts at 0) or log.
  - **Error bars:** min–max across spans (default shown).
- Points are plotted at the median. Asymmetric error bars run from `c_min` to `c_max`. There is no shaded band.
- The Q-axis position of a time-mode point is the median smoothed Q at that time, so grid lines coincide with the sampling times.
- Tables: Anchors, Changes, **[v2.1]** Descriptors (4.7), "Cost at each sampling time", level-by-level detail.
- Every figure carries a footnote: dQ (grid mode only), LOWESS and span range, truncation if any, and "points: median over spans; error bars: min to max across spans, not a confidence interval".

### 4.4 Required plots

(A) Release profiles with ±SD error bars where SD was given. (B) Cost curves (4.3). (C) Normalised shape. Legend is stacked under the title, draggable, and snaps to the top, right, left or bottom. Export SVG and PNG.

### 4.5 Excel and CSV export

Workbook sheets, in order: `Data`, `Settings`, `Descriptors`, `Anchors`, `Changes`, then per formulation `MTC <name>` (level table with `c_median`, `c_lo`, `c_hi`), `Cost by time <name>`, `Curve <name>`, `Fits <name>`, then `GoF <measure>` (one sheet per measure, section 6.5).

- **[v2.1]** `Settings` lists every setting of 2.2, including `tFlatMax` and `tDivMin`.
- **[v2.1]** `Descriptors` has one row per formulation with these columns: `profile`, `window_lo`, `window_hi`, `TCR`, `TCR_lo`, `TCR_hi`, `own_lo`, `own_hi`, `TCR_full`, `TCR_full_lo`, `TCR_full_hi`, `TCS`, `TCS_lo`, `TCS_hi`, `T`, `T_lo`, `T_hi`, `reading`, `rule`. `window_*` and `own_*` are level midpoints in % released.
- NaN and Infinity MUST NOT be written to a numeric cell (Excel reports a corrupt file). They are written as empty cells.
- Sheet names are limited to 31 characters, stripped of `\ / ? * [ ] :`, and made unique with a ` (2)` suffix.
- CSV export writes one file per table, with empty cells for NaN.

### 4.6 Wording and guardrails

See section 8.

### 4.7 Advisory reading of TCR and T **[v2.1]**

Shown with its rule beside it. Never called a mechanism. This replaces the 0.4.11 rule (see the end of this section).

Let `[t_lo, t_hi]` be the range of T across spans, and `[r_lo, r_hi]` the range of TCR across spans.

| Reading | Rule, tested in this order |
|---|---|
| Not classified | Fewer than two supported cost points, or T is not shown |
| Flat-like (Type I) | `t_hi < tFlatMax` and `[r_lo, r_hi]` inside [`flatLo`, `flatHi`] |
| Divergent-like (Type III) | `t_lo ≥ tDivMin` |
| Bounded rising-like (Type II) | `t_lo ≥ tFlatMax` and `t_hi < tDivMin` |
| Undetermined | Anything else: the range of T straddles `tFlatMax` or `tDivMin`, or T is near 0 while TCR lies outside the flat band |

- The reading line always states the rule that fired and which boundary an Undetermined range straddles.
- If the TCR range is wide (`r_hi / r_lo` above `wideRatio`) the reading adds the note "TCR range wide". The note does not change the reading.
- The boundaries are working values. The reading is a comparison of cost behaviour and is not a decision about mechanism. The range across spans holds smoothing sensitivity only, so assay noise will widen it.
- A reading on a boundary is unstable: the author's guidance is to lead with the numbers (TCR, TCR_full, T and their ranges) and say that the reading sits on a boundary.

**Deprecated: the 0.4.11 rule.** 0.4.11 labelled a profile Flat-like when the range of F lay inside [`flatLo`, `flatHi`], Divergent-like when `F_full ≥ divergentF` and log-cost was convex over the last three supported points, and Bounded rising-like otherwise. It measured how much cost rises between two levels and not what kind of curve it is, so it could mislabel profiles (a flat-looking early window on a profile that rises later, a one-step rise read as divergent). From v2.1 it is removed. `divergentF` and the convexity test are retired.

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
- **Algorithm:** bounded Levenberg–Marquardt, with 24 multi-starts inside the bounds. Parameters sitting on a bound are flagged.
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

- Points are the **same points as the Cost tab**: the median cost at each sampling time, at the smoothed Q, with min–max error bars. They use the same options (Points, Cost axis, Error bars), which appear above the panels.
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
- Tabs: Release, Cost (MTC), Model fits. The right pane can be expanded to the full window.
- Settings drawer as in 2.2.

### 7.2 Project file

- Extension `.rlab`. JSON: `format: "releaselab"`, `version: 2`, with model (data), settings, `kin`, `legendPos`, `costOpt`, `run` (MTC result), `fits` (kinetics results) and `outOfDate`.
- **Results are always saved.** If the data or settings changed after the results were calculated, they are saved flagged in `outOfDate`. On opening they show the usual "Recalculate" bar instead of disappearing. Up-to-date results open without a bar.
- Entering or filling n does not mark results out of date. Renaming a formulation does not either.
- A saved MTC result without the current `nSpans` field (from before 0.4.6) is discarded on open.
- **[v2.1]** A saved result without TCS and T (from 0.4.11) is opened flagged `outOfDate` and shows the "Recalculate" bar. OPEN (0.2 item 10).
- Opening a project from the command line, or by double-clicking, loads it. A second launch passes its file to the already-running window (single instance).

### 7.3 Installer

- A per-user NSIS installer, `ReleaseLab-Setup-<version>.exe`. No administrator rights. Installs to `%LOCALAPPDATA%\Programs\ReleaseLab` (or the folder from a previous install, read from the registry).
- Registers `.rlab` → `ReleaseLab.Project` for the current user, with the document icon for files and the app icon for the program. Opens files by double-click.
- Creates Start menu and desktop shortcuts and an Apps & features entry showing the version. Installing over an older version overwrites files in place. Files removed in a newer version are not deleted, and a running instance can block the update. The app should be closed first.
- Not signed. Windows SmartScreen may warn.
- ElectronJS. The calculation runs in the main process. Fitting runs in a worker so the UI stays responsive.

---

## 8. Wording and guardrails

- Never write "mechanism", "proves" or "confirms" for an MTC result. Use "release behaviour differs", "cost shape resembles", "class-like".
- The min–max range is a **smoothing-sensitivity range**. Never call it a confidence interval and make no claim of statistical significance from it.
- No extrapolation beyond the last sampling time.
- No class reading without its rule.
- Costs compare shape and ratio, not absolute level, across formulations with different doses.
- **[v2.1]** Use the names TCR, TCR_full, TCS and T. Do not write "F" or "F-value" for a descriptor.
- **[v2.1]** The Types are working boundaries on TCR and T and not hard rules. The MTC is a comparative classifier and not a mechanistic one.
- **[v2.1]** A T above 1 does not prove a ceiling or divergence. Say "cost grows faster than Q".
- **[v2.1]** Always show the levels a TCR or T was taken between, with the step (section 4.1.1).
- **[v2.1]** TCS is never compared, ranked or tabulated across formulations.
- **[v2.1]** The ranges of TCR and T hold smoothing sensitivity only. Say so wherever they appear.

---

## 9. Verification

### 9.1 Automated checks in the repository

- Unit tests (37 at 0.4.11): zero-order gives a flat cost 1/k; 51 spans with median, min and max; no extrapolation; non-monotone input warns; anchors and changes carry no verdict; cost at sampling times does not depend on dQ; defaults are dQ 2.5 and Q_start 0; LOWESS, isotonic and PCHIP match the reference implementation to 1e-6; export cells contain no NaN or Infinity; SD header recognition.
- **[v2.1]** Add: zero-order gives TCR 1 and T 0; T is 1.00 on an exact `c = 2Q/k²` cost curve; multiplying all times by 8 leaves TCR and T unchanged and divides TCS by 8; rescaling Q leaves TCR and T unchanged; the tablet anchors of 9.5 agree with the reference implementation (Appendix A.2) to 0.01 on the medians.
- End-to-end checks (Electron): paper, smoke, fits, paste, full, legend, oldrun, import, save. Each prints PASS or FAIL.

### 9.2 Comparison with the manuscript (infill data, 6.25% to 16.25% window)

| Quantity | Paper | ReleaseLab (median over spans) |
|---|---|---|
| Cost ratios between infill levels (50 / 75 / 100 %) | 1.08 / 1.42 / 4.11 | **[v2.1]** 1.07 / 1.44 / 4.19 (17 Dec run, all points). The v2.0 table gave 1.10 / 1.42 / 4.03 from an earlier run. |
| 100 % infill cost, 6 % → 16 % released | about 12 → about 50 min per % | 12.3 → 49.8 |
| 100 % infill cost at 14 % | about 40 | 36.8 (range across spans 34.8–39.1) |

The paper's value sits at the top of the span range because the curve is steep there and isotonic pooling at the 240 min dip makes it unstable. Local-quadratic LOWESS and other window rules were tested and match worse than the local-linear, floor-window, three-iteration form used here.

### 9.3 Test fixture

The five-profile fixture (Mod, Micro1:1, Micro1:2, HotM1:1, HotM1:2) from v1.1 remains in `test/golden.json` for fits and for the end-to-end tests. Its cost values from v1.1 were produced by the retired method and are not valid targets. Regenerate reference values from the current build before using them as a regression baseline.

### 9.4 Manual checks

- Zero-order data (Q = k·t) gives a flat cost of 1/k at every point.
- Raw check for the Mod profile: time to reach 40 % and 50 % by linear interpolation between the bracketing points (t = 30 → 60 covers 33.35 → 49.5, then 60 → 90 covers 49.5 → 62.35). The cost over 40–50 % is about 1.88 min per %. The LOWESS-smoothed value will differ a little.

### 9.5 Descriptor anchors **[v2.1]**

Computed with the reference implementation of Appendix A.2 (LOWESS, 51 spans, dQ 2.5, Q_start 0, reachMin 0.9). Medians, with the range across spans in brackets. A build MUST reproduce the medians to 0.01 or the difference MUST be explained.

**Infill tablets at pH 1.2** (the author's dissolution data, 11 sampling times from 0 to 480 min). TCR is taken on the common window; TCR_full, TCS and T on each profile's own range.

| Tablet | Run | TCR window (%) | TCR | Own range (%) | TCR_full | TCS (min per % per %) | T | Reading with defaults |
|---|---|---|---|---|---|---|---|---|
| 50 % | All points | 6.25 to 16.25 | 1.07 (0.99 to 1.24) | 3.75 to 43.75 | 2.83 (2.16 to 3.98) | 0.276 | 0.57 (0.44 to 0.71) | Type II |
| 75 % | All points | 6.25 to 16.25 | 1.44 (1.30 to 1.51) | 3.75 to 28.75 | 2.02 (1.77 to 2.43) | 0.444 | 0.44 (0.36 to 0.54) | Type II |
| 100 % | All points | 6.25 to 16.25 | 4.19 (2.42 to 7.83) | 6.25 to 16.25 | 4.19 (2.42 to 7.83) | 3.934 | 1.38 (0.93 to 1.74) | Undetermined (straddles 1.25) |
| 50 % | Cut at 420 min | 3.75 to 13.75 | 1.12 (1.02 to 1.15) | 3.75 to 46.25 | 2.22 (1.62 to 2.68) | 0.165 | 0.45 (0.28 to 0.54) | Type II |
| 75 % | Cut at 420 min | 3.75 to 13.75 | 1.26 (1.09 to 1.38) | 3.75 to 26.25 | 1.86 (1.57 to 2.05) | 0.409 | 0.40 (0.30 to 0.46) | Type II |
| 100 % | Cut at 300 min | 3.75 to 13.75 | 4.10 (2.95 to 4.46) | 3.75 to 13.75 | 4.10 (2.95 to 4.46) | 2.548 | 1.06 (0.86 to 1.11) | Type II |

Reading with defaults uses `tFlatMax` 0.2 and `tDivMin` 1.25. For comparison, T taken on the common window instead of the own range (0.2 item 8) is, for 50 / 75 / 100 %: 0.08 (−0.01 to 0.24), 0.41 (0.29 to 0.46) and 1.38 (0.93 to 1.74) in the all-points runs, and 0.10 (0.02 to 0.12), 0.20 (0.07 to 0.28) and 1.06 (0.86 to 1.11) in the cut runs.

**Synthetic ladder.** Noise-free profiles sampled at the infill data's times (0, 30, 60, 90, 120, 180, 240, 300, 360, 420, 480 min): zero-order `Q = 100·t/480`, Higuchi `Q = 100·√(t/480)`, first-order `Q = 100·(1 − exp(−kd·t))` with `kd = ln(100)/480`. TCR is taken on the common window 26.25% to 96.25%; T on each profile's own range.

| Type | Profile | TCR | Own range (%) | T | Reading with defaults |
|---|---|---|---|---|---|
| I | Zero-order | 1.00 (1.00 to 1.00) | 1.25 to 98.75 | 0.00 | Flat-like |
| II | Higuchi | 1.89 (1.69 to 6.05) | 26.25 to 98.75 | 0.53 (0.45 to 1.24) | Type II |
| III | First-order | 12.55 (6.27 to 22.49) | 26.25 to 96.25 | 1.49 (1.27 to 1.60) | Type III |

Take care with the Higuchi row. Its upper T (1.24) lies 0.01 below `tDivMin`, so a test on the reading will flip on a small numerical change. Test the medians and the ranges to 0.01, not the reading. TCS for the ladder at 480 min is 0.054 for Higuchi and 0.339 for first-order (0.135 and 0.847 per 2.5% step); with all times divided by 8 they fall 8-fold to 0.0068 and 0.0424 while T stays at 0.53 and 1.49.

**Exact curves (no smoothing).** Over 6.25% to 16.25%, T is 0.00 for zero-order, 0.12 for Peppas n = 0.9, 0.08 for Hixson–Crowell, 0.13 for first-order with Qmax 100, 0.45 for Peppas n = 0.7 and 1.00 for Higuchi. Over 50% to 90% it is 0.00, 0.11, 1.72, 2.33, 0.44 and 1.00. LOWESS flattens the steep early part of a curved profile: a noise-free Higuchi gives TCR 1.89 and T 0.53 through the pipeline against 3.67 and 1.00 exact on the 26% to 96% window.

---

## Appendix A. Reference implementation (Python)

### A.1 Steps 1 to 5 (cost at the sampling times and on levels)

Mirrors steps 1–5. The JavaScript implementation matches it to 1e-6.

```python
import numpy as np
from statsmodels.nonparametric.smoothers_lowess import lowess
from sklearn.isotonic import IsotonicRegression
from scipy.interpolate import PchipInterpolator

def smooth_one(t, q, frac):
    """LOWESS (local linear, tricube, 3 robust iterations), then isotonic regression."""
    ys = lowess(q, t, frac=frac, it=3, delta=0.0, return_sorted=False)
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

def cost_on_levels(t, qs, dq=2.5, q_start=0.0):
    f, lo, hi = t_of_q(t, qs)
    levels = np.arange(q_start, hi + 1e-9, dq)
    levels = levels[levels >= lo]
    tl = f(levels)
    return (levels[:-1] + levels[1:]) / 2, np.diff(tl) / dq

def mtc(t, q, span_lo=0.40, span_hi=0.90, step=0.01):
    t, q = np.asarray(t, float), np.asarray(q, float)
    C = []
    for frac in np.arange(span_lo, span_hi + 1e-9, step):
        qs = smooth_one(t, q, frac)
        C.append(cost_at_times(t, qs))
    C = np.array(C)                          # 51 spans x time points
    reach = np.mean(np.isfinite(C), axis=0)
    return dict(median=np.nanmedian(C, axis=0), lo=np.nanmin(C, axis=0),
                hi=np.nanmax(C, axis=0), reach=reach, shown=reach >= 0.9)
```

### A.2 Descriptors on the level grid **[v2.1]**

Per span, the cost of each level interval on a fixed grid (NaN where the span does not reach it), then TCR, TCR_full, TCS and T as in 4.1.1. Checked against the anchors of 9.5.

```python
SPANS = np.round(np.arange(0.40, 0.9001, 0.01), 3)

def level_costs(t, q, frac, dq, q_start, n_levels):
    """Cost per level interval on a fixed grid; NaN where the span does not reach."""
    qs = smooth_one(t, q, frac)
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

def level_matrix(t, q, dq=2.5, q_start=0.0, spans=SPANS, q_cap=130.0):
    n = int((q_cap - q_start) / dq)
    C = np.array([level_costs(np.asarray(t, float), np.asarray(q, float), f, dq, q_start, n)
                  for f in spans])
    mid = q_start + dq * (np.arange(n) + 0.5)
    return mid, C                              # C: spans x levels

def supported(C, reach_min=0.9):
    reach = np.mean(np.isfinite(C), axis=0)
    idx = np.where(reach >= reach_min)[0]
    return idx[0], idx[-1]                     # first and last supported level

def _summ(v):
    return np.median(v), v.min(), v.max()

def tcr(C, a, b, reach_min=0.9):
    """Cost ratio c(b) / c(a) per span; median, min, max."""
    ok = np.isfinite(C[:, a]) & np.isfinite(C[:, b]) & (C[:, a] > 0) & (C[:, b] > 0)
    return _summ(C[ok, b] / C[ok, a]) if ok.mean() >= reach_min else None

def tcs_and_t(mid, C, a, b, reach_min=0.9):
    """TCS (min per % per %) and T between levels a and b; median, min, max each."""
    ok = np.isfinite(C[:, a]) & np.isfinite(C[:, b]) & (C[:, a] > 0) & (C[:, b] > 0)
    if ok.mean() < reach_min:
        return None, None
    q0, q1 = mid[a], mid[b]
    c0, c1 = C[ok, a], C[ok, b]
    tcs = (c1 - c0) / (q1 - q0)
    T = tcs * (q0 + q1) / (c0 + c1)
    return _summ(tcs), _summ(T)

def descriptors(profiles, **kw):
    """profiles: {name: (t, q)}. TCR on the common window; the rest on each profile's own range."""
    mats = {k: level_matrix(t, q, **kw) for k, (t, q) in profiles.items()}
    own = {k: supported(C) for k, (mid, C) in mats.items()}
    A = max(v[0] for v in own.values())        # first common level
    B = min(v[1] for v in own.values())        # last common level
    out = {}
    for k, (mid, C) in mats.items():
        a, b = own[k]
        tcs, T = tcs_and_t(mid, C, a, b)
        out[k] = dict(window=(mid[A], mid[B]), own=(mid[a], mid[b]),
                      TCR=tcr(C, A, B), TCR_full=tcr(C, a, b), TCS=tcs, T=T)
    return out
```

---

Change log:

- **v2.1 (18 Dec 2026).** Descriptors renamed: F → TCR, F_full → TCR_full, raw dF_full → TCS, dimensionless dF_full → T. TCS and T added with definitions, properties and export columns (4.1.1, 4.5). The 0.4.11 advisory class rule (F band, F_full ≥ divergentF with convexity) deprecated and replaced by a reading of TCR and T with an Undetermined outcome (4.7); `divergentF` retired; `tFlatMax` and `tDivMin` added; `wideRatio` now adds a note only. Wording guardrails extended (8). Verification: new checks (9.1), updated manuscript comparison (9.2), descriptor anchors (9.5), descriptor reference code (A.2). Open items added (0.2 items 6 to 10).
- v2.0 (17 Dec 2026) rewritten for ReleaseLab 0.4.11: band method removed, manuscript pipeline (LOWESS, isotonic, PCHIP, span range), cost at sampling times, error bars from the span range, goodness-of-fit comparison table, implied-cost view matching the Cost tab, per-panel legends, Korsmeyer–Peppas equation footers, import rules for SD headers, n chip, NaN-free export, results kept in saved projects.
