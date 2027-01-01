# Chart Studio API

The backend of [Animated Chart Studio](../README.md): a FastAPI service that reads uploaded files,
works out their statistics and analyses X-ray diffraction (XRD) patterns, Raman spectra,
infrared (FTIR) spectra, UV-Vis spectra, photoluminescence (PL) spectra, X-ray photoelectron
spectra (XPS), energy-dispersive X-ray spectra (EDS), X-ray absorption spectra (XAS), nuclear
magnetic resonance (NMR) spectra and mass spectra (MS). It keeps accounts, plans, payments and
saved work in a database.

## Run it

You need [uv](https://docs.astral.sh/uv/). It installs Python 3.14 and the packages.

~~~bash
uv sync
uv run alembic upgrade head
uv run uvicorn chart_studio_api.main:app --reload
~~~

The API is on http://localhost:8000 and its interactive documentation on
http://localhost:8000/docs. To run it in Docker together with the frontend, use
`docker compose up --build` in the folder above; where Docker Hub is blocked, set
`DOCKER_REGISTRY` in `.env` there to a mirror of it (see the main README). The Dockerfile takes
the registry as the build argument `REGISTRY` and installs uv from PyPI.

## Endpoints

| Method and path | Input | Output |
| --- | --- | --- |
| `GET /health` | nothing | `status` and `version` |
| `GET /health/ready` | nothing | `status` and `database`, or status 503 when the database cannot be reached |
| `POST /api/v1/auth/register` | JSON `email`, `password`, and if wanted `display_name` and `locale` (`fa` or `en`) | status 201, the user, and the session cookie; a confirmation email goes out |
| `POST /api/v1/auth/login` | JSON `email` and `password` | the user and the session cookie |
| `POST /api/v1/auth/logout` | the cookie | status 204; the session ends and the cookie is cleared |
| `GET /api/v1/auth/me` | the cookie | the signed-in user, or 401 |
| `PATCH /api/v1/auth/me` | JSON `display_name` and/or `locale` | the user |
| `POST /api/v1/auth/password` | JSON `current_password` and `new_password` | status 204; other browsers are signed out |
| `POST /api/v1/auth/verify-email` | JSON `token` from the email | the user, now confirmed |
| `POST /api/v1/auth/verify-email/resend` | the cookie | status 202; a new link goes out |
| `POST /api/v1/auth/password/forgot` | JSON `email` | status 202, whether or not the address has an account |
| `POST /api/v1/auth/password/reset` | JSON `token` from the email and `new_password` | status 204; every browser is signed out |
| `GET /api/v1/plans` | nothing | the public plans with their features and prices, every feature with its names, `payments_open` and `refund_days` |
| `GET /api/v1/site` | nothing | the `seller` (`name`, `email`, `phone`, `address`, each null until set) and `refund_days` |
| `GET /api/v1/access` | the cookie, if signed in | the caller's `plan`, `ends_at` (the end of the paid time) and `features` |
| `POST /api/v1/payments` | JSON `price_id`; a confirmed email address | status 201 and a card transfer: the unique `amount` in rials, the `card`, `expires_at` |
| `GET /api/v1/payments` | the cookie | the user's payments, newest first |
| `GET /api/v1/payments/{id}` | the cookie | one of the user's payments |
| `POST /api/v1/payments/{id}/claim` | JSON `sender_card_last4`, if wanted | the payment; the buyer says the money is sent, and the admin is emailed |
| `POST /api/v1/payments/{id}/cancel` | the cookie | the payment, cancelled |
| `GET /api/v1/admin/payments` | an admin's cookie; `?amount=` in rials or `?status=`, if wanted | the transfers waiting; those that asked for that amount in the last 7 days; or the latest 50 with that status |
| `POST /api/v1/admin/payments/{id}/confirm` | JSON `reference`, if wanted | the payment, paid; the period is added and the buyer is emailed |
| `POST /api/v1/admin/payments/{id}/reject` | an admin's cookie | the payment, turned down |
| `POST /api/v1/admin/payments/{id}/refund` | JSON `reason`, if wanted | the payment, refunded; its period is taken back, later ones move earlier, and the buyer is emailed; 409 if it is not paid |
| `GET /api/v1/admin/users` | `?q=` part of an address or name, `?offset=`, `?limit=` (25) | `items` (address, name, role, on/off, email confirmed, plan, paid until, joined, last sign-in) and `total` |
| `GET /api/v1/admin/users/{id}` | an admin's cookie | the account with its features, saved work, periods, payments and latest audit events |
| `PATCH /api/v1/admin/users/{id}` | JSON `role` and/or `is_active` | the account; switching off ends its sessions; 409 `own_account` for the admin's own role or account |
| `POST /api/v1/admin/users/{id}/grant` | JSON `plan` and `days` (1 to 3660) | the account, with the days added after any paid time left |
| `POST /api/v1/admin/users/{id}/revoke` | JSON `plan` | the account, with every period of the plan that has not ended taken back |
| `GET /api/v1/admin/plans` | an admin's cookie | every plan with its limits, features and all its prices |
| `PUT /api/v1/admin/plans/{code}/prices/{days}` | JSON `toman` | the plan, with that price set and on sale |
| `DELETE /api/v1/admin/plans/{code}/prices/{days}` | an admin's cookie | the plan, with that price off sale |
| `GET /api/v1/admin/audit` | `?action=` (the start, such as `payment.`), `?target=`, `?offset=`, `?limit=` (50) | `items` (time, action, admin, target, details, address) and `total`, newest first |
| `GET /api/v1/usage` | the cookie | `projects` and `storage_bytes`, with the plan's `max_projects` and `max_storage_bytes` (null for no limit) |
| `GET /api/v1/projects` | the cookie | the user's projects, the most recently changed first, each with `dataset_count`, `analysis_count` and `size_bytes` |
| `POST /api/v1/projects` | JSON `name` and, if wanted, `description` | status 201 and the project; 403 `project_limit` when the plan keeps no more |
| `GET /api/v1/projects/{id}` | the cookie | the project with its `datasets` and `analyses` (without their settings and results) |
| `PATCH /api/v1/projects/{id}` | JSON `name` and/or `description` (null clears it) | the project |
| `DELETE /api/v1/projects/{id}` | the cookie | status 204; its files and analyses go with it |
| `POST /api/v1/projects/{id}/datasets` | a form with `file` and, if wanted, `header=false` | status 201 and the saved file with its columns; 200 and the same file when it is already in the project; 403 `storage_full` |
| `GET /api/v1/datasets/{id}` | the cookie | the saved file's name, size, header setting, columns and project |
| `GET /api/v1/datasets/{id}/file` | the cookie | the file exactly as it was uploaded |
| `DELETE /api/v1/datasets/{id}` | the cookie | status 204; analyses of it keep their results |
| `POST /api/v1/projects/{id}/analyses` | JSON `tool`, `name`, `settings`, and if wanted `dataset_id` and `result` | status 201 and the analysis; 403 `tool_not_in_plan` or `storage_full`, 413 `too_large` |
| `GET /api/v1/analyses` | the cookie; `?limit=` from 1 to 50, 10 by default | the history: the analyses saved or changed most recently, across all projects |
| `GET /api/v1/analyses/{id}` | the cookie | the analysis with its `settings` and `result` |
| `PATCH /api/v1/analyses/{id}` | JSON `name`, and/or `settings` with `result` | the analysis; new work needs the tool in the plan, a new name does not |
| `DELETE /api/v1/analyses/{id}` | the cookie | status 204 |
| `POST /api/v1/datasets/parse` | a form with `file` and, if wanted, `header=false` | the table: `filename`, `rows`, `columns`, `data` and `summary` |
| `POST /api/v1/analysis/summary` | JSON `{"rows": [...]}`, up to 100 000 rows | the summary of those rows |
| `POST /api/v1/xrd/analyze` | JSON with `two_theta`, `intensity` and settings | the smoothed, baseline and corrected curves, and the peaks |
| `POST /api/v1/xrd/identify` | JSON with the peaks and the measured range | the matching materials and the Miller indices of each peak |
| `POST /api/v1/raman/analyze` | JSON with `shift`, `intensity` and settings | the despiked, smoothed, baseline, corrected and fitted curves, the peaks, the number of spikes removed and, for a carbon, its bands |
| `POST /api/v1/raman/identify` | JSON with the peaks, `shift_min`, `shift_max` and `tolerance` | the matching materials and the material of each peak |
| `POST /api/v1/ftir/analyze` | JSON with `wavenumber`, `intensity`, `y_kind` and settings | the absorbance, smoothed, baseline and corrected curves, the peaks with the groups that could explain each, the groups named, and the points that let no light through |
| `POST /api/v1/uvvis/analyze` | JSON with `wavelength`, `intensity`, `y_kind`, `transition` and settings | the absorbance or F(R), the peaks, the Tauc plot with its line and band gap (and the band gap corrected for absorption below the edge), and the concentration when ε is given |
| `POST /api/v1/pl/analyze` | JSON with `wavelength`, `intensity`, `band_shape`, `fit_axis`, `excitation_wavelength` and settings | the emission bands with positions and widths in nm and eV, the fit on both axes, the excitation light named, and the integrated emission |
| `POST /api/v1/xps/analyze` | JSON with `energy`, `intensity`, `mode` (`survey` or `region`) and settings | the charge-corrected binding energies; for a survey the peaks with their lines, the elements with their windows, backgrounds and atomic percent; for a region the background, the fitted components and the possible chemical states of each |
| `POST /api/v1/xas/analyze` | JSON with `energy`, `mu` and settings | μ(E) with its pre-edge line, post-edge curve, normalized and flattened spectra, E0, the edge step, the white line and the edges near E0; above the edge the AUTOBK background, χ(k), its weighting and window, and χ(R) with its peaks |
| `POST /api/v1/nmr/analyze` | JSON with `shift`, `intensity`, `nucleus`, `frequency` and settings | the referenced spectrum less its baseline, the offset applied, the lines, the signals with their multiplicity, couplings, integral, number of nuclei, concentration and kind (sample, solvent, water, standard, ¹³C satellite), and the data line |
| `POST /api/v1/ms/analyze` | JSON with `mz`, `intensity`, `polarity`, `tolerance` and settings, and a `formula` if wanted | the spectrum, whether it is profile data or centroids, the peaks with their resolution and charge, the isotope clusters (with Cl/Br patterns), neutral masses from pairs of adducts, and for a formula its masses and each adduct with its m/z, isotope pattern beside the spectrum's, error and pattern match |
| `POST /api/v1/thermal/analyze` | JSON with `temperature`, `signal`, `mode` (`tga` or `dsc`) and settings | the temperatures in °C; for TGA the mass in % of the start, the DTG, each step with its range, onset, end, fastest point, loss (in %, mg and g/mol) and the gases it fits, the residue and where 5, 10 and 50 % is gone; for DSC the heat flow in W/g, each peak with its kind, range, onset, top, end, height, enthalpy and baseline, the glass transition with its ΔCp and baselines, and the melting, cold crystallization and crystallinity |
| `POST /api/v1/tpdr/analyze` | JSON with `temperature`, `signal`, `mode` (`tpr` or `tpd`) and settings | the temperatures in °C, the signal (turned over if asked) and its baseline; the range analysed with the signal less its baseline, the components and their sum, R²; each component's top, width, height, area over temperature and over time, share, µmol and µmol/g, and for TPD Redhead's energy; and the totals over the range |
| `POST /api/v1/eds/analyze` | JSON with `energy`, `counts`, `beam_energy` and settings | the corrected energies, background and fit, the calibration and resolution used, the peaks with their lines (escape and sum peaks marked), and each element with its family, counts and uncertainty, absorption correction, weight and atomic percent and its fitted lines |

Input that cannot be used gets status 422 with the reason in `detail`. A file over the size limit
or a table over the row limit gets status 413. A file that would unpack to far more
than its size (an Excel, mzML or compressed JCAMP-DX file) is turned down with 422. Too many
attempts at signing in, signing up or asking for emails, and too many files read, analyses run, saves or payments opened, get status 429
with a `Retry-After` header (the limits are in `api/auth.py` and `api/limits.py`). The Raman, FTIR,
UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR endpoints, and those of every paid tool to come, answer 401 without an account and 403 when the plan does not include
the tool. A request that changes something
and comes from another site gets 403.

The saved-work endpoints say what kind of refusal it was, so the page can explain it in its own
language: `{"detail": {"code": "storage_full", "message": "Your plan stores up to 50 MB ..."}}`.
The codes are `not_found` (404, also for someone else's work), `project_limit`, `storage_full`
and `tool_not_in_plan` (403), `too_large` (413), `unknown_tool` and `dataset_elsewhere` (422),
and `file_damaged` (500, a saved file that is missing or changed).

### A parsed file

Each column has a `name`, a `kind` (`numeric`, `datetime`, `boolean` or `text`) and its number of
`missing` values. The `summary` adds, per column, the number of `unique` values, the statistics of
a number column (`count`, `mean`, `std`, `min`, `q25`, `median`, `q75`, `max`) and the five most
frequent values of a text or yes/no column. Its `correlation` covers the first 30 number columns.

### XRD settings

| Field | Default | Meaning |
| --- | --- | --- |
| `wavelength` | `1.5406` | X-ray wavelength in Å (Cu Kα1) |
| `smoothing_window` | `9` | points in the smoothing window; `0` switches smoothing off |
| `baseline_method` | `snip` | `snip` removes the baseline, `none` keeps it |
| `baseline_window` | `5.0` | width of the baseline window in degrees |
| `min_prominence` | `3.0` | smallest peak, in percent of the tallest one |
| `min_distance` | `0.2` | smallest gap between two peaks in degrees |
| `shape_factor` | `0.9` | K in the Scherrer equation |
| `instrument_broadening` | `0.0` | peak width caused by the instrument, in degrees |

A pattern needs between 20 and 200 000 points, with angles between 0 and 180 degrees and no
repeated angle.

## How the XRD analysis works

The steps every tool shares (checks, smoothing, spikes, baselines, peaks, band fits and the
matching of a library) are in `services/spectrum.py`, each a plain function tested on spectra
whose answers are known ([ADR 0008](../docs/adr/0008-shared-spectrum-engine.md)). The XRD and
Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, thermal and TPD/TPR modules chain them and add what belongs to their technique.

1. The points are sorted by angle and checked.
2. The intensity is smoothed with a Savitzky-Golay filter.
3. The baseline is found with the SNIP method and taken off.
4. Peaks are found by their prominence. A peak must stand out by the chosen share of the tallest
   peak and by five times the noise of the data, whichever is larger.
5. The top of each peak is refined with a parabola through its three highest points, and its
   width is measured at half its height (FWHM).
6. The spacing comes from Bragg's law, `d = λ / (2 sin θ)`, and the crystallite size from the
   Scherrer equation, `size = K λ / (β cos θ)`, where `β` is the width after the instrument's
   share is taken off.

To name the material, the lines of each reference material are turned into angles for the
wavelength in use and paired with the measured peaks, closest first, within the tolerance. The
score combines how much of the material's strong lines were found with how much of the measured
intensity they explain. Materials that score at least 0.4 are returned, the best five at most,
and each peak gets the Miller indices of the first material that explains it.

### Raman settings

| Field | Default | Meaning |
| --- | --- | --- |
| `laser_wavelength` | `532` | laser wavelength in nm, used for the size La |
| `despike` | `false` | replace cosmic-ray spikes before anything else |
| `despike_threshold` | `8` | how far above its neighbours a point must be to count as a spike, in units of the noise |
| `smoothing_window` | `7` | points in the smoothing window; `0` switches smoothing off |
| `baseline_method` | `arpls` | `arpls` for a smooth, broad background, `snip` for a window-based baseline, `none` keeps it |
| `baseline_smoothness` | `6` | stiffness of the arPLS baseline, from 1 (follows the data) to 10 (almost straight) |
| `baseline_window` | `150` | width of the SNIP window in cm⁻¹ |
| `min_prominence` | `3` | smallest peak, in percent of the tallest one |
| `min_distance` | `8` | smallest gap between two peaks in cm⁻¹ |
| `peak_shape` | `lorentzian` | `lorentzian` fits the bands, `none` only measures them |

A spectrum needs between 20 and 200 000 points, with shifts between −2000 and 10 000 cm⁻¹ and
no repeated shift. The points may come in either order.

## How the Raman analysis works

1. The points are sorted by shift and checked.
2. If asked, cosmic-ray spikes are replaced. A spike is a run of one or two points far above a
   running median while the points two places away are ordinary; a real band is wider than
   that, so it is left alone.
3. The intensity is smoothed with a Savitzky-Golay filter.
4. The baseline is found with arPLS or SNIP and taken off. The arPLS stiffness is scaled by the
   point spacing, so the same setting gives the same baseline at any step size.
5. Peaks are found by their prominence, as in the XRD analysis.
6. With `peak_shape` set to `lorentzian`, all the bands are fitted together as a sum of
   Lorentzians (up to 40 bands). The area of each band is `π/2 × height × FWHM`. If the fit does
   not settle, the measured values are kept and `fitted` is `false`.
7. If there is a band between 1300 and 1400 cm⁻¹ (D) and one between 1530 and 1625 cm⁻¹ (G), the
   carbon bands are reported, with the 2D band between 2600 and 2760 cm⁻¹ when it is there. The
   size comes from Cançado et al. (2006): `La (nm) = 2.4×10⁻¹⁰ × λ⁴ / (A(D)/A(G))`, with `λ` in nm.

To name the material, the bands of each reference material inside the measured range are paired
with the measured peaks, closest first, within the tolerance. Scoring follows the XRD
identification: materials that score at least 0.4 are returned, the best five at most.

### FTIR settings

| Field | Default | Meaning |
| --- | --- | --- |
| `y_kind` | `transmittance_percent` | what the intensity is: `transmittance_percent` (0–100), `transmittance` (0–1) or `absorbance` |
| `smoothing_window` | `9` | points in the smoothing window; `0` switches smoothing off |
| `baseline_method` | `rubberband` | `rubberband` follows the lowest points from below, `arpls` is a smooth background, `none` keeps it |
| `baseline_smoothness` | `7` | stiffness of the arPLS baseline, from 1 (follows the data) to 10 (almost straight) |
| `min_prominence` | `3` | smallest peak, in percent of the tallest one |
| `min_distance` | `10` | smallest gap between two peaks in cm⁻¹ |
| `tolerance` | `10` | how far outside a group's range, in cm⁻¹, a peak may lie and still be offered that group |

A spectrum needs between 20 and 200 000 points, with wavenumbers between 0 and 15 000 cm⁻¹ and
no repeated wavenumber. The points may come in either order; instruments usually write them from
high to low.

## How the FTIR analysis works

1. The points are sorted by wavenumber and checked.
2. Transmittance is turned into absorbance, `A = −log10(T)`, so bands point up and their height
   follows the amount of what absorbs (the Beer–Lambert law). A point that let no light through
   (T of 0 or less) is read as an absorbance of 4 and counted in `clipped`.
3. The absorbance is smoothed with a Savitzky-Golay filter.
4. The baseline is taken off: by default the rubberband, the lower edge of the convex hull of the
   spectrum, which suits the sloping backgrounds of KBr pellets and ATR; or arPLS.
5. Peaks are found by their prominence, as in the other analyses. The transmittance at each peak
   is read off the data when the data was transmittance.
6. Each peak is offered the functional groups whose band range holds it, or lies within the
   tolerance of it. They are ranked by how well the band's width fits the group's usual shape
   (sharp, medium, broad or very broad; the limits are FWHMs of 40, 120 and 300 cm⁻¹), then by
   how far outside the range the peak lies, then by how narrow the range is. The first four are
   kept, the likeliest first.

The group ranges overlap, so the groups of a peak are candidates and not an identification; a
group is confirmed by its other bands and by other data. The page says so next to the groups.

### UV-Vis settings

| Field | Default | Meaning |
| --- | --- | --- |
| `y_kind` | `absorbance` | what the intensity is: `absorbance`, `transmittance_percent`, `transmittance` (0–1), `reflectance_percent` or `reflectance` (0–1) |
| `smoothing_window` | `7` | points in the smoothing window; `0` switches smoothing off |
| `min_prominence` | `5` | smallest peak, in percent of the tallest one |
| `min_distance` | `10` | smallest gap between two peaks in nm |
| `transition` | `direct` | the kind of transition across the band gap: `direct` plots (F hν)², `indirect` plots (F hν)^½ |
| `fit_low`, `fit_high` | empty | the photon energies (eV) between which the Tauc line is fitted; both empty to find the straight part automatically |
| `epsilon` | empty | the molar absorption coefficient in L mol⁻¹ cm⁻¹; no concentration without it |
| `path_length` | `1` | the path length of the cell in cm |
| `concentration_wavelength` | empty | where the concentration is worked out, in nm; the tallest peak when empty |

A spectrum needs between 20 and 200 000 points, with wavelengths between 100 and 3500 nm and no
repeated wavelength, in either order.

## How the UV-Vis analysis works

1. The points are sorted by wavelength and checked. Transmittance becomes absorbance,
   `A = −log10(T)`. A diffuse reflectance becomes the Kubelka–Munk function
   `F(R) = (1 − R)² / 2R`, which follows the absorption of a powder as absorbance does for a
   solution. Points that cannot be measured (no light through, or a reflectance of 0 or below,
   or above 100 %) are held at the edge of the range and counted.
2. The values are smoothed and the peaks found by their prominence; each peak gets its photon
   energy, `E = 1239.84 / λ` eV.
3. **The Tauc plot**: `(F hν)^n` against `hν`, with `n = 2` for a direct transition and
   `n = 1/2` for an indirect one, scaled so the largest is 1. Above the band gap a straight part
   of it meets zero at the band gap.
4. **The straight part is found automatically** when no range is given:
   - The steepest point of the first rise is read on an even energy grid, as the slope of a line
     fitted over 0.1 eV around each point. The first rise runs up to where the plot first reaches
     half its top, because an analyst draws the line through the first rise, not a later one.
   - Each slope is compared after taking off three times its uncertainty, which grows with the
     noise, so a noisy stretch cannot win by a random bump. Where the plot is about as steep over
     a stretch, the line starts at the beginning of it.
   - From there the line takes in its neighbours, one at a time on the side that fits better. The
     next five points on a side are judged together: the line goes on while their mean distance
     from it is within three times the uncertainty of that distance. A bend moves several points
     to the same side of the line, and noise does not.
   - The noise of each point is measured from second differences of the unsmoothed plot, with
     its sign kept, so a curve does not count as noise and noise around zero is not hidden.
   - The line is fitted to the measured points; smoothing only shapes the plot that is drawn.
   - A line found this way must fit with R² of at least 0.8, rise across its points by at least
     twelve times their noise, and meet zero inside the measured spectrum. Otherwise no band gap
     is given: noise, or a spectrum without an edge, has none.
5. **Absorption below the edge.** A modified semiconductor (doped, with a co-catalyst, with
   defects) also absorbs below its band gap, which pulls the Tauc line down. A line is fitted
   through the half electronvolt that ends 0.1 eV below the band gap; when that absorption is
   more than 1 % of the plot's top, the point where the Tauc line meets it is given as the
   corrected band gap (Makuła, Pacia and Macyk, J. Phys. Chem. Lett. 2018, 9, 6814,
   doi:10.1021/acs.jpclett.8b02892).
6. **Beer–Lambert**: with ε given, `c = A / (ε l)` at the chosen wavelength or the tallest peak.
   A reflectance gives no concentration.

On synthetic powders with gaps of 2.4, 3.2 and 3.8 eV, direct and indirect, with and without
stray light, the band gap comes back within 0.02 eV; in steps of 5 nm, or with three times the
usual noise, within 0.05 eV. No band gap is given for any of 200 spectra of pure noise. The tests
are in `tests/test_uvvis.py`.

### PL settings

| Field | Default | Meaning |
| --- | --- | --- |
| `despike` | `false` | replace cosmic-ray spikes of one or two points |
| `despike_threshold` | `8` | how far above its neighbours a point must be to count as a spike |
| `smoothing_window` | `5` | points in the smoothing window; `0` switches smoothing off |
| `baseline_method` | `offset` | `offset` takes off the dark level of the detector (the 5th percentile of the spectrum), `arpls` a sloping or curved background, `none` keeps it |
| `baseline_smoothness` | `6` | stiffness of the arPLS baseline, from 1 to 10 |
| `min_prominence` | `5` | smallest peak, in percent of the tallest one |
| `min_distance` | `10` | smallest gap between two peaks in nm |
| `band_shape` | `gaussian` | `gaussian` or `lorentzian` bands fitted at the peaks, or `none` to measure them only |
| `fit_axis` | `energy` | fit the bands on photon energy (after the Jacobian conversion) or on wavelength |
| `excitation_wavelength` | empty | the excitation wavelength in nm: the light within 10 nm of it and of twice it is named and kept out of the fit |

A spectrum needs between 20 and 200 000 points, with wavelengths between 100 and 3500 nm and no
repeated wavelength, in either order.

## How the PL analysis works

1. The points are sorted by wavelength and checked. Cosmic-ray spikes are replaced when asked,
   the spectrum is smoothed, and the dark level or background is taken off.
2. **The excitation light.** With the excitation wavelength given, the scattered excitation line
   and the second order of the grating at twice the wavelength (a 325 nm laser shows again at
   650 nm) are not emission. Peaks within 10 nm of either are named as excitation light, left out
   of the fit, the shares of the bands and the integrated emission, and the range is shaded.
3. **The energy axis.** An emission band has its shape on the energy axis, but the spectrometer
   measures per nanometre. The spectrum becomes one per electronvolt by the Jacobian conversion,
   `I(E) = I(λ) λ² / hc` (Mooney and Kambhampati, J. Phys. Chem. Lett. 2013, 4, 3316,
   doi:10.1021/jz401508t), scaled to keep its size at the top of the emission. Without it a broad
   band fitted on the wavelength axis comes out skewed and shifted: a Gaussian 0.6 eV wide at
   2.0 eV moves by more than 0.01 eV.
4. **The bands.** Peaks are found by their prominence, and a Gaussian or Lorentzian band is
   fitted at each, all together, on the chosen axis. Each band gets its position and width in nm
   and in eV, its height on the measured spectrum, its area and its share of the emission. When
   the fit does not converge the bands are measured on the points instead, and the page says so.
5. **The integrated emission** is the area under the corrected spectrum over wavelength, without
   the excitation light. It compares samples measured with the same settings: weaker emission
   from a photocatalyst often means that fewer charges recombine.

On the sample, the two bands built at 3.26 eV (0.12 eV wide) and 2.35 eV (0.50 eV wide) come
back as 3.260 eV and 120 meV, and 2.349 eV and 508 meV. The tests are in `tests/test_pl.py`.

### XPS settings

| Field | Default | Meaning |
| --- | --- | --- |
| `energy_axis` | `binding` | `binding` or `kinetic` energies; kinetic ones become binding energies with the photon energy |
| `source` | `al` | the X-rays: `al` (Al Kα, 1486.6 eV) or `mg` (Mg Kα, 1253.6 eV); it sets the cross sections too |
| `mode` | `survey` | `survey` finds and quantifies the elements, `region` fits the components of one line |
| `charge_reference` | `auto` | `auto` moves the C 1s peak found between 279 and 296 eV to 284.8 eV, `manual` moves `c1s_measured` there, `none` keeps the energies |
| `c1s_measured` | empty | the measured C 1s position in eV, for `manual` |
| `smoothing_window` | `5` | points in the smoothing window, used to find peaks; areas and fits use the counts as measured |
| `background` | `shirley` | `shirley`, `linear` or `none`, under each element's window or under the region |
| `min_prominence` | `2` | smallest peak, in percent of the tallest one |
| `tolerance` | `1` | survey: how far in eV outside a line's usual range a peak may lie and still be that line |
| `elements` | empty | survey: the symbols to quantify instead of the elements found |
| `ke_exponent` | `0.6` | survey: the power of the kinetic energy in each sensitivity; `0` uses Scofield's factors alone |
| `lorentzian_percent` | `30` | region: the Lorentzian share of the GL product shape |
| `positions` | empty | region: where to start the components, in eV after the charge correction |
| `state_tolerance` | `0.5` | region: how far in eV outside a state's range a component may lie and still be offered it |

A spectrum needs between 20 and 200 000 points, with energies between −50 and 2000 eV and no
repeated energy, in either order.

## How the XPS analysis works

1. **Energies.** Kinetic energies become binding energies, `BE = hν − KE`. The counts are
   smoothed to find peaks; areas and fits use them as measured.
2. **Charge correction.** An insulator charges, and every peak moves by the same few eV. The C 1s
   peak of adventitious carbon (C–C and C–H) is taken as 284.8 eV: it is the tallest peak above
   a straight line between 279 and 296 eV, or the position typed. A region without C 1s keeps
   its energies, and the page asks for the C 1s measured in the same session.
3. **The library.** `data/xps_lines.json` has the core levels of 82 elements (Li to U): for each
   line its usual binding energy and the range most compounds fall in (the median and the 5th to
   95th percentiles of the NIST XPS Database), its spin-orbit splitting, and Scofield's
   photoionization cross section at Al Kα and Mg Kα relative to C 1s, computed with xraylib.
   Each element lists its usual quantification line first (Pt 4f rather than 4d, Si 2p rather
   than 2s). [ADR 0012](../docs/adr/0012-xps-library-and-quantification.md) explains the choices.
4. **Survey: the elements.** Peaks are found above a SNIP baseline. The tallest peak no element
   explains yet is offered to every element with a line whose range holds it. An element is
   taken only when its strongest line is seen and at least half the lines it should show are
   found (strong enough, inside the scan, electrons faster than 30 eV); among those, the one that
   shows the most of its lines, then the most often measured, wins. Its doublet partners, weaker
   lines and Auger peak (C, N, O, F and Na KLL) then count as explained. This keeps O 1s from
   being read as Sb 3d5/2, which lies under it: antimony would also show 3d3/2.
5. **Survey: atomic percent.** Each element is integrated on its first line that fits in the
   scan: a window from 4 eV below the peak to 6 eV above the other component of the doublet,
   with a Shirley background under it. Atomic percent is area ÷ sensitivity, normalised, with
   sensitivity = cross section × (KE ÷ KE of C 1s)^`ke_exponent`, the kinetic-energy dependence
   of the escape depth and the analyser. Windows that overlap are reported, since their areas are
   not apart.
6. **Region.** A Shirley background (iterated: at each energy it rises in proportion to the peak
   area below it) is taken off. Components are started at the peaks found, or where typed, and
   fitted together by least squares as Gaussian-Lorentzian products, GL(m) =
   exp(−4 ln2 (1 − m) u²) / (1 + 4 m u²) with u = (E − E₀)/F. Where the fit leaves a hump more
   than five noise levels and 3% of the tallest point high, a component is added there and the
   fit repeated, up to four times, to catch shoulders. Each component gets its position, its
   FWHM (measured on the shape), its area and area share.
7. **Chemical states.** `data/xps_states.json` holds 434 states: for the main line of each
   element, the median binding energy of each simple formula with at least three NIST entries
   (TiO2, Ti, TiN, SrTiO3 ...), with the other component of each doublet added at its splitting,
   and the carbon and oxygen groups of Thermo Fisher's tables (C–C 284.8, C–O 286.0, O–C=O
   288.5, CF2 292 eV; metal oxide 529–530, SiO2 532.9 eV ...). A component is offered the states
   within `state_tolerance` of their range, those of the region's own element first. The region's
   element is the most often measured line whose range holds its tallest component.

On the samples the survey gives O 51.8, Ti 22.4, C 23.9 and N 2.0 atomic percent (built with 52,
22, 24 and 2), with the charge shift of −2.3 eV found; the C 1s region gives its four groups at
284.77, 286.27, 287.85 and 288.89 eV (built at 284.8, 286.3, 287.8 and 288.9). The tests are in
`tests/test_xps.py`.

### EDS settings

| Field | Default | Meaning |
| --- | --- | --- |
| `energy_unit` | `kev` | `kev` or `ev` |
| `beam_energy` | `15` | the accelerating voltage in kV (1 to 40): which lines are excited, and how much |
| `resolution` | `130` | the detector's FWHM at Mn Kα in eV; the starting point when `calibrate` is on |
| `takeoff_angle` | `35` | degrees between the specimen surface and the detector, for the absorption correction |
| `smoothing_window` | `5` | channels in the smoothing of the curve drawn |
| `min_prominence` | `1` | smallest peak, in percent of the tallest |
| `tolerance` | `30` | how far in eV a peak may lie from a line and still be it |
| `elements` | empty | the symbols to quantify instead of the elements found |
| `calibrate` | `true` | correct the energy offset, gain and resolution from the spectrum's own lines first |

A spectrum needs at least 50 channels between 0.15 keV and the beam energy, evenly spaced (they
are put on an even grid when they are not).

## How the EDS analysis works

1. **Lines.** `data/eds_lines.json` holds the K, L and M families of 88 elements (Be to U), built
   from xraylib: each line's energy and share of its family (radiative rates times fluorescence
   yields, L2, L1, M4 and M3 lines weighted by their share of the shell's electrons), the edge of
   the family, its photons per ionization, and the mass attenuation coefficient of every element
   at the main line of every family. Each line is a Gaussian whose FWHM follows the counting
   statistics of silicon, FWHM² = R² + 2.32 eV × (E − 5.899 keV), with R the FWHM at Mn Kα.
2. **The filter.** The bremsstrahlung background has no simple shape, least of all below 2 keV
   where the detector window cuts it and most lines lie. So the spectrum and every line template
   go through Schamber's top-hat filter: a centre one FWHM wide between two negative sides half
   as wide, summing to zero, which takes away any background that is straight over its width.
   Every fit is made on the filtered spectrum, weighted by its counting variance (the filter
   squared, applied to the counts).
3. **Calibration.** A first reading of the peaks gives the main elements. The energy offset
   (within ±80 eV), then the gain (within ±0.4 %, when the lines span 3 keV or more), then the
   resolution (within ±50 eV) are each searched for the joint fit of those elements' lines with
   the least chi-square, and finished with a parabola. Spectra drifted by 20 to 45 eV come back
   within 1 to 2 eV, and the resolution within a few eV.
4. **Elements.** Peaks of the filtered spectrum at least five counting deviations high are read
   from the highest energy down, since high-energy K lines are seldom in doubt and their element's
   L lines then explain what lies under them. For a peak not yet explained, every element with an
   excited line within the tolerance is tried: its family's pattern is fitted around its lines,
   and it is refused when a family at higher energy that it should show strongly is missing (no
   Pb L at 10.55 keV, no Pb for a peak at 2.35 keV). Lower families are not asked for: absorption
   makes them weak. The element whose pattern leaves the least unexplained is taken if it leaves
   under 60 %, and its lines are taken out. Peaks at the escape position (a line less 1.740 keV,
   for lines above the Si K edge) or the sum position of a peak ten times taller are the
   detector's and are skipped.
5. **Hidden elements.** All elements found are fitted together. Where the fit leaves a hump eight
   counting deviations high and at least 10 % of the largest fitted signal within 1.5 FWHM (not
   an escape or sum position), the element whose lines take away the most of it is added, if at
   least half. This finds S under Pb M and Mo L under S K; smaller humps beside big peaks come
   from their shape and are left alone. Elements found but not three standard deviations above
   zero are dropped.
6. **Quantification.** All families of all elements are fitted together by non-negative least
   squares, which shares out overlapping lines; their standard deviations come from the fit's
   covariance. Each element is quantified on K when the overvoltage U = E0/Ec is at least 1.5,
   else L, else M. The photons a family gives per atom are the thick-target Bethe generation
   z (U ln U − U + 1), from integrating the Bethe cross section over the electron's path, times
   its photons per ionization, times Philibert's absorption factor
   f(χ) = 1 / ((1 + χ/σ)(1 + h/(1+h) χ/σ)), χ = (μ/ρ) / sin ψ, σ = 4.5×10⁵ / (E0^1.65 − Ec^1.65),
   h = 1.2 A/Z². The atom fractions and the absorption factors are worked out together until they
   settle, and normalised to 100 %.
7. **What it is not.** No standards, no atomic number correction beyond the Bethe term, no
   secondary fluorescence, no detector efficiency: semi-quantitative, as the page says. The
   sources warn that L and M cross sections are less well known than K
   ([ADR 0013](../docs/adr/0013-eds-top-hat-and-standardless-quantification.md)).

On the sample the analysis gives O 55.0, Cu 22.0, Al 12.0 and Zn 11.0 atomic percent (built with
55, 22, 12 and 11 by the same model). `tests/test_eds.py` checks overlaps (MoS2 at 15 kV, PbS),
O beside V and Ti, stainless steel, a drifted calibration, a wrong resolution, Pt on L or M by
beam energy, and a background alone.

### XAS settings

| Field | Default | Meaning |
| --- | --- | --- |
| `energy_unit` | `ev` | `ev` or `kev` |
| `e0` | empty | the edge energy in eV; empty finds it where μ rises fastest |
| `pre1`, `pre2` | `-150`, `-30` | the range of the pre-edge line, in eV from E0 |
| `norm1`, `norm2` | `100`, empty | the range of the post-edge polynomial, in eV from E0; empty `norm2` is the end of the data |
| `normalization_order` | empty | the order of the post-edge polynomial (0 to 3); empty is 2 over 300 eV or more, 1 over 50 eV or more, else 0 |
| `rbkg` | `1.0` | AUTOBK: the background holds no structure beyond this distance (Å, 0.5 to 3) |
| `kweight` | `2` | χ(k) is weighted by k to this power (0 to 3) before the transform |
| `kmin`, `kmax` | `2`, empty | the k range of the transform (Å⁻¹); empty `kmax` is the end of the data |
| `dk` | `1` | the width of the Hanning window's sills (Å⁻¹) |

A spectrum needs between 30 and 50 000 points with energies in eV (or keV) and no repeated energy,
in either order.

## How the XAS analysis works

1. **E0.** μ is smoothed lightly and differentiated on its own energies; E0 is the maximum of
   the derivative, between three points. A typed E0 is used as it is.
2. **Normalization.** A line is fitted to μ from E0 + `pre1` to E0 + `pre2`, and a polynomial from
   E0 + `norm1` to E0 + `norm2`. The edge step is their difference at E0; the normalized spectrum
   is (μ − pre-edge) / step, and the flattened one straightens the post-edge curve to 1 above E0,
   as Athena shows it. A XANES scan that ends soon after the edge is normalized on its second half,
   with a constant.
3. **The edge and the white line.** `data/xas_edges.json` has the K, L1, L2, L3, M4 and M5 edges
   of 89 elements from xraylib; those within 25 eV of E0 are offered, the closest first, with
   E0's shift from them. The white line is the highest point of the flattened spectrum within
   40 eV above E0.
4. **AUTOBK.** Above E0 the energies become wavenumbers, k = √(0.2625 (E − E0)) Å⁻¹, and μ is put
   on a k grid 0.05 Å⁻¹ apart. The background μ0(k) is a cubic B-spline with 2 Rbkg Δk / π + 2
   knots (5 to 64), started as a least-squares fit to μ and then fitted, as Larch does, so that
   the Fourier transform of μ − μ0 (k-weight 1, narrow window) is as small as possible below
   Rbkg, with the last points of χ clamped to zero (Newville et al., Phys. Rev. B 47 (1993)
   14126). χ(k) = (μ − μ0) / step.
5. **The transform.** χ(k) kʷ is multiplied by a Hanning window from `kmin` to `kmax` with sills
   `dk` wide, zero-padded to 2048 points and Fourier transformed:
   χ(R) = (Δk / √π) FFT, on an R grid π / (2048 Δk) ≈ 0.031 Å apart, up to 8 Å. Peaks of |χ(R)|
   beyond 0.8 Å and at least a tenth of the tallest are reported. They are not phase corrected:
   bonds are usually 0.3 to 0.5 Å longer, and distances and coordination numbers need a path fit
   (FEFF), which this service does not do
   ([ADR 0014](../docs/adr/0014-xas-normalization-and-autobk.md)).
6. **EXAFS or not.** EXAFS needs data up to k = 5 Å⁻¹ (about 95 eV above E0) and a transform
   range of at least 2 Å⁻¹; otherwise only the edge is reported.

On the sample the analysis gives E0 = 8978.86 eV (Cu K, 8978.9 eV), an edge step of 0.978 and
|χ(R)| peaks at 2.205, 3.274 and 4.022 Å (built as shells at 2.553, 3.61 and 4.42 Å with a
phase that moves the peaks 0.35 Å short). `tests/test_xas.py` also checks a model without phase
shift (peaks at the distances), a XANES scan, keV energies, a typed E0, the window and transform,
and what cannot be analysed.

### NMR settings

| Field | Default | Meaning |
| --- | --- | --- |
| `nucleus` | `1h` | `1h`, `13c`, `19f` or `31p` |
| `shift_unit` | `ppm` | `ppm` or `hz`; Hz are divided by the frequency |
| `frequency` | `400` | the frequency of the observed nucleus (MHz): 400 for ¹H on a 400 MHz magnet, 101 for ¹³C |
| `solvent` | `none` | `cdcl3`, `acetone-d6`, `dmso-d6`, `c6d6`, `cd3cn`, `cd3od`, `d2o`, `cd2cl2` or `none` |
| `reference` | `solvent` | move the solvent's residual signal (`solvent`) or the standard at 0 ppm (`standard`: TMS, CFCl3, H3PO4) to its place, or keep the axis (`none`) |
| `baseline` | `auto` | `auto` takes an arPLS baseline away; `none` keeps the spectrum |
| `max_coupling` | `20` | lines closer than this (Hz) are one signal |
| `min_integral` | `1` | signals of the sample below this share (%) of the largest are left out |
| `integral_reference`, `reference_count` | empty, `1` | the signal at this shift (ppm) holds this many nuclei; empty takes the smallest signal as 1, 2 or 3 |
| `standard_concentration` | empty | mM of the internal standard whose signal is the typed reference; each signal then gets the mM of its nuclei |

A spectrum needs between 100 and 131 072 points, in either order, with no repeated shift.

## How the NMR analysis works

1. **The spectrum.** It comes processed by the instrument's software: Fourier transformed and
   phased. Shifts in Hz are divided by the frequency. An arPLS baseline, stiff over about 0.5 ppm
   for ¹H (5 ppm for the others), is taken away.
2. **Lines.** Peaks stand at least five noise deviations above zero (the noise from the jumps
   between points) and are at least 0.2 Hz apart; their tops come from a parabola through three
   points. A line narrower than 40 % of the usual one is noise on the tail of a large line.
3. **Referencing.** The residual signals of the solvents and their water are those of
   Fulmer et al. (Organometallics 29 (2010) 2176). Within 0.25 ppm (¹H, 2.5 ppm otherwise) of where
   the reference belongs, the line nearest to it anchors it; the lines of its multiplet (couplings
   to deuterium: the quintet of DMSO-d5, the 1:1:1 triplet of CDCl3 in ¹³C) are gathered and its
   centre is the middle of the outermost. Every shift moves by the difference.
4. **Signals.** Lines chained by gaps of at most `max_coupling` are one signal, integrated from
   eight line widths below its lowest line to eight above its highest (about 96 % of a Lorentzian),
   never past the middle to the next signal.
5. **Multiplets.** Overlapping lines lift each other, so the heights are first unfolded into each
   line's own amplitude (non-negative least squares with Lorentzians of the usual width), and
   mirror lines are averaged to undo the roof effect. For m couplings the amplitudes, scaled to
   sum to 2^m, must be near whole numbers. The couplings are then peeled off one at a time
   (Hoye et al., J. Org. Chem. 59 (1994) 4096): the first two lines are one smallest coupling apart;
   each line pairs with one that coupling higher, which loses as much weight, and the pairs'
   middles carry the pattern on. The pattern of the couplings found must put lines where they are.
   Equal couplings are named together (d, t, q, quint, sext, sept, and dd, dt, td, ddd ...);
   anything else is m, reported with its range. A single line 2.5 times wider than usual is br s
   ([ADR 0015](../docs/adr/0015-nmr-multiplets-and-integrals.md)).
6. **What each signal is.** The solvent's signals, the water's (¹H, a single line within 0.08 ppm),
   a single line at 0 ppm (the standard), and pairs of small signals (under 1.5 %) standing 55 to
   130 Hz to either side of a large one (¹³C satellites) are marked and left out of the counts.
7. **Integrals.** Counted against the typed signal, or against the smallest signal of the sample
   taken as 1, 2 or 3 nuclei: the first that brings every signal near a whole number. With
   `standard_concentration`, each signal gets count × concentration: the mM of its nuclei.
8. **The data line.** The signals of the sample, highest shift first, as journals print them:
   "¹H NMR (400 MHz, CDCl3) δ 7.64 (d, J = 16.0 Hz, 1H), …". ¹³C and ³¹P lines give shifts only.

The spectrum comes back with shifts to 10⁻⁷ ppm and intensities to six figures, so a saved
64k-point analysis takes about 1.5 MB of the 5 MB a saved analysis may hold; one of more than about
150 000 points needs `CHART_STUDIO_MAX_ANALYSIS_BYTES` raised to be saved.

On the sample the analysis moves the axis by −0.025 ppm and gives 7.64 (d, J = 16.0 Hz, 1H),
7.47 (d, J = 8.7 Hz, 2H), 6.90 (d, J = 8.7 Hz, 2H), 6.31 (d, J = 16.0 Hz, 1H), 4.25 (q, J = 7.1 Hz,
2H), 3.83 (s, 3H) and 1.33 (t, J = 7.1 Hz, 3H), with CHCl3, water, TMS and both ¹³C satellites of
OCH3 marked. `tests/test_nmr.py` also checks dd, dt, td, ddd, quint and sept; overlapping signals
as m; the DMSO-d5 quintet and the ¹³C triplet of CDCl3 as references; concentrations against DMSO
in water; spectra in Hz; 128k points; and what cannot be analysed.

### MS settings

| Field | Default | Meaning |
| --- | --- | --- |
| `polarity` | `positive` | `positive` or `negative`: which adducts are looked for |
| `mode` | `auto` | `profile`, `centroid`, or `auto`: profile when the gaps between points change slowly |
| `tolerance`, `tolerance_unit` | `10`, `ppm` | how far an observed m/z may be from the expected one, in ppm or Da |
| `min_intensity` | `1` | peaks below this share (%) of the base peak are left out of the list |
| `max_charge` | `3` | the highest charge isotope clusters are tried for (1 to 10) |
| `formula` | empty | such as C8H10N4O2, Cu(NO3)2 or CuSO4.5H2O; D is deuterium |

A spectrum needs between 1 and 131 072 points with m/z above 0, in either order, without repeats.

## How the MS analysis works

1. **Profile or centroids.** Profile data is sampled so that the gap between points changes slowly
   along m/z (evenly, or as a TOF or Orbitrap samples); in `auto`, half the gaps must be within 25 %
   of the one before. Each point of centroided data is a peak.
2. **Peaks** of profile data stand five noise deviations above zero and above 0.05 % of the base
   peak; their tops come from a parabola, and their width gives the resolution m/z / FWHM.
3. **Isotope clusters.** For each peak, the most intense first, and each charge up to
   `max_charge`, peaks are gathered at 1.00335/z (13C − 12C) steps from it, within the tolerance
   and 0.006 Da per step more (37Cl, 81Br and 34S stand about 0.01 Da short of two steps); one may
   be missing in a row. One more 13C cannot make a peak much taller than the one before it (at most
   1.16 × 10⁻³ of it per Da of the ion, at least 15 %), which keeps unrelated ions 1 Da apart out.
   The charge that gathers the most peaks wins. When the M+2 peak is at least 25 % of M, the M+2,
   M+4 … heights are compared with those of up to four Cl and Br atoms. Data whose tolerance
   exceeds 0.05 Da at m/z 500 has unit resolution and is not grouped.
4. **Neutral masses.** Among the 40 most intense singly charged ions (the first peak of each
   cluster), any two that agree as different adducts of one molecule ([M+H]⁺, [M+Na]⁺, [M+K]⁺,
   [M+NH4]⁺ and the dimers [2M+H]⁺, [2M+Na]⁺; in negative mode [M−H]⁻, [M+Cl]⁻, [M+HCOO]⁻ and
   [2M−H]⁻) give a neutral mass; agreeing masses are joined. A dimer counts only beside an ion
   of the molecule itself, since any pair of monomers also fits two dimers of half the mass.
5. **A formula.** It is read with brackets, multipliers and hydrate dots. For each adduct of the
   polarity the ion's atoms give its monoisotopic m/z (the most abundant isotope of each element,
   less or plus the electrons for the charge) and its isotope pattern: each element's isotopes,
   convolved for its count by squaring, then together, grouped by extra neutrons with their mean
   mass ([ADR 0016](../docs/adr/0016-ms-isotope-patterns-and-adducts.md)). Peaks of the pattern
   above 1 % are matched to the nearest peak within the tolerance; the adduct is found when its
   largest peak is. The error is that of the monoisotopic peak; the pattern match is 1 − Σ|o − s t| /
   Σ(o + s t), with s the scale that fits the observed heights o to the expected t.

On the sample (built 1.5 ppm heavy) the analysis gives M = 194.0807 from [M+H]⁺, [M+Na]⁺, [M+K]⁺
and [2M+Na]⁺; for C8H10N4O2, [M+H]⁺ at 195.08765 found +1.5 ppm off with a pattern match of 100 %;
a Cl2 cluster at m/z 296.0244 and a 2+ cluster at 530.7887. `tests/test_ms.py` also checks exact
masses against published values (caffeine 194.080376, [M+H]⁺ 195.087652), the abundances of
chlorine, bromine and carbon patterns, Hill order, unit-mass EI centroids matched in Da, negative
ions, and what cannot be analysed.

### TGA/DSC settings

| Field | Default | Meaning |
| --- | --- | --- |
| `mode` | `tga` | `tga` for a mass, `dsc` for a heat flow |
| `temperature_unit` | `c` | `c` or `k`: the unit of the temperatures and of the Tg range |
| `mass_unit` | `percent` | TGA: `percent` of the start or `mg`; in mg the start is the median of the first points |
| `smoothing` | `5` | TGA: the Savitzky-Golay window of the DTG, in degrees (up to 100) |
| `min_step` | `0.5` | TGA: smaller mass changes (% of the start) are not steps |
| `molar_mass` | empty | TGA: of the starting compound (g/mol), for each loss in g/mol and the gases it fits |
| `heat_flow_unit` | `w_g` | DSC: `w_g`, `mw_mg` (the same number) or `mw`, which needs `sample_mass` |
| `sample_mass` | empty | DSC: the sample's mass in mg |
| `heating_rate` | `10` | DSC: K/min; enthalpies and ΔCp are divided by it |
| `endo` | `down` | DSC: which way the instrument draws endothermic peaks (`down` when exothermic is up) |
| `tg_start`, `tg_end` | empty | DSC: a range around a glass transition, both or neither |
| `reference_enthalpy` | empty | DSC: the melting enthalpy of the fully crystalline material (J/g), for the crystallinity |
| `min_enthalpy` | `0.5` | DSC: smaller peaks (J/g) are left out |

A curve needs between 20 and 131 072 points at 20 or more different temperatures between
−300 and 3000 °C.

## How the TGA/DSC analysis works

1. **The curve.** Temperatures become degrees Celsius, sorted, each once (the signal of repeated
   temperatures is averaged), and the curve is resampled on an even grid as derivatives need.
   Results come back at the measured temperatures, in °C.
2. **TGA steps.** The mass, as a percentage of the start, is smoothed with a Savitzky-Golay
   filter of order 2 over `smoothing` degrees, which also gives the DTG = −dm/dT. Its peaks (or
   dips, for a gain) higher than six noise deviations (1.4826 × the median absolute deviation of
   the DTG, mostly plateau) and 0.002 %/°C are steps; neighbouring steps are split where the DTG
   is lowest between them, and each runs out to where the DTG falls to 0.5 % of its top.
3. **Losses and temperatures.** Each loss is the smoothed mass at the lowest DTG before the step
   less the mass at the lowest DTG after it, so the losses and the residue add up to the start.
   The top of the DTG is the vertex of a parabola through the points above 80 % of it; the
   tangent to the mass there meets the plateaus before and after at the extrapolated onset and
   end (ISO 11358-1). T5, T10 and T50 are where the smoothed mass is 5, 10 and 50 points below the
   start.
4. **Gases.** With `molar_mass`, a loss of L % is L/100 × M g/mol of the compound, compared with
   n × the molar mass of 20 small volatile molecules (H2O, NH3, CO, CO2, N2, O2, H2, CH4, C2H4,
   HCl, HF, Cl2, SO2, SO3, NO2, HNO3, CH3OH, C2H5OH, CH3COOH, C6H6), n up to 6, within 0.8 g/mol
   or 3 % of the loss; the three closest are given.
5. **DSC peaks.** The heat flow becomes W/g, endothermic peaks pointing the way `endo` says. Its
   slope over 1.5 degrees shows each peak as two lobes of opposite sign side by side and a step as
   one alone ([ADR 0017](../docs/adr/0017-thermal-steps-and-dsc-peaks.md)). Lobes stand six noise
   deviations above the slope of the baseline; overlapping lobes of one sign are joined; two lobes
   pair when the gap between them is no wider than the wider lobe. A peak runs out to where its
   lobes fall to 2 % of their heights, and half as far again; peaks whose top lies in the Tg range
   are left out.
6. **Enthalpy.** The area between the curve and the straight line joining the peak's ends,
   divided by the heating rate in K/s, is ΔH in J/g, positive for endothermic. The onset and end
   are where the tangents at the steepest flanks meet that line; the top is refined with a
   parabola.
7. **Glass transition.** In the range given, straight lines are fitted to the first and last
   quarter; the tangent at the steepest point between them meets them at the onset and end, the
   midpoint is where the curve is halfway between them (ASTM E1356), and ΔCp is the step between
   them divided by the heating rate.
8. **Crystallinity.** The melting enthalpy is the sum of the endothermic peaks, the cold
   crystallization that of the exothermic peaks below the largest endothermic one, and the
   crystallinity (ΔHm + ΔHcc) / `reference_enthalpy` × 100.

On the TGA sample the analysis gives losses of 12.34, 19.17 and 30.12 % (built in: 12.33, 19.17
and 30.12) with onsets at 150.9, 459.9 and 683.8 °C, a residue of 38.38 %, and for M = 146.11 the
losses 18.04, 28.01 and 44.01 g/mol: H2O, CO and CO2. On the DSC sample it gives Tg 78.0 °C
(onset 75.0, end 80.9) with ΔCp 0.30 J/(g·K), cold crystallization −25.06 J/g at 132.0 °C,
melting 40.08 J/g at 250.0 °C and, with 140 J/g, a crystallinity of 10.7 %. `tests/test_thermal.py`
also checks kelvin and percent input, a mass gain, the smallest step, an indium-like melt (onset
156.6 °C, 28.6 J/g), endothermic peaks drawn up, mW with the sample's mass, the same curve at half
the heating rate giving twice the enthalpy, repeated temperatures, and what cannot be analysed.

### TPD/TPR settings

| Field | Default | Meaning |
| --- | --- | --- |
| `mode` | `tpr` | `tpr` (a gas taken up) or `tpd` (a gas given off), for the texts and Redhead's energy |
| `temperature_unit` | `c` | `c` or `k`: the unit of the temperatures, the range and the positions |
| `heating_rate` | `10` | K/min: areas over temperature × 60 / rate are areas over time; it enters Redhead's equation |
| `range_start`, `range_end` | empty | the range analysed; empty ends are those of the curve |
| `baseline` | `linear` | `linear` joins the mean signal over the first and last 5 % of the range; `none` |
| `invert` | `false` | true when the instrument draws the peaks downwards |
| `smoothing` | `5` | degrees: the Savitzky-Golay window that finds the peaks; the curvature uses three times it |
| `min_prominence` | `3` | peaks and shoulders lower than this share (%) of the tallest are left out |
| `shoulders` | `true` | look for components the peaks hide, in the curvature |
| `positions` | empty | up to 12 temperatures to start the components at, in place of those found |
| `shape` | `gaussian` | `gaussian` or `lorentzian` components |
| `calibration` | empty | µmol of gas per unit of signal × second, from a standard |
| `sample_mass` | empty | mg, for µmol/g |
| `prefactor` | `1e13` | TPD: ν of first-order desorption, 1/s |

A curve needs between 20 and 131 072 points at 20 or more different temperatures between −300
and 3000 °C, and the range at least 20 of them.

## How the TPD/TPR analysis works

1. **The curve.** Temperatures become degrees Celsius, sorted, each once (the signal of repeated
   temperatures is averaged), and the curve is resampled evenly. With `invert` the signal is
   turned over.
2. **Baseline.** The straight line through the mean temperature and signal of the first and of
   the last 5 % of the range (at least three points), drawn over the whole curve. The signal less
   it, within the range, is what the rest uses.
3. **Peaks.** The corrected signal is smoothed (Savitzky-Golay, order 2, over `smoothing`
   degrees) and its peaks found as for spectra: above five noise deviations and `min_prominence`
   % of the tallest, at least `smoothing` degrees apart.
4. **Shoulders.** The curvature −d²y/dT², smoothed over three times as many degrees, has a top
   at each component, hidden or not. A top that stands out by six times the noise the filter
   leaves in it (from its coefficients) and 5 % of the tallest top, lies a window from the next,
   is high enough on the signal, and lies more than half a width from every peak, is a shoulder.
   Its width is √(2 ln 2) times the distance between where the curvature stops falling on each
   side, which for a Gaussian is its full width at half height.
5. **Components.** All are fitted together by bounded least squares on the corrected signal:
   each top may move by its width or 5 % of the range, each width go from two steps to half the
   range, each height up to three times the tallest point. At most 12 components, the tallest.
   Typed positions replace the peaks and shoulders, each started as wide as the nearest peak
   found (or a tenth of the range).
6. **Areas and amounts.** A Gaussian's area is height × width × √(π / (4 ln 2)), a Lorentzian's
   π/2 × height × width; × 60 / `heating_rate` it is in signal × seconds; × `calibration` in µmol;
   ÷ `sample_mass` / 1000 in µmol/g. The total is the trapezoid area under the corrected signal,
   independent of the fit.
7. **Redhead** (TPD). For first-order desorption, E / (R Tm²) = (ν / β) exp(−E / (R Tm)), with
   Tm the component's top in kelvin and β in K/s, so E = R Tm W(ν Tm / β), W being the Lambert W
   function (`scipy.special.lambertw`). The usual approximation with 3.64 agrees within 0.5 % for
   ν / β from 10⁸ to 10¹³ per kelvin.

On the TPR sample the analysis gives components at 210.0, 255.0 and 519.8 °C with areas 15.0,
25.1 and 2.1 (built in: 15, 25 and 2) and, with 1 µmol per mV·s and 50 mg, 5.1 mmol H2 per gram;
40 % CuO takes up 5.03. On the TPD sample it gives 230.0 and 449.9 °C with areas 30.0 and 25.0
(built in: 30 and 25) and Redhead energies of 143.9 and 209.0 kJ/mol. `tests/test_tpdr.py` also
checks exact components on a clean curve, the heating rate and the calibration, a range in
kelvin, no baseline, peaks drawn down, a shoulder with noise, typed positions in °C and K,
Lorentzian components, small peaks and a flat curve, repeated temperatures, Redhead against its
own equation, the prefactor and the rate, and what cannot be analysed.

## The reference libraries

`src/chart_studio_api/data/xrd_references.json` holds the reflections of 49 common materials,
such as metals, oxides, sulfides, carbides and salts. It stores the spacing `d` of every
reflection, so it works with any wavelength.

The library is built from crystal structures (space group, lattice constants and atom positions)
with pymatgen. To add a material, add it to `scripts/build_references.py` and build again:

~~~bash
uv run --group reference python scripts/build_references.py
~~~

`src/chart_studio_api/data/raman_references.json` holds the bands of 30 common materials:
silicon, diamond, graphite, disordered carbon and h-BN, oxides such as anatase, rutile, ZnO, the
iron, nickel, cobalt, copper, manganese, tungsten, molybdenum and vanadium oxides, CeO2, SnO2,
ZrO2 and corundum, MoS2, sulfur, and minerals such as calcite, gypsum, barite and quartz. Each
band has its shift in cm⁻¹ and its relative intensity, with the strongest band of a material at
100. The values are typical ones from the literature, so the file is edited by hand.

`src/chart_studio_api/data/ftir_groups.json` holds 50 functional groups. Each has its bond and
vibration, its name in English and Persian, its band range in cm⁻¹, its usual strength and shape,
and its kind: organic groups (O–H, N–H, C–H, C≡N, C=O of each family, C=C, C–O ...), inorganic
ones (carbonate, nitrate, sulfate, phosphate, silica, metal oxides), species on catalyst surfaces
(surface O–H, adsorbed water, CO on top of a metal atom or bridging two, formate), and the CO₂ of
the air. The ranges are those of the standard group-frequency tables (Silverstein, Webster and
Kiemle, *Spectrometric Identification of Organic Compounds*), with typical values from in-situ
infrared studies for the surface species, and the file is edited by hand.

## The database

The tables, their rules and a diagram of them are in [docs/database.md](../docs/database.md).
In short:

- `CHART_STUDIO_DATABASE_URL` says which database to use. Without it the app uses the SQLite file
  `chart_studio.sqlite3` in this folder; Docker Compose points it at PostgreSQL.
- `uv run alembic upgrade head` brings the database up to date. The Docker image runs it each
  time the backend starts.
- A change to a model in `db/models/` needs a migration:
  `uv run alembic revision --autogenerate --rev-id 0006 -m "what changed"`. Read the file it
  writes before you commit it.
- Endpoints that need the database take a session with `Depends(get_session)` from
  `db/engine.py`, and commit what they change.

## Accounts

Why accounts work this way is in [ADR 0003](../docs/adr/0003-accounts-and-sessions.md).

- **Passwords** are hashed with Argon2id (`services/passwords.py`) and must be 8 to 128
  characters long.
- **Sessions:** signing in sets the cookie `chart_studio_session`, `HttpOnly` and `SameSite=Lax`,
  for 30 days. The `sessions` table keeps only the SHA-256 hash of its token, so signing out,
  a new password or a switched-off account ends a session at once.
- **Emailed links** to confirm the address (48 hours) or choose a new password (60 minutes) work
  once. Asking for a new one stops the old ones.
- **Requests from other sites** that change something are refused (`security.py`), on top of the
  `SameSite` cookie.
- **Limits:** 10 sign-in attempts per address and 50 per IP address in 15 minutes, 10 sign-ups
  per IP address an hour, 3 emails per address (20 per IP address) an hour
  (`services/rate_limit.py`).
- **Email** is printed in the log until `CHART_STUDIO_MAIL_BACKEND=smtp` and an SMTP server are set.

The logic is in `services/accounts.py`, without any HTTP; `api/auth.py` turns requests into calls
to it, and `api/deps.py` gives endpoints the signed-in user:

~~~python
from chart_studio_api.api.deps import CurrentUser


@router.get("/something")
def read_something(user: CurrentUser) -> ...:  # 401 for anyone not signed in
    ...
~~~

### Account settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHART_STUDIO_PUBLIC_URL` | `http://localhost:5173` | The address of the site. Links in emails start with it, and requests from it are accepted. |
| `CHART_STUDIO_COOKIE_SECURE` | `false` | Send the cookie over HTTPS only. Must be `true` on a server with HTTPS. |
| `CHART_STUDIO_SESSION_DAYS` | `30` | How long a sign-in lasts. |
| `CHART_STUDIO_VERIFY_EMAIL_HOURS` | `48` | How long a confirmation link works. |
| `CHART_STUDIO_RESET_PASSWORD_MINUTES` | `60` | How long a link to choose a new password works. |
| `CHART_STUDIO_MAIL_BACKEND` | `console` | `console` prints emails in the log; `smtp` sends them. |
| `CHART_STUDIO_MAIL_FROM` | `Animated Chart Studio <no-reply@localhost>` | The sender of the emails. |
| `CHART_STUDIO_SMTP_HOST`, `_PORT` | `localhost`, `587` | The SMTP server. |
| `CHART_STUDIO_SMTP_SECURITY` | `starttls` | `starttls` (usually port 587), `ssl` (usually 465) or `none`. |
| `CHART_STUDIO_SMTP_USERNAME`, `_PASSWORD` | empty | The SMTP account, if the server needs one. |

## Plans and access

What each plan includes is in the database (`plans`, `features`, `plan_features`); see
[ADR 0002](../docs/adr/0002-subscriptions-and-feature-access.md). `services/access.py` works it
out for a user: the free plan's features, plus those of every subscription running now. An admin
may use everything.

A paid tool protects its whole router:

~~~python
from fastapi import APIRouter, Depends

from chart_studio_api.api.deps import require_feature

router = APIRouter(
    prefix="/api/v1/ftir", tags=["ftir"], dependencies=[Depends(require_feature("ftir"))]
)
~~~

`tests/test_plans_api.py` calls every endpoint of every tool that is not free without an
account and fails if one answers anything but 401.

### The admin command

Accounts, plans, prices, payments and the file store from the terminal. Every change to
accounts, plans, prices and payments is written to `audit_events`. `show` also prints the
account's saved work against the limits of its plan.

~~~bash
uv run chart-studio-admin show hadi@example.com                 # plan, end of the paid time, features
uv run chart-studio-admin grant hadi@example.com pro --days 30  # add 30 days of the professional plan
uv run chart-studio-admin revoke hadi@example.com pro           # take back its periods
uv run chart-studio-admin role hadi@example.com admin           # an admin may use everything

uv run chart-studio-admin price list                            # every plan's prices
uv run chart-studio-admin price set pro 30 500000               # 30 days of pro for 500,000 toman
uv run chart-studio-admin price off pro 30                      # stop selling that price

uv run chart-studio-admin payments                              # the transfers waiting
uv run chart-studio-admin confirm 5,003,470 --reference 123456  # that amount, in rials, arrived

uv run chart-studio-admin storage                               # saved files, and any left over
uv run chart-studio-admin storage --clean                       # remove files no saved work uses

uv run chart-studio-admin remind --dry-run                      # who would be reminded today
uv run chart-studio-admin remind                                # email them (run once a day)
~~~

Before running a command, it checks that the database has every migration, and says
`uv run alembic upgrade head` if it does not.

In Docker, run it inside the backend container:
`docker compose exec backend chart-studio-admin show hadi@example.com`.

## Payments

Plans are bought by card-to-card transfer, confirmed by an admin; why, and the limits of the
method, are in [ADR 0004](../docs/adr/0004-card-transfer-payments.md).

1. `POST /api/v1/payments` opens a transfer for a price. Its amount is the price plus 1 to 999
   tomans, unique among the open transfers and those of the last 7 days, and is held for
   `CHART_STUDIO_PAYMENT_HOURS` hours. The buyer needs a confirmed email address and may have at
   most three transfers open; asking again for the same price gives back the open one.
2. The buyer transfers exactly that amount and says so (`.../claim`). The address in
   `CHART_STUDIO_ADMIN_EMAIL` gets a note.
3. An admin finds the payment by its amount (`/admin/payments` on the page, or
   `chart-studio-admin payments`) and confirms it. The plan's period is added after any paid time
   left, the buyer gets an email, and the audit log records who confirmed it.

The code is in `services/payments.py`. `confirm` is shared by every way of paying, so a gateway
added later only has to call it once the gateway has verified a payment.

### Payment settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHART_STUDIO_CARD_NUMBER` | empty | The card buyers transfer to. Buying is closed until it and the name are set. |
| `CHART_STUDIO_CARD_HOLDER` | empty | The name on the card, shown to buyers. |
| `CHART_STUDIO_CARD_BANK` | empty | The bank, shown to buyers. |
| `CHART_STUDIO_PAYMENT_HOURS` | `24` | How long the unique amount is held for a payment. |
| `CHART_STUDIO_ADMIN_EMAIL` | empty | Where to send a note when a buyer says the money is sent. |

## Saved work

People keep their files and analyses in projects; why it works this way is in
[ADR 0005](../docs/adr/0005-saved-work-and-file-store.md).

- **The file store** (`services/storage.py`) keeps the bytes of saved files in
  `CHART_STUDIO_STORAGE_DIR`, under keys the app makes (`datasets/ab/<uuid>`). Files are written
  to a temporary name and renamed, so a file is whole or absent. The `datasets` row keeps the
  name, size, SHA-256 checksum and columns; a download is checked against the checksum.
- **An analysis keeps its settings and its result** as JSON, up to
  `CHART_STUDIO_MAX_ANALYSIS_BYTES`, so it opens again without running and outlives its file.
- **The limits** of the plans running, the most generous of each (free: 3 projects and 50 MB;
  professional: no project limit and 2 GB; admins: none), count the saved files and analyses
  together. They are checked with the user's row locked, so two uploads at once cannot both pass.
  Work beyond the limits after a plan ends stays: it opens and can be deleted, but nothing new is
  saved until it fits.
- **The logic** is in `services/workspace.py`, without any HTTP; `api/workspace.py` turns
  requests into calls to it.

`chart-studio-admin storage` shows how much is stored, files that no saved work uses (left by a
crash between writing a file and committing its row) and saved files missing from the store;
`--clean` removes the unused files once they are an hour old.

### Saved work settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHART_STUDIO_STORAGE_DIR` | `./data/files` | The folder of the saved files. Docker Compose puts it on the volume `files` at `/data/files`. Back it up together with the database. |
| `CHART_STUDIO_MAX_ANALYSIS_BYTES` | `5242880` (5 MB) | The largest saved analysis: its settings and result together. |

## Running the site

Why it works this way is in [ADR 0006](../docs/adr/0006-admin-and-operations.md).

- **Admin work** (`services/admin.py`): accounts, plans and prices, used by the admin pages
  (`api/admin.py`) and `chart-studio-admin` alike. `services/audit.py` writes and lists the audit
  log. An admin cannot take away their own role or switch off their own account.
- **Refunds** (`payments.refund`, `access.take_back`): the payment becomes `refunded` and its
  period is taken back; periods of the same plan bought after it move earlier by the time removed.
- **Reminders** (`services/reminders.py`): the last period of a paid plan that ends within
  `CHART_STUDIO_REMIND_DAYS` days, of an account that is on, gets one email;
  `subscriptions.reminded_at` records it.
- **Request ids and logs** (`observability.py`): every answer has `X-Request-ID`; one log line per
  request, as text or as JSON (`CHART_STUDIO_LOG_FORMAT`), never with query strings, bodies or
  cookies.
- **Security headers** (`security.py`): `nosniff`, `X-Frame-Options: DENY`, a referrer and a
  permissions policy, `Content-Security-Policy: default-src 'none'` (not on `/docs`),
  `Cache-Control: no-store` on `/api/`, and HSTS when `CHART_STUDIO_COOKIE_SECURE=true`.
- **Behind nginx**, uvicorn runs with `--proxy-headers`, so `request.client` is the visitor and
  the limits per IP address count each one on their own. `FORWARDED_ALLOW_IPS` says whose
  `X-Forwarded-For` to believe.
- **`/health/ready`** answers 503 when the database is not at the newest migration
  (`db/schema.py`).
- **On the server** (`deploy/`, [docs/deployment.md](../docs/deployment.md)) the backend runs
  behind Caddy and nginx with its port closed; cron runs `chart-studio-admin remind` every
  morning, and the settings are in `/opt/chart-studio/.env`.

### Operation settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHART_STUDIO_LOG_FORMAT` | `text` | `text` for a terminal, `json` for one object per line. |
| `CHART_STUDIO_LOG_LEVEL` | `INFO` | `DEBUG` also logs the health checks. |
| `CHART_STUDIO_REMIND_DAYS` | `3` | Days before the end of a paid period that its owner is reminded. |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1` (uvicorn's) | Addresses whose `X-Forwarded-For` uvicorn believes; Docker Compose sets `*`, as only nginx reaches the backend on a server. |
| `CHART_STUDIO_SELLER_NAME`, `_EMAIL`, `_PHONE`, `_ADDRESS` | empty | The seller, for the terms, privacy, refund and contact pages (`GET /api/v1/site`). An empty value counts as not set. |
| `CHART_STUDIO_REFUND_DAYS` | `7` | For how many days after a purchase its whole price is refunded on request (0 to 365). |

## How files are read

`.xlsx` and plain `.csv` files are read as tables with pandas. EMSA spectra (`.msa`, `.emsa`),
JCAMP-DX files (`.jdx`, `.dx`, `.jcamp`) and TopSpin's text have readers of their own, described
below. Text files from instruments (`.xy`,
`.xye`, `.dat`, `.asc`, `.txt`, `.tsv`, and `.csv` files with notes at the top) go through
`services/numeric_block.py` first. It finds the longest run of lines made only of numbers and
takes that as the data. Lines above it are notes, and the line right above it gives the column
names if it fits. A file with words or empty cells among its numbers is an ordinary table and
goes to pandas, so no row is dropped.

`src/chart_studio_api/data/xps_lines.json` and `xps_states.json` are the XPS line and
chemical-state libraries described above. They are built, not edited:

~~~bash
uv run --with pyarrow --with xraylib python scripts/build_xps_library.py NIST_BE.parquet
~~~

`NIST_BE.parquet` is the NIST XPS Database as KherveDB ships it
(<https://github.com/gkerherve/KherveDB>). Only medians and percentiles of its entries are kept,
each file names its sources, and the carbon and oxygen groups are written in the script.

`src/chart_studio_api/data/eds_lines.json` is the EDS line library, built from xraylib:

~~~bash
uv run --with xraylib python scripts/build_eds_library.py
~~~

`src/chart_studio_api/data/xas_edges.json` is the XAS edge table, built from xraylib:

~~~bash
uv run --with xraylib python scripts/build_xas_edges.py
~~~

`src/chart_studio_api/data/ms_isotopes.json` holds the stable isotopes of 109 elements with their
masses and abundances, and the electron's mass, from NIST through molmass (BSD-3-Clause):

~~~bash
uv run --with molmass python scripts/build_ms_isotopes.py
~~~

EMSA/MAS spectra (`.msa`, `.emsa`) are read by `services/emsa.py`: the `#KEYWORD : value` lines,
then the channels between `#SPECTRUM` and `#ENDOFDATA`, as x, y pairs or as counts spaced by
`XPERCHAN` from `OFFSET`. The energy column is named with `XUNITS` ("Energy (keV)").

JCAMP-DX files are read by `services/jcamp.py`. The file is a list of `##LABEL=value` records,
and the first spectrum in it is read: `##XYDATA=(X++(Y..Y))` (ordinates spaced from `FIRSTX` to
`LASTX`, times `YFACTOR`), `##XYPOINTS` or `##PEAK TABLE` (pairs), or the first page of an
`##NTUPLES` block (`##DATA TABLE=(X++(R..R)), XYDATA`, with `SYMBOL`, `FIRST`, `LAST` and `FACTOR`
lists), as TopSpin writes NMR spectra. Compressed data (ASDF) is decoded: SQZ letters start a
value, DIF letters add a difference, DUP letters repeat, and a line ending in a difference repeats
its last ordinate on the next line as a check. The columns are named from `XUNITS` and `YUNITS`
("Wavenumber (cm-1)", "Absorbance"); NMR shifts in Hz become ppm, divided by `$SF` or
`.OBSERVE FREQUENCY`, which the column keeps: "Chemical shift (ppm, 400.13 MHz)".

TopSpin's `totxt` text (`services/topspin.py`) is a column of intensities under `#` notes; the
note `LEFT = … ppm. RIGHT = … ppm.` gives the ends of the axis, and the shifts are spaced evenly
between them.

mzML files are read by `services/mzml.py`. The arrays of each spectrum are base64 text, 32- or
64-bit, plain or zlib compressed, as its cvParams say (directly or through a referenceable param
group); MS-Numpress is refused with a hint to convert again. The MS1 spectrum with the largest total
ion current is read (summed when the file does not give it), and points of zero intensity that do
not border a peak are dropped. A file that declares a DTD or entities is refused, which rules out
entity-expansion attacks, and a compressed array may not inflate beyond its declared length.

## Layout

~~~text
src/chart_studio_api/
  main.py        builds the app
  config.py      settings, read from CHART_STUDIO_* environment variables
  schemas.py     the shapes of requests and responses
  api/           one module per group of endpoints
  security.py    refuses requests that other sites send in a signed-in user's name, and adds
                 the security headers
  observability.py  request ids and log lines
  cli.py         the chart-studio-admin command
  services/      the work itself: reading files, statistics, the steps every spectrum tool shares
                 (spectrum.py), XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR analysis
                 and identification, the JCAMP-DX, TopSpin and mzML readers,
                 accounts, passwords, emails, rate limits, payments, saved work, the file store,
                 admin work, the audit log and reminders
  data/          the XRD and Raman reference libraries, the FTIR group table, the XPS line and
                 state libraries, the EDS line library, the XAS edge table and the isotope table
  db/
    base.py      naming rules for constraints, UUID keys, UTC times and the JSON type
    engine.py    the connection, and one session per request for the endpoints
    models/      the tables: accounts, billing, workspace and audit
    migrations/  the Alembic environment and the numbered migrations
alembic.ini      tells Alembic where the migrations are
scripts/         the builders of the XRD reference library, the XPS and EDS libraries, the
                 XAS edge table and the isotope table
tests/           one test module per feature; test_db_* cover the database
~~~

## Checks

~~~bash
uv run ruff check .
uv run ruff format --check .
uv run mypy
uv run pytest
~~~

`pytest` also prints how much of the code the tests cover. The tests use a SQLite database file
of their own and roll back what each test writes; saved files go to a temporary folder. The tests marked `db` can also run against an
empty PostgreSQL database, as CI does:

~~~bash
CHART_STUDIO_TEST_DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/chart_studio_test \
  uv run pytest -m db
~~~
