# Changelog

The changes of each release are written down here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version numbers follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- The code is now open source under the MIT License.

### Fixed

- A line of digits in a JCAMP-DX file, a long line of quotes in a CSV file, or many notes in a TopSpin text could keep the server busy for minutes or for ever. They are now read in a moment or turned down.
- A small JCAMP-DX, mzML or Excel file could unpack to gigabytes and fill the memory. The points, values and cells of a file now have limits.
- A payment confirmed twice at the same moment added its period twice, and one cancelled while it was being confirmed could end up cancelled. Changes to a payment now wait for each other.

## [2.10.0] - 2026-12-14

Temperature-programmed reduction and desorption: TPR and TPD. Every analysis tool planned for
version 2 is now built.

### Added

- TPD and TPR on one tab, for the professional plan, with the measurement chosen from the file's name; temperatures in °C or K, peaks pointing up or down.
- A straight baseline between the ends of a range you choose, or none; the signal less it split into Gaussian or Lorentzian components, started at the peaks and at the shoulders the curvature shows, or at temperatures you type, and fitted together.
- Each component's top, width, area in signal·s and share; with a calibration and the sample's mass, the gas taken up or given off in µmol and µmol/g, per component and over the range.
- For TPD, Redhead's activation energy of first-order desorption, solved exactly with the Lambert W function for any prefactor.
- The components under their sum, or the signal with its baseline and the range; the view and the components as CSV, and the chart as a picture.
- `POST /api/v1/tpdr/analyze`.
- TPD and TPR work is saved and opened again like the other tools.
- A synthetic H2-TPR of a copper catalyst and NH3-TPD of a zeolite in `samples/`, and ADR 0018.

### Changed

- No tool is marked "coming soon" any more.

## [2.9.0] - 2026-12-14

Thermal analysis: TGA and DSC.

### Added

- TGA and DSC on one tab, for the professional plan, told apart by the name of the signal column; temperatures in °C or K, masses in mg or %, heat flow in W/g, mW/mg or mW, endothermic peaks drawn down or up.
- TGA: the DTG curve, and each mass-loss step with its extrapolated onset and end (ISO 11358-1), its fastest point and its loss from plateau to plateau, in %, mg and, with the compound's molar mass, g/mol with the small gases it fits; the residue, and where 5, 10 and 50 % of the mass is gone.
- DSC: endothermic and exothermic peaks found in the slope of the curve, with their onset, top, end and enthalpy in J/g over a straight baseline; the glass transition in a range you give, with its midpoint and ΔCp; the melting and cold crystallization enthalpies and the crystallinity.
- The steps shaded on the chart with the DTG on a second axis, or the peaks shaded with their ΔH and baselines and Tg marked; the curve and the steps or peaks as CSV, and the chart as a picture.
- `POST /api/v1/thermal/analyze`.
- TGA and DSC work is saved and opened again like the other tools.
- A synthetic TGA run of calcium oxalate and a synthetic DSC run of PET in `samples/`, and ADR 0017.

## [2.8.0] - 2026-12-14

Mass spectrometry, and mzML files.

### Added

- Mass spectrometry on its own tab, for the professional plan, for profile spectra or lists of centroids in positive or negative mode.
- Peaks with their resolution; isotope clusters with their charge from the 13C spacing, and chlorine and bromine named from their pattern.
- Neutral masses from pairs of peaks that agree as adducts of one molecule.
- A formula's adducts ([M+H]⁺, [M+Na]⁺, [M+K]⁺, [M+NH4]⁺, [M]⁺•, [M+2H]²⁺, dimers; [M−H]⁻, [M+Cl]⁻, [M+HCOO]⁻ …) with their exact m/z, ppm error and isotope pattern compared with the spectrum, the expected pattern drawn below it.
- An isotope table of 109 elements from NIST through molmass, with `scripts/build_ms_isotopes.py`.
- mzML files are read as uploads, for every tool: the MS1 scan with the largest ion current.
- `POST /api/v1/ms/analyze`.
- MS work is saved and opened again like the other tools.
- A synthetic ESI(+) mzML file in `samples/`, and ADR 0016.

### Fixed

- A test of renewal reminders failed from 14 December 2026: taking a plan back used the real clock, so the period it set up had ended. `admin.revoke` now takes the time like the other services.

## [2.7.0] - 2026-12-14

Nuclear magnetic resonance, and JCAMP-DX files.

### Added

- NMR analysis on its own tab, for the professional plan, for ¹H, ¹³C, ¹⁹F and ³¹P spectra as the instrument's software processed them, in ppm or Hz.
- Referencing to the residual signal of eight deuterated solvents (Fulmer 2010) or to the standard at 0 ppm, with the offset shown.
- Signals with their first-order multiplets (s, d, t, q, quint, sext, sept, dd, dt, td, ddd …) and couplings in Hz, read by peeling the couplings off; anything else is m with its range.
- Integrals as numbers of nuclei, counted against a typed signal or the smallest one; with an internal standard's concentration, the mM of each signal's nuclei.
- The solvent, water, the standard and ¹³C satellites marked and left out of the counts.
- The data line as journals print it, ready to copy; the signals and the spectrum as CSV, and the chart with its integral curves as a picture.
- JCAMP-DX files (`.jdx`, `.dx`, `.jcamp`), plain or compressed, and TopSpin's `totxt` text are read as uploads, for every tool; an NMR file gives its frequency.
- `POST /api/v1/nmr/analyze`.
- NMR work is saved and opened again like the other tools.
- A synthetic ¹H spectrum of ethyl (E)-4-methoxycinnamate as a JCAMP-DX file in `samples/`, and ADR 0015.

### Changed

- A table may have up to 131 072 rows (was 50 000), as NMR spectra are usually 64k points.

## [2.6.0] - 2026-12-14

X-ray absorption spectroscopy.

### Added

- XAS analysis on its own tab, for the professional plan, for μ(E) in transmission or fluorescence on an eV or keV axis.
- E0 where μ rises fastest or as typed; a pre-edge line and a post-edge polynomial with the ranges and order to choose; the edge step and the normalized and flattened spectra; the white line.
- The edge named from the edges of 89 elements (xraylib), with E0's shift from it, and `scripts/build_xas_edges.py` to build the table.
- EXAFS: the background by AUTOBK, χ(k) weighted by k, k² or k³ in a Hanning window, and the Fourier transform |χ(R)| with its peaks, not phase corrected.
- Four views (μ(E) with its lines and background, normalized, χ(k), |χ(R)|), each as CSV and as a picture.
- `POST /api/v1/xas/analyze`.
- XAS work is saved and opened again like the other tools.
- A synthetic Cu K-edge spectrum in `samples/`, and ADR 0014.

## [2.5.0] - 2026-12-14

Energy-dispersive X-ray spectroscopy, and EMSA files.

### Added

- EDS analysis on its own tab, for the professional plan: elements found from their K, L and M lines, and their semi-quantitative weight and atomic percent without standards, with counting uncertainties and a 3σ detection mark.
- Schamber's top-hat filter in place of a background model, so the shape of the bremsstrahlung does not matter.
- The energy calibration (offset and gain) and the detector resolution are corrected from the spectrum's own lines before the analysis, and the correction is shown; it can be switched off.
- Overlapping lines are shared out by fitting every element together; elements hidden under others (S under Mo L or Pb M) are found; Si escape peaks and sum peaks are named and kept out.
- Quantification on K, L or M lines as the beam energy allows, with the thick-target Bethe generation, fluorescence yields and Philibert's absorption correction.
- A line library of 88 elements built from xraylib, with `scripts/build_eds_library.py`.
- EMSA/MAS spectra (`.msa`, `.emsa`) are read as uploads, for every tool.
- `POST /api/v1/eds/analyze`.
- EDS work is saved and opened again like the other tools.
- A synthetic EMSA spectrum of a CuO-ZnO-Al2O3 catalyst in `samples/`, and ADR 0013.

### Changed

- The shared SNIP baseline can pad the ends with their own values instead of a straight line.

## [2.4.0] - 2026-12-13

X-ray photoelectron spectroscopy, and Docker images from a mirror.

### Added

- XPS analysis on its own tab, for the professional plan, for surveys and narrow regions, on the binding- or kinetic-energy axis, from Al Kα or Mg Kα.
- Charge correction: the C 1s peak of adventitious carbon is found and moved to 284.8 eV, or the measured C 1s is typed in.
- Survey: the elements are found from the lines each should show, and quantified into atomic percent from the area above a Shirley background, Scofield's cross sections and a kinetic-energy correction. Auger peaks of C, N, O, F and Na are named, overlapping windows are pointed out, and the elements to quantify can be typed.
- Region: a Shirley or linear background and Gaussian-Lorentzian product components found at the peaks and shoulders, or started where typed, each with the nearest chemical states.
- A line library of 82 elements (Scofield cross sections computed with xraylib, binding energies from the NIST XPS Database) and a library of 434 chemical states, with `scripts/build_xps_library.py` to build them.
- `POST /api/v1/xps/analyze`.
- XPS work is saved and opened again like the other tools.
- Synthetic samples of a TiO2 survey and a C 1s region in `samples/`, and ADR 0012.
- `docker compose` takes the registry from `DOCKER_REGISTRY` in `.env`, so the images can come from a mirror of Docker Hub (such as `docker.arvancloud.ir`) where Docker Hub is blocked; `.env.example` lists the mirrors.

### Changed

- The backend image installs uv from PyPI instead of copying it from its image on ghcr.io, so a build needs only one registry.

### Fixed

- A lint warning about optional chaining in a PL test.

## [2.3.0] - 2026-12-13

Photoluminescence.

### Added

- PL analysis on its own tab, for the professional plan: spike removal, the dark level or a background taken off, and Gaussian or Lorentzian bands fitted at the peaks.
- The bands are fitted on the photon-energy axis after the Jacobian conversion, I(E) = I(λ)·λ²/hc (Mooney and Kambhampati, 2013), or on the wavelength axis if chosen. Each band has its position and width in nm and eV, its height and its share of the emission.
- Given the excitation wavelength, the scattered excitation line and its second order at twice the wavelength are named, shaded on the chart and kept out of the fit.
- The main emission and the integrated emission; three views (as measured, the bands in nm, the bands in eV); the bands as CSV.
- `POST /api/v1/pl/analyze`.
- PL work is saved and opened again like the other tools.
- A synthetic ZnO-like sample in `samples/`, and ADR 0011.

### Changed

- The constant h·c moved into the shared spectrum engine, for UV-Vis and PL.
- The shared workspace no longer needs a list of peaks in every result; only tools that identify materials use one.
- Charts can shade a range of the x axis.


## [2.2.0] - 2026-12-13

UV-Vis: the band gap and the concentration.

### Added

- UV-Vis analysis on its own tab, for the professional plan. It reads absorbance, transmittance or diffuse reflectance (in percent or from 0 to 1), with the kind guessed from the file. Reflectance becomes the Kubelka–Munk function F(R).
- The band gap from the Tauc plot, for a direct or an indirect transition. The straight part of the absorption edge is found automatically, or fitted between the energies given. When the sample also absorbs below the edge, the band gap corrected for it is given too (Makuła et al., 2018). Noise, or a spectrum without an edge, gets no band gap.
- Peaks (λmax) with their photon energy, and the concentration from the Beer–Lambert law given ε and the path length.
- Three views (as measured, the spectrum, the Tauc plot with its line and band gap); the peaks and the Tauc plot as CSV.
- `POST /api/v1/uvvis/analyze`.
- UV-Vis work is saved and opened again like the other tools.
- Two synthetic samples in `samples/`: a TiO₂-like powder in diffuse reflectance (band gap 3.20 eV) and a dye in solution (10 µmol/L).
- ADR 0010 on how the band gap is found.

### Changed

- The conversion of transmittance to absorbance moved from the FTIR module into the shared spectrum engine, for FTIR and UV-Vis.


## [2.1.0] - 2026-12-12

FTIR, on an analysis engine the spectroscopy tools share.

### Added

- FTIR analysis on its own tab, for the professional plan: transmittance (in percent or as a fraction) or absorbance, with the unit guessed from the file; smoothing; a rubberband or arPLS baseline; the absorbance bands with their position, height, width and transmittance; and for each band the functional groups that could explain it, the likeliest first.
- A table of 50 functional groups with their band ranges, strength and width (`backend/src/chart_studio_api/data/ftir_groups.json`), in English and Persian. It covers organic groups, inorganic ones such as carbonate, nitrate and metal oxides, species on catalyst surfaces such as adsorbed CO, formate and water, and the CO₂ of the air.
- A warning when a spectrum holds the CO₂ of the air, and a count of points that let no light through.
- `POST /api/v1/ftir/analyze`, and the rubberband baseline in the shared engine.
- FTIR work is saved and opened again like XRD and Raman work, and a project's files can be opened in FTIR.
- A synthetic FTIR spectrum of an ester in `samples/`, with the CO₂ of the air in it.

### Changed

- The analysis steps XRD and Raman shared are in one module, `services/spectrum.py`: the checks, noise, smoothing, spike removal, the SNIP and arPLS baselines, the peak search, band fits and the matching against a reference library. The analyses give exactly the same results as before. Band fits can also be Gaussian, for the tools to come.
- The XRD and Raman workspaces are descriptions of their tool around one shared workspace, `components/spectrum/SpectrumWorkspace.tsx`.
- Saving a CSV of peaks frees the file only after the browser has taken it, as the chart export does.
- A tool on the shared workspace can name its findings in the analysis itself, without a second identification step, and can guess its own settings from a newly read file.
- Peak numbers that would fall on top of each other on a chart are hidden; the peaks stay marked and listed.

## [2.0.0] - 2026-12-12

The subscription site, ready for its server.

### Added

- Raman analysis on its own tab: import with checks, optional removal of cosmic-ray spikes, smoothing, baseline removal (arPLS or SNIP), peak detection and a Lorentzian fit of the bands with their position, height, width and area.
- For carbon materials, the D, G and 2D bands, the I(D)/I(G) and A(D)/A(G) ratios and the crystallite size La (Cançado et al., 2006).
- Raman material identification against a library of 30 common materials.
- Two synthetic Raman spectra in `samples/`: anatase and a carbon with a fluorescence background.
- A database for the subscription site: PostgreSQL in Docker (a SQLite file without Docker), the tables for accounts, plans, payments, saved work and the audit log, and Alembic migrations that bring it up to date. The database starts with every analysis tool as a feature, a free plan with charts and XRD, and a professional plan with everything.
- `GET /health/ready`, which says whether the API can reach its database. Docker now waits for it before it starts the page.
- Documentation in `docs/`: the architecture, the database with a diagram of every table, the roadmap of version 2 and the first decision records.
- Accounts: sign up, sign in and out, an account page for the name, the language of emails and the password, email confirmation and a link to choose a new password, all in English and Persian. Sessions are `HttpOnly` cookies kept on the server, passwords are hashed with Argon2id, requests from other sites are refused, and signing in, signing up and asking for emails are limited.
- Pages have their own addresses (`/signin`, `/signup`, `/account` ...), so links from emails open the right page.
- Emails are sent through an SMTP server set in the settings, or printed in the backend's log while developing.
- Plans and access: what each plan includes is kept in the database, `GET /api/v1/access` says what the caller may use, and paid endpoints answer 401 without an account and 403 without the plan. A paid tool's tab shows a lock and an offer to sign up or see the plans.
- A pricing page (`/pricing`) with each plan, what it includes, its limits and its prices in tomans once they are set; tools still to come are marked "coming soon". The account page shows the plan and until when it is paid.
- The `chart-studio-admin` command: show what an account may use, give or take back a plan, and make an account an admin. Every change goes to the audit log.
- Buying the professional plan by card-to-card transfer: each purchase asks for a unique amount (the price plus a few tomans) held for 24 hours, the buyer transfers it and presses "I have paid", and an admin confirms it on `/admin/payments` or with `chart-studio-admin confirm`. The plan starts at once, the buyer and the owner get emails, and the account page lists the payments.
- Prices are set with `chart-studio-admin price set PLAN DAYS TOMAN`; the card buyers transfer to is set in the server's settings.
- Saved work: a **Save** button in the chart, XRD and Raman tools keeps the file with the settings and results in a project; saving again writes over the same analysis, and "Save as new" makes a copy. An identical file is kept once per project.
- **My projects** (`/projects`): the projects, the recent work, and a meter of how much of the plan's room is used. A project page lists its files (open in any tool, download, delete) and its analyses (open, rename, delete).
- Saved analyses open again exactly as they were saved, without running again, and still open after their file is deleted.
- The limits of each plan on saved work: the free plan keeps 3 projects and 50 MB, the professional plan any number of projects and 2 GB. Nothing is deleted when a plan ends. The account page shows the room used.
- A file store for saved files, in a folder on the server (the Docker volume `files`), and `chart-studio-admin storage` to see what is stored and remove files left behind; `chart-studio-admin show` now prints an account's saved work too.
- The saved-work endpoints say what kind of refusal it was (`{"detail": {"code": ..., "message": ...}}`), so the page explains it in its own language.
- An admin area at `/admin` with tabs for payments, accounts, plans and prices, and the audit log. Admins find accounts, give or take back a plan, make another admin, switch an account off and on, set and stop prices, and read who changed what, when and from where.
- Refunds: an admin marks a paid payment refunded with a reason; the rest of its period is taken back, later periods move earlier, and the buyer is emailed.
- Email reminders a few days before the last paid period of a plan ends, sent by `chart-studio-admin remind` (run once a day).
- Limits on reading files, running analyses, saving work and opening payments, with 429 and `Retry-After` over a limit.
- Security headers on every answer of the API, and a Content-Security-Policy and other security headers on the page.
- A request id on every answer (`X-Request-ID`) and one log line per request; JSON logs in Docker.
- `/health/ready` and `chart-studio-admin` say when the database needs `alembic upgrade head`.
- Everything the site needs on its server, in `deploy/`: a production stack where only Caddy is reachable from outside, with HTTPS and a certificate from Let's Encrypt once there is a domain; a script that prepares a new Ubuntu server; and scripts to deploy a version (going back to the one before if it does not start), to back up and restore the database and the saved files, and to move the site to its domain. Nothing on the server comes from Docker Hub, so it works on a server in Iran ([docs/deployment.md](docs/deployment.md)).
- Automatic deployment: every change merged into `main` is built by GitHub Actions and sent to the server over SSH, with only the images the server does not have.
- A backup every night and before every update, kept for two weeks; the email reminders run every morning.
- A release is published by itself when `main` gets a new version number: the tag, the images and the GitHub release.
- Terms of use, privacy policy and refund policy pages (`/terms`, `/privacy`, `/refunds`) and a contact page, in English and Persian, with the seller's details set on the server (`CHART_STUDIO_SELLER_*`) and the refund period (`CHART_STUDIO_REFUND_DAYS`, 7 days). A footer links to them on every page; signing up, the pricing page and the payment page point to them.
- `GET /api/v1/site`: the seller's details and the refund period. `GET /api/v1/plans` also gives the refund period.

### Fixed

- nginx looks the backend's address up again every 10 seconds, so recreating the backend alone (a change to its settings, `set-address.sh`) no longer leaves the page calling its old address and answering 502.
- A test of the week an amount stays taken depended on the day it ran; a card transfer now records its creation on the same clock as the rest of the payment.
- The list of other candidate materials in the XRD results used the Persian comma in English too.

### Changed

- A CI job runs the production stack as on the server: a first deploy, a backup and its restore, an update, and HTTPS.
- The `subscriptions` table records when its owner was reminded (migration `0005`).
- Behind nginx, the backend sees each visitor's own address (`--proxy-headers`), so limits per address count visitors one by one.
- The admin command's account and price commands use the same code as the admin pages.
- The `analyses` table keeps the size of each saved analysis (migration `0004`).
- The backend container brings the database up to date before it starts the API. Docker Compose starts a PostgreSQL service, and keeps its data in the volume `db-data`.
- CI runs the database tests a second time against PostgreSQL.
- Raman analysis needs the professional plan. Charts and XRD stay free, with or without an account.
- The development server keeps the page's address in requests it passes to the backend.
- SQLite connections follow the database API standard for transactions, so savepoints behave as on PostgreSQL.
- The work goes on in a private repository and its code is proprietary. Version 1.0.0 stays public under the MIT License at https://github.com/h-shayeg/animated-chart-studio.
- The backend runs on Python 3.14 (it was 3.12) and the frontend is built with Node 26 (it was 22). The frontend is served by nginx 1.31.
- Updated libraries: i18next 27, react-i18next 18, zustand 5.1, react-dropzone 20.2, Vite 8.3, Tailwind CSS 4.3.5, jsdom 31, oxlint 1.93 and ruff 0.17.5.
- The GitHub Actions used for releases and pull requests are on their newest major versions.

## [1.0.0] - 2026-11-11

The first release: animated charts, statistics and XRD analysis.

### Data

- CSV and Excel files are read, and so are the text files instruments write (`.xy`, `.xye`, `.dat`, `.asc`, `.txt`, `.tsv`). Notes above the numbers are skipped; tabs, spaces, semicolons and decimal commas are understood.
- The data is shown as a table, with the type of each column and its missing values.
- A statistical summary of every file: mean, standard deviation, quartiles and the most frequent values of each column, and a correlation table of the number columns.
- Limits: 10 MB per file, 50 000 rows, and 2 000 columns in a text or CSV file.

### Charts

- Line, area, bar, scatter and pie charts with colour palettes and an animation that can be replayed.
- Colour ranges on the X or the Y axis, cropping, a zoom slider and an adjustable chart height.
- A magnifier: a frame on the chart with that part enlarged beside it.
- Export as PNG, JPEG, SVG, or as a WebM video of the animation.

### XRD analysis

- Import with checks that say what is wrong with a file that is not an XRD pattern.
- Smoothing, baseline removal, peak detection, d-spacing (Bragg's law) and crystallite size (Scherrer equation).
- Material identification against a library of 49 common materials, with the Miller indices of every peak.
- The peak table downloads as CSV and the chart saves as a PNG, JPEG or SVG picture.

### Interface

- English and Persian (right to left), light and dark themes.
- A ribbon with a tab for each spectrum type. XRD is built; Raman, FTIR, UV-Vis, photoluminescence, XPS, EDS, XAS, NMR, mass spectra, TGA and DSC, and TPD and TPR are planned.

### Running it

- `docker compose up --build` starts the whole app on http://localhost:8080.
- Each release publishes two Docker images, `ghcr.io/h-shayeg/animated-chart-studio-backend` and `ghcr.io/h-shayeg/animated-chart-studio-frontend`.

[2.10.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.10.0
[2.9.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.9.0
[2.8.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.8.0
[2.7.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.7.0
[2.6.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.6.0
[2.5.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.5.0
[2.4.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.4.0
[2.3.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.3.0
[2.2.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.2.0
[2.1.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.1.0
[2.0.0]: https://github.com/h-shayeg/animated-chart-studio-pro/releases/tag/v2.0.0
[1.0.0]: https://github.com/h-shayeg/animated-chart-studio/releases/tag/v1.0.0
