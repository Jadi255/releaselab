# ReleaseLab

[![DOI](https://zenodo.org/badge/github/1501943430.svg)](https://doi.org/10.5281/zenodo.25443833)

A spreadsheet-style desktop app for drug release (dissolution) analysis. It runs the model-free **marginal time-cost (MTC)** analysis next to classic **kinetic model fitting**, as a replacement for DDSolver.

Built with Electron. Author: Jehad Nasereddin.

## What it does

- **Spreadsheet entry.** Type or paste from Excel, or import xlsx/csv. Each formulation has a mean release column and an optional SD and n (double-click the **n** chip). Replicate columns are averaged for you.
- **Cost (MTC).** The manuscript's procedure, nothing else: LOWESS smoothing, isotonic regression, a monotone cubic t(Q), then cost = dt/dQ on a grid of release levels. Every value is computed over a range of smoothing spans (default 0.4 to 0.9) and reported as a mean with a min–max range, which is a smoothing-sensitivity range and not a confidence interval.
- **Results.** The main table gives one value per formulation: **C′**, the average cost between the first and last supported level, in min per %. A collapsed **Details** tile holds the costs at 10, 50 and 90 % released, the cost at the last supported level, C′ over the levels every formulation reaches (C′_common), pair changes and level-by-level tables. ReleaseLab assigns no class or label; you read the shape from the costs and the curves.
- **Model fits.** Zero-order, first-order, Higuchi, Hixson–Crowell, Korsmeyer–Peppas, Peppas–Sahlin, Weibull, Baker–Lonsdale, Hopfenberg and a custom expression. Bounded Levenberg–Marquardt with multiple starts, per-model data-range limits, weights, optional lag time, confidence and prediction bands, a goodness-of-fit comparison table (R², adjusted R², RMSE, MAE, SSE, AIC, AICc, BIC, MSC) and the model-implied cost on the same axes as the MTC.
- **Export.** Excel (data, settings, descriptors, anchors, level tables, fits, goodness-of-fit), CSV, and SVG/PNG figures. Projects save as `.rlab` files, results included.

## Install

Download a build from the Releases page.

- **Windows:** run `ReleaseLab-Setup-<version>.exe`. It installs per user, needs no administrator rights, and registers `.rlab` files. The installer is not signed, so SmartScreen may warn.
- **macOS:** unzip `ReleaseLab-<version>-mac-arm64.zip` (Apple Silicon) or `-mac-x64.zip` (Intel). The app is not signed. Run `xattr -cr ReleaseLab.app`, then on Apple Silicon `codesign --force --deep --sign - ReleaseLab.app`, then right-click and Open.

## Run from source

Requires Node 18 or newer.

```
npm install
npm start
```

## Test

```
npm test                                                  # unit tests (node:test)
DDSMTC_E2E=test/e2e-smoke.js npx electron .               # UI test (use xvfb-run on a headless Linux box)
```

The e2e scripts are `paper`, `smoke`, `fits`, `paste`, `full`, `legend`, `oldrun`, `import`, `save` and `help`; each prints `[e2e] PASS` or `FAIL` lines.

## Build

```
npx electron-builder --win dir --x64                      # Windows unpacked app in dist/
npx electron-builder --mac zip --arm64 --x64              # macOS zips (build/icon.icns is used)
```

The Windows installer is made from `dist/win-unpacked` with NSIS.

## Layout

- `src/core/` pure maths: `paper.js` (LOWESS, isotonic regression, PCHIP), `mtc.js` (cost, anchors, averages), `kinetics.js` (models and fitting), `data.js` (validation), `util.js`.
- `src/main/` Electron main process, IPC, import/export, and a worker for fitting.
- `src/renderer/` `grid.js` (spreadsheet), `plot.js` (SVG charts), `app.js` (views and actions).
- `test/` unit tests, fixtures and Electron UI tests.

## Method notes

- The calculation always uses the smoothed curve. SD and n are never used in a calculation; they only draw error bars.
- Nothing is extrapolated. A cost at an amount released the data do not reach is shown as "–".
- The defaults follow the manuscript: six spans (0.4 to 0.9, step 0.1), no robustness iterations, 2 % levels starting at 1 %, spans combined by the mean. They can be changed in Settings.
- C′ depends on release speed and on the levels it is taken between, so compare it between formulations only over the same levels (C′_common).

## Citing

If you use ReleaseLab, please cite it. Every release is archived on Zenodo. The badge above links to the DOI that always resolves to the latest version. Version 0.7.1 has its own DOI: [10.5281/zenodo.25443834](https://doi.org/10.5281/zenodo.25443834). GitHub's "Cite this repository" button reads `CITATION.cff`. If you use the marginal time-cost method, please also cite the article listed there.

## License

Apache License 2.0. See `LICENSE` and `NOTICE`.
