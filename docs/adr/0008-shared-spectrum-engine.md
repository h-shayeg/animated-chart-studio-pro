# 0008. A shared spectrum engine and one workspace for every tool

- Status: Accepted
- Date: 2026-12-12

## Context

Ten more spectrum tools are planned (FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and
TPD/TPR, steps 9 to 18 of the [roadmap](../roadmap.md)). XRD and Raman, the two built so far, had
been written one after the other, and much of the second was a copy of the first:

- In the backend, `xrd.py` and `raman.py` each had their own input checks, noise estimate,
  Savitzky-Golay smoothing, SNIP baseline, peak search with widths at half height, and parabola
  through the top of each peak. Raman alone had spike removal, the arPLS baseline and a
  Lorentzian band fit, all of which later tools need too: PL fits bands, XPS and TPD deconvolve
  peaks, FTIR and PL see cosmic rays. `xrd_identify.py` and `raman_identify.py` paired peaks with
  reference lines, scored the match and handed out the peaks with the same code.
- On the page, `XrdWorkspace` and `RamanWorkspace` were about 450 lines each and about 90% the
  same: reading the file, choosing its columns, checking the data, running the analysis and the
  identification, saving the work and opening it again, and the alerts. Each results panel had its
  own copy of the CSV download.

Copying a third time, and a tenth, would make a fix in one tool a fix to make in ten.

## Decision

### Backend: `services/spectrum.py`

One module holds the steps, each a plain function of NumPy arrays, with settings in the units of
the tool's own x axis:

| Step | What it does |
| --- | --- |
| `prepare(axis, x, y)` | Checks and sorts the data. An `Axis` gives the tool's words for its messages and the range its x values may take, and the kind of error to raise. |
| `noise`, `detection_floor` | The noise from the jumps between neighbouring points, and the height a peak needs above it. |
| `smooth` | Savitzky-Golay. |
| `despike` | Cosmic-ray spikes: one or two points far above a running median. |
| `snip_baseline`, `arpls_baseline` | The two baselines, with the arPLS stiffness scaled by the point spacing. |
| `find_peaks`, `refine` | Peaks by prominence, with width at half height and a position between the points. |
| `fit_bands`, `band_curves`, `band_area` | All bands fitted together, Lorentzian or Gaussian. |
| `pair_up`, `match_lines`, `assign` | Matching a reference library: pairing, the score, and which reference takes which peak. |

A tool module keeps what belongs to its technique: `xrd.py` the d-spacing and the Scherrer size,
`raman.py` the carbon bands, and the identification modules their libraries and the conversion of
a reference into lines (d-spacings into angles for the wavelength in use). The modules call the
engine; the engine knows no tool.

- **The API does not change**, nor does any number it returns. Before the change, every output of
  both analyses and both identifications was recorded for the sample files with several settings
  (14 analyses, 52 identifications); after it, all of them are equal to the last bit.
- **The Gaussian shape is added now**, though no tool uses it yet, so that the fit is built and
  tested for more than one shape before PL, XPS and TPD rely on it. Its area is checked against a
  numerical integral, as the Lorentzian's is.
- Where the two tools had different rules, each keeps its own, passed in: how many pairs a match
  needs (`min_pairs`), which lines count as strong, and how many new peaks a second reference must
  explain.

### Page: `components/spectrum/SpectrumWorkspace.tsx`

One workspace runs every tool. A tool is a `SpectrumTool`: its id and colour, its texts, its data
checks, its settings (as choices and typed values) and how to save and restore them, its calls to
the API, its ribbon groups (`Settings`) and its results panel (`Results`). `XrdWorkspace` and
`RamanWorkspace` are now such descriptions, of 111 and 135 lines, around the shared workspace.

- What a tool shows and saves does not change: their tests run as before, unchanged.
- The number fields, the choice buttons and the tool colours are shared
  (`components/spectrum/controls.tsx`, `styles.ts`), and so is saving a file
  (`chart/download.ts`), which frees the file only after the browser has taken it, as the chart
  export already did.
- The results panels stay one per tool. What they show differs (Miller indices and sizes for XRD,
  carbon bands for Raman), and a shared panel would need as many options as it saved lines.

## Consequences

- A new tool is a backend module that chains the engine's steps and adds its own science, an
  endpoint, and on the page a tool description with its settings and results. The
  [frontend README](../../frontend/README.md#adding-a-spectrum-tool) lists the steps.
- A fix or an improvement to a step (a better noise estimate, a new baseline) reaches every tool
  at once, and is tested once, on spectra whose answers are known (`tests/test_spectrum.py`).
- The engine's functions are only as general as two tools have shown. A tool that needs more (a
  baseline under a step, as in XPS) adds it to the engine, with its tests, when it is built.
