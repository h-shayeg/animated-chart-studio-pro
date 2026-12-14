# Animated Chart Studio

[![CI](https://github.com/h-shayeg/animated-chart-studio-pro/actions/workflows/ci.yml/badge.svg)](https://github.com/h-shayeg/animated-chart-studio-pro/actions/workflows/ci.yml)

> **Private repository.** This is where the work on version 2 goes on. Its code is proprietary,
> see [LICENSE](LICENSE). Version 1.0.0 is public under the MIT License at
> [h-shayeg/animated-chart-studio](https://github.com/h-shayeg/animated-chart-studio).

A studio for animated, interactive charts, with analysis tools for materials-characterization
data. Load a table or the file an instrument wrote, turn it into an animated chart, read its
statistics, and analyse X-ray diffraction (XRD) patterns and Raman spectra down to the name of
the material, infrared (FTIR) spectra down to their functional groups, UV-Vis spectra down to
their band gap and concentration, photoluminescence (PL) spectra down to their emission
bands, X-ray photoelectron spectra (XPS) down to the elements, their atomic percent and the
chemical states of each component, EDS spectra down to their elements and semi-quantitative
composition, XAS spectra down to their edge, white line and EXAFS, NMR spectra down to their
multiplets, couplings, proton ratios and the line a journal prints, and mass spectra down to the
adducts and isotope pattern of a formula.
The interface is in English and Persian (right to left), with a light and a dark theme.

Version 2 is becoming a subscription site: the animated charts and the XRD analysis stay free,
the other analyses need a paid plan, and work can be saved in projects. How far that work has got is in the
[roadmap](docs/roadmap.md).

![A line chart, a bar chart and an area chart drawing themselves](docs/images/demo.gif)

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Using the app](#using-the-app)
- [Saving work](#saving-work)
- [Selling](#selling)
- [Running the site](#running-the-site)
- [Files it reads](#files-it-reads)
- [API](#api)
- [Settings](#settings)
- [Project structure](#project-structure)
- [Development](#development)
- [Documentation](#documentation)
- [Roadmap](#roadmap)
- [License](#license)

## Features

**Data**

- Reads CSV and Excel files, the text files instruments write (`.xy`, `.xye`, `.dat`, `.asc`,
  `.txt`, `.tsv`), EMSA spectra (`.msa`, `.emsa`) as EDS software exports them, JCAMP-DX files
  (`.jdx`, `.dx`, `.jcamp`), plain or compressed, as NMR and IR software exchanges them, and the
  text TopSpin's `totxt` writes, and mass spectra as mzML. Notes above the numbers are skipped;
  tabs, spaces, semicolons and decimal commas are understood.
- Shows the data as a table, with the type of each column and its missing values.
- A statistical summary of every file: mean, standard deviation, quartiles and the most frequent
  values of each column, and a correlation table of the number columns.

**Charts**

- Line, area, bar, scatter and pie charts, with colour palettes and an animation you can replay.
- Colour ranges on the X or the Y axis, cropping, a zoom slider and an adjustable chart height.
- A magnifier: a frame on the chart with that part enlarged beside it, with its own animation.
- Export as PNG, JPEG, SVG, or as a WebM video of the animation.

**XRD analysis**

- Import with checks that tell you what is wrong with a file that is not an XRD pattern.
- Smoothing, baseline removal, peak detection, d-spacing (Bragg's law) and crystallite size
  (Scherrer equation).
- Material identification: the peaks are matched against a library of 49 common materials, the
  best match is named and every peak gets its Miller indices (hkl).
- The peak table downloads as CSV, and the chart saves as a PNG, JPEG or SVG picture of the part
  that is on screen.

**Raman analysis**

- Import with checks that tell you what is wrong with a file that is not a Raman spectrum. The
  shift column may run from low to high or from high to low.
- Optional removal of cosmic-ray spikes, smoothing, and baseline removal with arPLS (good for the
  broad fluorescence background) or SNIP.
- Peak detection, and a Lorentzian fit of the bands that gives the position, height, width
  (FWHM) and area of each band.
- Carbon materials: the D, G and 2D bands, the I(D)/I(G) and A(D)/A(G) ratios, and the
  crystallite size La from the laser wavelength.
- Material identification against a library of 30 common materials (oxides, carbons,
  sulfides, minerals and silicon).
- The peak table downloads as CSV and the chart saves as a PNG, JPEG or SVG picture.

**FTIR analysis**

- Import with checks that tell you what is wrong with a file that is not an infrared spectrum.
  Whether the intensity is transmittance in percent, transmittance from 0 to 1, or absorbance is
  guessed from the column's name and values, and can be changed.
- Transmittance is turned into absorbance, then smoothing and baseline removal with the
  rubberband (good for the sloping background of KBr pellets and ATR) or arPLS.
- Peak detection, with the position, absorbance, width and transmittance of each band.
- Functional groups: each band is offered the groups that could explain it, the likeliest
  first, from a table of 50 groups in English and Persian: organic groups, inorganic ions and
  oxides, species on catalyst surfaces such as adsorbed CO and formate, and the CO₂ of the air.
  A card sums up the groups found, and a warning says when the CO₂ of the air is in the spectrum.
- The chart reads from high to low wavenumbers, as measured or as absorbance without the
  baseline. The peak table downloads as CSV and the chart saves as a PNG, JPEG or SVG picture.

**UV-Vis analysis**

- Import with checks, and the kind of intensity (absorbance, transmittance or diffuse
  reflectance, in percent or from 0 to 1) guessed from the column. Reflectance becomes the
  Kubelka–Munk function F(R).
- Peaks (λmax) with their wavelength, photon energy, height and width.
- The band gap from the Tauc plot, for a direct or an indirect transition. The straight part of
  the absorption edge is found automatically, or between the energies you give. When the sample
  also absorbs below the edge, the band gap corrected for it is given too (Makuła et al., 2018).
- The concentration from the Beer–Lambert law, given ε and the path length.
- Three views (as measured, the spectrum, the Tauc plot with its line and band gap), the peaks
  and the Tauc plot as CSV, and the chart as a PNG, JPEG or SVG picture.

**Photoluminescence (PL) analysis**

- Import with checks; cosmic-ray spikes removed; the dark level or a background taken off.
- Gaussian or Lorentzian bands fitted at the peaks, on the photon-energy axis after the Jacobian
  conversion (as emission bands should be), or on the wavelength axis; or the bands measured
  without a fit.
- Each band with its position and width in nm and in eV (meV), its height and its share of the
  emission; the main emission and the integrated emission.
- Given the excitation wavelength, the scattered excitation line and its second order at twice
  the wavelength are named, shaded and kept out of the fit.
- Three views (as measured, the bands in nm, the bands in eV), the bands as CSV, and the chart
  as a picture.

**X-ray photoelectron spectroscopy (XPS) analysis**

- Surveys and narrow regions, on the binding- or kinetic-energy axis, from Al Kα or Mg Kα.
- Charge correction: the C 1s peak of adventitious carbon is found and moved to 284.8 eV, or the
  measured C 1s is typed in.
- Survey: the peaks are matched to the core levels of 82 elements; an element is taken when the
  lines it should show are found. Each is quantified on its usual line, its area above a Shirley
  background divided by Scofield's cross section and a kinetic-energy correction, into atomic
  percent. Auger peaks of C, N, O, F and Na are named; overlapping windows are pointed out.
- Region: a Shirley (or linear) background, Gaussian–Lorentzian product components (GL(30) by
  default) found at the peaks and the shoulders, or started where typed; each component with its
  position, width, area share and the nearest chemical states of a library built from the NIST
  XPS Database, with the carbon and oxygen groups.
- Sensitivity factors and binding energies cite their sources ([ADR 0012](docs/adr/0012-xps-library-and-quantification.md)).
- The elements or the components as CSV, and the chart as a picture.

**Energy-dispersive X-ray spectroscopy (EDS) analysis**

- EMSA files as they come from EDS software, or any table of energy (keV or eV) and counts.
- The background goes through Schamber's top-hat filter, so its shape does not matter; every
  line of 88 elements (Be to U, from xraylib) is a Gaussian as wide as the detector makes it.
- The energy calibration and the detector resolution are corrected from the spectrum's own lines
  before the analysis, so a drift of tens of eV does no harm.
- Elements are read from the highest energy down, each taken when the pattern of its lines fits;
  elements hidden under others (S under Mo L or Pb M) are found where the joint fit leaves a
  hump. Si escape peaks and sum peaks are named and kept out.
- All elements are fitted together, so overlapping lines are shared out, and each is quantified
  on its K, L or M lines as the beam energy allows: weight and atomic percent without standards
  (Bethe ionization, fluorescence yields, Philibert's absorption correction), with the counting
  uncertainty and a 3σ detection mark ([ADR 0013](docs/adr/0013-eds-top-hat-and-standardless-quantification.md)).
- The composition as CSV, and the chart with each element's lines as a picture.

**X-ray absorption spectroscopy (XAS) analysis**

- μ(E) in transmission or fluorescence, on an eV or keV axis.
- E0 where μ rises fastest (or typed), a pre-edge line and a post-edge polynomial, the edge step,
  the normalized and flattened spectrum, and the white line.
- The edge named from the edges of 89 elements (xraylib), with E0's shift from it.
- EXAFS: the background by AUTOBK (Newville 1993), χ(k) weighted by k, k² or k³, a Hanning window,
  and the Fourier transform |χ(R)| with its peaks, not phase corrected
  ([ADR 0014](docs/adr/0014-xas-normalization-and-autobk.md)).
- Four views (μ(E) with its lines and background, normalized, χ(k), |χ(R)|), each as CSV and as a
  picture.

**Nuclear magnetic resonance (NMR) analysis**

- ¹H, ¹³C, ¹⁹F and ³¹P spectra as the instrument's software processed them, in ppm or Hz; a
  JCAMP-DX file gives its spectrometer frequency itself.
- The baseline is taken away, and the axis is referenced to the residual signal of the solvent
  (eight deuterated solvents, Fulmer 2010) or to the standard at 0 ppm.
- Lines become signals, and each multiplet is read by peeling its couplings off (Hoye 1994): s, d,
  t, q, quint, sext, sept and combinations such as dd, dt, td and ddd, with J in Hz; what is not
  first order is m.
- Integrals as proton ratios, counted against a typed signal or the smallest one; with an internal
  standard's concentration, the concentration of each signal's nuclei, as liquid products are
  measured. The solvent, water, the standard and ¹³C satellites are marked and left out
  ([ADR 0015](docs/adr/0015-nmr-multiplets-and-integrals.md)).
- The data line as journals print it, ready to copy; the signals and the spectrum as CSV, and the
  chart with its integral curves as a picture.

**Mass spectrometry (MS) analysis**

- Profile spectra or lists of centroids, told apart by the spacing of the points; mzML files,
  from which the MS1 scan with the largest ion current is read.
- Peaks with their resolution (m/z / FWHM); isotope clusters whose spacing, 1.00335/z, gives the
  charge, with chlorine and bromine named from the M+2, M+4 … peaks.
- Without a formula, pairs of peaks that agree as adducts of one molecule ([M+H]⁺ and [M+Na]⁺,
  [M−H]⁻ and [M+Cl]⁻, dimers beside their monomer) give its neutral mass.
- With a formula, every common adduct of the chosen polarity, with its exact m/z, its isotope
  pattern from NIST abundances, the error in ppm and how well the pattern matches; the expected
  pattern hangs below the spectrum ([ADR 0016](docs/adr/0016-ms-isotope-patterns-and-adducts.md)).
- The peaks and the pattern as CSV, and the chart as a picture.

**Thermal analysis (TGA and DSC)**

- One tab for both, told apart by the name of the signal column; temperatures in °C or K, masses
  in mg or %, heat flow in W/g, mW/mg or mW, with endothermic peaks drawn down or up.
- TGA: the DTG curve, and each mass-loss step with its extrapolated onset and end (ISO 11358-1),
  its fastest point and its loss measured from plateau to plateau; the residue, and where 5 %,
  10 % and 50 % of the mass is gone. With the compound's molar mass, each loss in g/mol and the
  small gases it fits (H2O, CO, CO2 …).
- DSC: endothermic and exothermic peaks with their onset, top, end and enthalpy in J/g over a
  straight baseline; in a range you give, the glass transition with its midpoint and ΔCp; with the
  enthalpy of the fully crystalline material, the crystallinity
  ([ADR 0017](docs/adr/0017-thermal-steps-and-dsc-peaks.md)).
- The curve and the steps or peaks as CSV, and the chart as a picture.

**TPD and TPR**

- A TCD or mass spectrometer signal against temperature, in °C or K, with peaks pointing up or
  down; a file whose name says TPD or TPR chooses the measurement.
- A straight baseline between the ends of a range you choose, and the signal less it split into
  Gaussian or Lorentzian components, started at the peaks and the shoulders the curvature shows,
  or at temperatures you type.
- Each component's top, width, area in signal·s and share; with a calibration (µmol per signal·s)
  and the sample's mass, the gas taken up or given off in µmol and µmol/g, for each component
  and for the whole range.
- For TPD, Redhead's activation energy of each component, solved exactly for any prefactor
  ([ADR 0018](docs/adr/0018-tpdr-components-and-redhead.md)).
- The components or the signal with its baseline as CSV, the components' table, and the chart as
  a picture.

**Accounts**

- Sign up and sign in with an email address and a password, sign out, and an account page for
  the name, the language of emails and the password.
- Email confirmation and a forgotten-password link, in English or Persian.
- Charts and XRD need no account.

**Plans**

- Charts and XRD are free for everyone. Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC, TPD/TPR and every analysis tool to come need the
  professional plan; its tab shows a lock and an offer to sign up or see the plans.
- A pricing page (`/pricing`) lists the plans, what each includes and their prices.
- Buying by card-to-card transfer: each purchase gets a unique amount (the price plus a few
  tomans), the buyer transfers it and presses "I have paid", and an admin confirms it on
  `/admin/payments`. The plan starts at once and the buyer gets an email. See
  [Selling](#selling).

**Saved work**

- Projects for files and analyses: **Save** in any tool keeps the file with its settings and
  results, and **Save** again writes over the same analysis.
- **My projects** (`/projects`) lists the projects, the recent work and how much of the plan's
  room is used; each project page has its files (open in any tool, download, delete) and its
  analyses (open, rename, delete).
- An analysis opens exactly as it was saved, without running again, even after its file is
  deleted.
- The free plan keeps 3 projects and 50 MB, the professional plan any number of projects and
  2 GB. Nothing is deleted when a plan ends. See [Saving work](#saving-work).

**Running the site**

- An admin area (`/admin`): payments (confirm, turn down, refund), accounts (find, give or take
  back a plan, make admin, switch off), plans and prices, and the audit log of every change.
- Email reminders a few days before a paid plan ends (`chart-studio-admin remind`, run daily).
- Limits on heavy requests, security headers on the page and the API, and one log line per
  request with a request id (JSON in Docker). See [Running the site](#running-the-site).
- Ready for a server in Iran: HTTPS with Caddy, deployment from GitHub Actions on every merge
  with a way back, nightly backups and a restore ([docs/deployment.md](docs/deployment.md)).
- Terms of use, privacy and refund pages and a contact page, in English and Persian, with the
  seller's details set on the server.

**Interface**

- English and Persian, light and dark.
- An Excel-style ribbon with a tab for each technique: XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS,
  XAS, NMR, MS, TGA/DSC and TPD/TPR. What may come next is on the [roadmap](#roadmap).

## Screenshots

| Charts | XRD analysis |
| --- | --- |
| ![The chart studio with a line chart of three columns](docs/images/charts.png) | ![The XRD tab: silicon identified, five peaks with their Miller indices](docs/images/xrd.png) |

| Statistical summary | Magnifier and colour range, in Persian with the dark theme |
| --- | --- |
| ![Statistics of each column and a correlation table](docs/images/summary.png) | ![An XRD pattern with its tallest peak enlarged beside it](docs/images/magnifier.png) |

| Raman analysis | FTIR analysis |
| --- | --- |
| ![The Raman tab: anatase identified, five bands fitted](docs/images/raman.png) | ![The FTIR tab: an ester spectrum with its functional groups and the CO₂ of the air](docs/images/ftir.png) |

| UV-Vis analysis | PL analysis |
| --- | --- |
| ![The UV-Vis tab: the band gap of a powder from its Tauc plot](docs/images/uvvis.png) | ![The PL tab: two emission bands fitted on the energy axis, and the second order of the excitation named](docs/images/pl.png) |

| XPS analysis | EDS analysis |
| --- | --- |
| ![The XPS tab: a C 1s region fitted with four components and their possible chemical states](docs/images/xps.png) | ![The EDS tab: a CuO-ZnO-Al2O3 catalyst with its composition and each element's lines](docs/images/eds.png) |

| XAS analysis | NMR analysis |
| --- | --- |
| ![The XAS tab: a Cu K edge with its E0, white line and the Fourier transform of its EXAFS](docs/images/xas.png) | ![The NMR tab: a cinnamate in CDCl3 with its multiplets, integrals and data line](docs/images/nmr.png) |

| MS analysis | TGA analysis | TPR analysis |
| --- | --- | --- |
| ![The MS tab: caffeine's adducts with their errors and isotope pattern, and a Cl2 cluster](docs/images/ms.png) | ![The TGA / DSC tab: the three steps of calcium oxalate with their DTG peaks, losses and the gases they fit](docs/images/thermal.png) | ![The TPD / TPR tab: the H2-TPR of a copper catalyst split into three components with the H2 taken up](docs/images/tpdr.png) |

## Quick start

### With Docker

One command builds and starts the whole app, with its PostgreSQL database:

~~~bash
docker compose up --build
~~~

**Where Docker Hub is blocked (as in Iran)**, take the images from a mirror of it. Copy
`.env.example` to `.env` and set the mirror there, then run the same command:

~~~bash
cp .env.example .env
sed -i 's/^DOCKER_REGISTRY=.*/DOCKER_REGISTRY=docker.arvancloud.ir/' .env
docker compose up --build
~~~

Every image (PostgreSQL, Python, Node and nginx) then comes from the mirror. If that one fails,
try `mirror-docker.runflare.com`; `docker pull docker.arvancloud.ir/postgres:18-alpine` tells you
whether a mirror answers. The other way is to name the mirror in Docker itself: in Docker Desktop,
**Settings → Docker Engine**, add `"registry-mirrors": ["https://docker.arvancloud.ir"]` and
press **Apply & restart**; on Linux the same line goes in `/etc/docker/daemon.json`. The server
in production needs neither: its images are built and pulled outside Iran by GitHub Actions and
sent to it.

Then open http://localhost:8080. The backend brings the database up to date each time it
starts, and the data is kept in the Docker volume `db-data` between runs. The API is also on http://localhost:8000, with interactive docs
at http://localhost:8000/docs. Set `FRONTEND_PORT` or `BACKEND_PORT` to use other ports.

### Without Docker

You need [uv](https://docs.astral.sh/uv/) (it installs Python 3.14 by itself) and Node 26. Start
the two parts in two terminals.

Backend, on http://localhost:8000:

~~~bash
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn chart_studio_api.main:app --reload
~~~

Without Docker the database is the SQLite file `backend/chart_studio.sqlite3`, so nothing else
has to be installed. To use PostgreSQL instead, set `CHART_STUDIO_DATABASE_URL`.

Frontend, on http://localhost:5173 (it passes `/api` on to the backend):

~~~bash
cd frontend
npm ci
npm run dev
~~~

## Using the app

### Charts

1. On the **Charts** tab, drop a file on the upload box, or press **Try sample data**.
   `samples/synthesis-runs.csv` is a small made-up table with dates, text and numbers to try.
2. Pick the chart type, the X column and one or more Y columns. The chart draws itself; **Replay
   animation** plays it again.
3. Colour ranges, cropping, the zoom slider and the magnifier are in the panel beside the chart.
4. Under the chart are the statistical summary and the data itself.
5. Choose a format and press **Export** to save the chart.

### XRD analysis

1. Open the **XRD** tab and press **Import data**. Pick `samples/xrd-silicon-synthetic.xy`, a
   synthetic silicon pattern as an instrument would write it (the same pattern is there as
   `.csv`).
2. The angle and intensity columns are found automatically and the data is checked. If it looks
   like an XRD pattern, the analysis runs at once.
3. The chart shows the raw, smoothed and baseline curves with the peaks marked. The table lists
   each peak with its position, Miller indices, d-spacing, height, width and crystallite size, and
   the material card names the best match from the library.
4. Change a setting in the ribbon (wavelength, smoothing, baseline, peak height, tolerance) and
   press **Analyze** to run it again.

The match is a suggestion based on peak positions, so check it against what you know about the
sample.

### Raman analysis

Raman needs the professional plan. To try it on your own computer, sign up, then give your
account the plan: `uv run chart-studio-admin grant you@example.com pro --days 30` in `backend/`
(in Docker: `docker compose exec backend chart-studio-admin grant you@example.com pro --days 30`).

1. Open the **Raman** tab and press **Import data**. Two synthetic spectra are in `samples/`:
   `raman-anatase-synthetic.csv` (anatase, TiO2) and `raman-carbon-synthetic.txt` (a carbon
   with D, G and 2D bands on a fluorescence background, as an instrument would write it).
2. The shift and intensity columns are found automatically and the data is checked. If it looks
   like a Raman spectrum, the analysis runs at once.
3. The chart shows the raw, smoothed and baseline curves with the peaks marked; **Baseline
   removed** shows the corrected spectrum with the fitted bands. The table lists each band with
   its position, material, height, width and area, and the material card names the best match.
   For a carbon, a second card shows the D, G and 2D bands and the size La.
4. Change a setting in the ribbon and press **Analyze** to run it again. Turn on **Remove
   cosmic-ray spikes** for spectra with sharp one-point spikes, use **Smooth (arPLS)** for a
   broad fluorescence background, and set the laser wavelength for La.

Band positions move a few cm⁻¹ with particle size, strain and the laser, so the match is a
suggestion too. La holds for nanocrystalline graphite, not for amorphous carbon.

### FTIR analysis

FTIR needs the professional plan too; give your account the plan as for Raman.

1. Open the **FTIR** tab and press **Import data**. `samples/ftir-ester-synthetic.csv` is a
   synthetic spectrum of an ester in percent transmittance, with the CO₂ of the air left in it.
2. The wavenumber and intensity columns are found automatically, and so is the kind of
   intensity (**Transmittance (%)**, **Transmittance (0–1)** or **Absorbance**). If the data
   looks like an infrared spectrum, the analysis runs at once.
3. The **Functional groups** card lists the likeliest group of each band with its range and
   peaks. The chart shows the spectrum as measured with its baseline, or the absorbance with the
   baseline removed, from high to low wavenumbers. The table lists each band with its likeliest
   group and the other candidates under it.
4. Change a setting in the ribbon and press **Analyze** to run it again. **Group margin** says
   how far outside a group's range a band may lie and still be offered that group.

The group ranges overlap and move with the surroundings of a bond, so the groups are candidates:
confirm a group with its other bands (an ester has its C=O near 1740 cm⁻¹ and two C–O bands
between 1000 and 1300 cm⁻¹) and with other data.

### UV-Vis analysis

UV-Vis needs the professional plan too; give your account the plan as for Raman.

1. Open the **UV-Vis** tab and press **Import data**. Two samples are in `samples/`:
   `uvvis-tio2-reflectance-synthetic.csv`, a TiO₂-like powder in diffuse reflectance with a
   direct band gap of 3.20 eV, and `uvvis-dye-absorbance-synthetic.csv`, a dye in solution at
   10 µmol/L whose ε at 664 nm is 74 000 L mol⁻¹ cm⁻¹.
2. The kind of intensity is guessed from the column (**R (%)** for the powder, **Absorbance**
   for the dye), and the analysis runs at once. A reflectance opens on the **Tauc plot**.
3. The **Band gap** card gives Eg, the edge wavelength, and the line it came from. Choose
   **Direct** or **Indirect** in the ribbon from what you know about the material, and press
   **Analyze**. To fit a range of your own, fill in **Fit from** and **Fit to** in eV.
4. For a solution, type **ε** (and the path length if it is not 1 cm) and press **Analyze**: the
   **Concentration** card gives c = A / (ε·l) at the tallest peak, or at the wavelength you give.

The powder gives 3.19 eV for a direct transition; the dye 10.0 µmol/L. A Tauc band gap is usually
trusted to about 0.05 eV, and depends on choosing the right kind of transition.

### PL analysis

PL needs the professional plan too; give your account the plan as for Raman.

1. Open the **PL** tab and press **Import data**. `samples/pl-zno-synthetic.csv` is a ZnO-like
   powder excited at 325 nm, with a band-edge emission at 3.26 eV, a broad visible band at
   2.35 eV, the second order of the excitation at 650 nm and two cosmic-ray spikes.
2. The analysis runs at once. Tick **Remove cosmic-ray spikes**, type **325** as the
   **Excitation wavelength** and press **Analyze**.
3. The **Main emission** card gives the strongest band in nm and eV with its width in nm and
   meV, the fit, and the integrated emission. The 650 nm line is named as excitation light and
   shaded on the chart. The table lists every band.
4. **Fit on** chooses the axis: keep **Energy (eV)** for emission bands. **Band shape**
   chooses Gaussian or Lorentzian bands, or **Measure only**.

The sample gives 380.3 nm (3.260 eV, 120 meV wide) and 527.7 nm (2.349 eV, 508 meV wide).

### XPS analysis

XPS needs the professional plan too; give your account the plan as for Raman.

1. Open the **XPS** tab and press **Import data**. `samples/xps-tio2-survey-synthetic.csv` is a
   survey of TiO₂ with adventitious carbon and a little nitrogen (Ti 22, O 52, C 24, N 2 atomic
   percent), charged by +2.3 eV.
2. The analysis runs at once: a wide scan is read as a **Survey**, a narrow one as a **Region**.
   The **Composition** card gives each element with its line, position and atomic percent, and
   says how far the energies were moved to put C 1s at 284.8 eV.
3. To quantify chosen elements only, type them in **Elements** (`Ti, O, C`). **Kinetic energy
   power** sets the escape-depth correction (0 uses Scofield's factors as they are).
4. Import `samples/xps-c1s-region-synthetic.csv`, a C 1s region with C–C, C–O, C=O and O–C=O.
   The **Components** card lists each component with its width, area share and possible states.
   Type **Component positions** (`284.8, 286.3, 287.8, 288.9`) to start the fit where you want.
5. When a region has no C 1s, choose **Type C 1s** and enter the C 1s position measured in the
   same session.

The survey gives O 51.8, Ti 22.4, C 23.9 and N 2.0 atomic percent; the region gives components at
284.77, 286.27, 287.85 and 288.89 eV with 63, 21, 9 and 7% of the area.

### EDS analysis

EDS needs the professional plan too; give your account the plan as for Raman.

1. Open the **EDS** tab and set the **Beam energy** you measured with. Press **Import data** and
   choose `samples/eds-cuznal-catalyst-synthetic.msa`, an EMSA spectrum of a CuO–ZnO–Al2O3
   catalyst at 20 kV (Cu 22, Zn 11, Al 12, O 55 atomic percent).
2. The analysis runs at once. The **Composition** card gives each element with its line, weight
   and atomic percent and their uncertainty, and says how the calibration and resolution were
   corrected. The chart shows each element's lines; the Cu Kα escape peak is named.
3. To quantify chosen elements only, type them in **Elements** (`Cu, Zn, O, Al`). An element
   typed but not there is marked as not found and below 3σ.
4. Set the **Take-off angle** of your detector; choose **Keep as given** to analyse with the
   calibration and resolution as they are.

The sample gives O 55.0, Cu 22.0, Al 12.0 and Zn 11.0 atomic percent, all on K lines.

### XAS analysis

XAS needs the professional plan too; give your account the plan as for Raman.

1. Open the **XAS** tab and press **Import data**. `samples/xas-cu-foil-synthetic.csv` is a Cu
   K-edge spectrum like a copper foil, with EXAFS from shells at 2.553, 3.61 and 4.42 Å.
2. The analysis runs at once. The **Edge** card gives E0, the edge step, the white line and the
   element whose edge it is; the **EXAFS** card the k range and the peaks of |χ(R)|.
3. **Show** switches between μ(E) with its pre-edge line, post-edge curve and background, the
   normalized spectrum, χ(k) with its window, and |χ(R)|. Each view downloads as CSV.
4. Type **E0** to fix it, change the pre-edge and post-edge ranges, the k range, the window sill,
   Rbkg and the k-weight, and press **Analyze**.

The sample gives E0 = 8978.9 eV (Cu K, 8978.9 eV), an edge step of 0.98 and |χ(R)| peaks at 2.21,
3.27 and 4.02 Å: the three shells less the phase shift built in (2.20, 3.26 and 4.07 Å).

### NMR analysis

NMR needs the professional plan too; give your account the plan as for Raman.

1. Open the **NMR** tab and press **Import data**. `samples/nmr-methoxycinnamate-synthetic.jdx`
   is a ¹H spectrum of ethyl (E)-4-methoxycinnamate in CDCl3 at 400.13 MHz, as a compressed
   JCAMP-DX file whose axis is 0.025 ppm off.
2. The analysis runs at once, with the frequency from the file. Choose the **Solvent** (CDCl₃)
   and press **Analyze**: the axis is referenced to CHCl3 at 7.26 ppm.
3. The **Spectrum** card says how the axis was referenced and what the integrals are counted
   against; the **Data line** card gives the signals as a journal prints them, with **Copy**. The
   table lists every signal with its multiplicity, J, integral and number of nuclei; the solvent,
   water, TMS and ¹³C satellites are marked and left out.
4. Type a **Reference signal** and its nuclei to count against it. For liquid products measured
   against an internal standard (DMSO, phenol), type the standard's signal, its nuclei and its
   concentration: each signal gets the mM of its nuclei, to divide by their number.

The sample gives 7.64 (d, J = 16.0 Hz, 1H), 7.47 (d, J = 8.7 Hz, 2H), 6.90 (d, J = 8.7 Hz, 2H),
6.31 (d, J = 16.0 Hz, 1H), 4.25 (q, J = 7.1 Hz, 2H), 3.83 (s, 3H) and 1.33 (t, J = 7.1 Hz, 3H).

### MS analysis

MS needs the professional plan too; give your account the plan as for Raman.

1. Open the **Mass spec** tab and press **Import data**.
   `samples/ms-caffeine-esi-synthetic.mzML` is a synthetic ESI(+) spectrum at a resolution of
   30 000 in three scans: caffeine as [M+H]⁺, [M+Na]⁺, [M+K]⁺ and [2M+Na]⁺, diclofenac with its
   two chlorines, and bradykinin as [M+2H]²⁺, all 1.5 ppm heavy.
2. The analysis runs at once on the most intense scan. The **Spectrum** card gives the base peak
   and its resolution; **Neutral masses** finds caffeine's mass from its adducts; **Isotope
   clusters** gives each ion's charge and names the Cl2 pattern.
3. Type the **Formula** C8H10N4O2 and press **Analyze**: the table lists every adduct of the
   polarity with its m/z, error and pattern match, and the best one's expected pattern hangs below
   the spectrum. **Show** draws another.
4. For unit-mass data (GC-MS), set the tolerance in Da (0.3 to 0.5) and the data to
   **Centroids**.

The sample gives M = 194.0807 from four adducts, [M+H]⁺ at 195.0877 (+1.5 ppm, pattern 100 %),
a Cl2 cluster at m/z 296.0244 and a 2+ cluster at 530.7887.

### TGA and DSC analysis

TGA and DSC need the professional plan too; give your account the plan as for Raman.

1. Open the **TGA / DSC** tab and press **Import data**.
   `samples/tga-calcium-oxalate-synthetic.csv` is a synthetic TGA run of calcium oxalate
   monohydrate in mg from 30 to 1000 °C; `samples/dsc-pet-synthetic.txt` a synthetic DSC run of
   amorphous PET in W/g, exothermic up, as a TA instrument writes it.
2. The analysis runs at once. A **Weight** column chooses TGA in mg, a **Heat Flow** column DSC.
   For TGA the **Mass** card gives the residue and where 5, 10 and 50 % is gone, and **Steps**
   each loss with its onset, end and fastest point; the steps are shaded on the chart with the
   DTG beside them.
3. Type the **Molar mass** 146.11 (CaC2O4·H2O) and press **Analyze**: each step gets its loss in
   g/mol and the gases it fits, here H2O, CO and CO2.
4. For DSC, check which way the instrument draws endothermic peaks. Type a **Tg range** around
   the glass transition (60 to 95 °C for the sample) and **ΔH of 100 % crystal** (140 J/g for
   PET), and press **Analyze**.

The TGA sample gives losses of 12.3, 19.2 and 30.1 % with onsets at 151, 460 and 684 °C and a
residue of 38.38 %; the DSC sample Tg 78.0 °C (ΔCp 0.30 J/(g·K)), cold crystallization −25.1 J/g
at 132 °C, melting 40.1 J/g at 250 °C and a crystallinity of 10.7 %.

### TPD and TPR analysis

TPD and TPR need the professional plan too; give your account the plan as for Raman.

1. Open the **TPD / TPR** tab and press **Import data**.
   - `samples/h2-tpr-cuo-zno-synthetic.csv` is a synthetic H2-TPR of a CuO/ZnO/Al2O3 catalyst
     with 40 % CuO, 50 to 800 °C at 10 K/min, its TCD signal in mV on a drifting baseline.
   - `samples/nh3-tpd-zsm5-synthetic.csv` is a synthetic NH3-TPD of an H-ZSM-5 zeolite, 100 to
     700 °C.
2. The analysis runs at once. The **Components** table gives each component's top, width, area
   and share, and the chart shows the components under their sum. **Signal and baseline** shows
   the curve as read, with the baseline and the range analysed.
3. For amounts, type the **Calibration**, in µmol per signal·s from a standard, and the **Sample
   mass**, then press **Analyze**. The sample was built with 1 µmol per mV·s; use 1 and 50 mg.
4. Overlapping peaks can be started by hand: type their temperatures, such as `210, 255`, in
   **Start components at**.
5. Open the TPD file: its name chooses **TPD**, and the table gains Redhead's activation energy.
   The **Prefactor** ν is 10¹³ 1/s unless you change it.

The TPR sample gives components at 210, 255 and 520 °C and, with the calibration and 50 mg,
5.1 mmol H2 per gram. 40 % CuO takes up 5.03 mmol/g. The TPD sample gives the weak and strong
acid sites at 230 and 450 °C, with 143.9 and 209.0 kJ/mol.

## Saving work

Saving needs an account.

1. In a tool, press **Save** (in the **Saving** group of the ribbon, or under the chart
   settings). The first time, choose a project or make a new one, and name the analysis. The file
   is saved with it once, even when two tools use it.
2. Press **Save** again after a change to write over the same analysis, or **Save as new** for a
   copy.
3. **My projects** in the header lists everything. From a project, **Open** brings an analysis
   back with its settings and results, and **Open in ...** reads a saved file in a tool as if it
   had just been uploaded.

The saved files are kept in a folder on the server (`CHART_STUDIO_STORAGE_DIR`, the Docker volume
`files`), apart from the database; back up both together. `chart-studio-admin storage` reports
what is stored. Why it works this way is in
[ADR 0005](docs/adr/0005-saved-work-and-file-store.md).

## Selling

How buying works, and why it uses card-to-card transfers, is in
[ADR 0004](docs/adr/0004-card-transfer-payments.md). To start selling:

1. **Set the prices**, in tomans, with the admin command (in Docker, prefix the commands with
   `docker compose exec backend`):

   ~~~bash
   chart-studio-admin price set pro 30 500000     # 30 days for 500,000 toman
   chart-studio-admin price set pro 365 4500000   # a year for 4,500,000 toman
   ~~~

2. **Set the card** buyers transfer to, in a file named `.env` next to `docker-compose.yml` (on
   the server, in `/opt/chart-studio/.env`). It is not committed (`.gitignore` leaves it out).
   Restart with `docker compose up -d` after.

   ~~~bash
   CHART_STUDIO_CARD_NUMBER=6037-0000-0000-0000
   CHART_STUDIO_CARD_HOLDER=Your name as on the card
   CHART_STUDIO_CARD_BANK=Your bank
   CHART_STUDIO_ADMIN_EMAIL=you@example.com
   ~~~

3. **Make your account an admin**: `chart-studio-admin role you@example.com admin`. An "Admin"
   button then appears in the header. From then on, prices can also be changed on
   **Admin → Plans and prices**.
4. **Every day**: when a bank message says money arrived, open **Admin**, type the amount as the
   message shows it (in rials; Persian digits and commas are fine), check the buyer, and press
   **Confirm**. `chart-studio-admin confirm 5,003,470` does the same from the terminal.
5. **A refund**: give the money back through the bank, then on **Admin → Payments**, show the
   paid ones, write why, and press **Refund**. The rest of that period is taken back and the
   buyer is emailed.

Buyers need a confirmed email address, and the emails (confirmation links, receipts) need an SMTP
server; without one they are printed in the backend's log (see
[backend/README.md](backend/README.md#account-settings)). Payments into a personal account are
income for tax purposes: keep a separate account for the site and ask an accountant.

## Running the site

How it works, and why, is in [ADR 0006](docs/adr/0006-admin-and-operations.md). Putting the site
on a server, its domain, updates and backups are in [docs/deployment.md](docs/deployment.md).

- **The admin area** is at `/admin` for accounts with the admin role. Every change made there or
  with `chart-studio-admin` is in **Admin → Audit log**, with who made it, when and from where.
- **Reminders**: `chart-studio-admin remind` emails everyone whose last paid period ends within
  three days (`CHART_STUDIO_REMIND_DAYS`), once per period. On the server, cron runs it every
  morning ([docs/deployment.md](docs/deployment.md)); `--dry-run` only says who would be emailed.
- **Logs**: `docker compose logs backend` shows one JSON object per request: request id, method,
  path, status, time, user and address. Every answer carries its id in `X-Request-ID`, so a
  problem a user reports can be found. Passwords, tokens and query strings are never logged.
- **Limits**: reading files, analyses, saving work and opening payments are limited per visitor
  or per user, on top of the limits on signing in; over a limit the answer is 429.
- **Security headers**: the page allows only its own scripts and server
  (`frontend/security-headers.conf`); the API sends its own headers, and HSTS once
  `CHART_STUDIO_COOKIE_SECURE=true`.
- **After pulling new code** onto a computer without Docker, run `uv run alembic upgrade head`
  in `backend/`; until then the readiness check and `chart-studio-admin` say so.

## Files it reads

| File | What is expected |
| --- | --- |
| `.csv` | A table with a header row. The separator (comma, semicolon, tab) is worked out. A file with two or more lines of notes above its numbers is read as an instrument file. |
| `.xlsx` | The first sheet, with a header row. |
| `.xy`, `.xye`, `.dat`, `.asc`, `.txt`, `.tsv` | Columns of numbers, with or without notes above them and with or without a row of column names. A text table with words in it is read as a table. |
| `.msa`, `.emsa` | An EMSA/MAS spectrum (ISO 22029), as EDS software exports it: the energy (with its unit) and the counts, from x, y pairs or from counts spaced by `XPERCHAN` from `OFFSET`. |
| `.jdx`, `.dx`, `.jcamp` | A JCAMP-DX spectrum (IUPAC), plain or compressed (SQZ, DIF, DUP): `##XYDATA`, `##XYPOINTS`, `##PEAK TABLE`, or the first page of an NMR `##NTUPLES` block as TopSpin writes it. NMR shifts in Hz become ppm with the file's frequency, which the column name keeps: `Chemical shift (ppm, 400.13 MHz)`. |
| `.txt` from TopSpin | The text `totxt` writes: intensities under notes that give the ends of the ppm axis (`# LEFT = 12.48 ppm. RIGHT = -3.52 ppm.`). |
| `.mzML` | A mass spectrum in mzML (HUPO-PSI), as msconvert and instrument software write it: arrays of 32- or 64-bit numbers, plain or zlib compressed. The MS1 scan with the largest total ion current is read, named in the intensity column (`Intensity (scan 2 of 3)`). |

Limits: 10 MB per file and 131 072 rows (NMR spectra are often 64k points); a text or CSV file
can have up to 2 000 columns. The
header row can be switched off after loading. Vendor formats that are not plain columns of
numbers (`.xrdml`, `.raw`, `.brml`) are not read yet.

## API

The backend is a small REST API. Its interactive documentation is at `/docs`.

| Method and path | What it does |
| --- | --- |
| `GET /health` | Says that the service is up, and its version. |
| `GET /health/ready` | Says that the service can reach its database; 503 when it cannot. |
| `POST /api/v1/auth/register`, `/login`, `/logout` | Sign up, sign in and sign out. The session is an `HttpOnly` cookie. |
| `GET` and `PATCH /api/v1/auth/me` | The signed-in user, and changes to the name and the language of emails. |
| `POST /api/v1/auth/password`, `/password/forgot`, `/password/reset` | Change the password, or choose a new one from an emailed link. |
| `POST /api/v1/auth/verify-email`, `/verify-email/resend` | Confirm the email address from its link, or send the link again. |
| `GET /api/v1/plans` | The plans on offer, with their features and prices, and the refund period. |
| `GET /api/v1/site` | The seller's details and the refund period, for the terms, privacy, refund and contact pages. |
| `GET /api/v1/access` | What the caller may use: plan, end of the paid time and features. |
| `POST /api/v1/payments`, `GET /api/v1/payments` | Buy a plan by card transfer, and see one's payments; `.../claim` and `.../cancel` act on one. |
| `GET /api/v1/admin/payments`, `POST .../confirm`, `.../reject`, `.../refund` | For admins: the transfers waiting or payments of a status, confirming, turning down and refunding them. |
| `GET /api/v1/admin/users`, `GET`, `PATCH .../users/{id}`, `POST .../grant`, `.../revoke` | For admins: accounts, their details, role and on/off, and giving or taking back a plan. |
| `GET /api/v1/admin/plans`, `PUT`, `DELETE .../plans/{code}/prices/{days}` | For admins: every plan and its prices, setting a price and taking it off sale. |
| `GET /api/v1/admin/audit` | For admins: the audit log, filtered by kind or target. |
| `GET /api/v1/usage` | The user's saved work against the limits of the plan. |
| `GET`, `POST /api/v1/projects`; `GET`, `PATCH`, `DELETE /api/v1/projects/{id}` | The user's projects. |
| `POST /api/v1/projects/{id}/datasets`; `GET /api/v1/datasets/{id}`, `.../file`; `DELETE /api/v1/datasets/{id}` | Save a file in a project, see it, download it and delete it. |
| `POST /api/v1/projects/{id}/analyses`; `GET /api/v1/analyses`; `GET`, `PATCH`, `DELETE /api/v1/analyses/{id}` | Save an analysis with its settings and result, the recent ones, open, save over, rename and delete. |
| `POST /api/v1/datasets/parse` | Reads an uploaded file (form field `file`, optional `header=false`) and returns its columns, rows and statistical summary. |
| `POST /api/v1/analysis/summary` | Returns the same summary for rows sent as JSON (up to 100 000 rows). |
| `POST /api/v1/xrd/analyze` | Smooths a pattern, removes its baseline and returns the curves and the peaks. |
| `POST /api/v1/xrd/identify` | Matches peaks against the reference library and returns the materials and the Miller indices. |
| `POST /api/v1/raman/analyze` | Removes spikes, smooths a Raman spectrum, removes its baseline, fits the bands and returns the curves, the peaks and the carbon bands. |
| `POST /api/v1/raman/identify` | Matches Raman bands against the reference library and returns the materials. |
| `POST /api/v1/ftir/analyze` | Turns an infrared spectrum into absorbance, smooths it, removes its baseline, finds the bands and returns them with the functional groups that could explain each. |
| `POST /api/v1/uvvis/analyze` | Turns a UV-Vis spectrum into absorbance or F(R), finds its peaks, reads the band gap from the Tauc plot and works out the concentration. |
| `POST /api/v1/pl/analyze` | Fits the emission bands of a photoluminescence spectrum on the energy axis and names the excitation light. |
| `POST /api/v1/xps/analyze` | Charge corrects an XPS spectrum; a survey gives the elements and their atomic percent, a region its components and their possible chemical states. |
| `POST /api/v1/eds/analyze` | Corrects the calibration of an EDS spectrum, finds its elements and gives their semi-quantitative weight and atomic percent. |
| `POST /api/v1/xas/analyze` | Normalizes an XAS spectrum, finds E0, its edge and white line, and gives the EXAFS χ(k) and its Fourier transform. |
| `POST /api/v1/nmr/analyze` | References an NMR spectrum, finds its signals with their multiplets, couplings and integrals, marks the solvent's signals, and writes the data line. |
| `POST /api/v1/ms/analyze` | Finds the peaks of a mass spectrum, its isotope clusters and their charges, neutral masses from pairs of adducts, and a formula's adducts with their errors and isotope patterns. |
| `POST /api/v1/thermal/analyze` | Finds the mass-loss steps of a TGA curve with their onsets, losses and possible gases, or the peaks, enthalpies, glass transition and crystallinity of a DSC curve. |
| `POST /api/v1/tpdr/analyze` | Splits a TPR or TPD curve, less a straight baseline, into components with their tops, areas, shares and amounts of gas, and for TPD Redhead's activation energies. |

For example:

~~~bash
curl -F file=@samples/xrd-silicon-synthetic.xy http://localhost:8000/api/v1/datasets/parse
~~~

More about the analysis and the reference library is in [backend/README.md](backend/README.md).

## Settings

The backend reads these environment variables (or a `.env` file in `backend/`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHART_STUDIO_MAX_UPLOAD_BYTES` | `10485760` | Largest file that is accepted, in bytes. |
| `CHART_STUDIO_MAX_ROWS` | `131072` | Largest table that is accepted, in rows. |
| `CHART_STUDIO_DEBUG` | `false` | FastAPI debug mode. |
| `CHART_STUDIO_DATABASE_URL` | `sqlite:///./chart_studio.sqlite3` | The database, as a SQLAlchemy URL. Docker Compose sets it to its PostgreSQL service. |
| `CHART_STUDIO_PUBLIC_URL` | `http://localhost:5173` | The address of the site, for links in emails. Docker Compose sets `http://localhost:8080`. |
| `CHART_STUDIO_COOKIE_SECURE` | `false` | Send the sign-in cookie over HTTPS only; `true` on a server. |
| `CHART_STUDIO_MAIL_BACKEND` | `console` | `console` prints emails in the backend's log, `smtp` sends them. The SMTP settings are in [backend/README.md](backend/README.md#account-settings). |
| `CHART_STUDIO_CARD_NUMBER`, `_HOLDER`, `_BANK` | empty | The card buyers transfer to; buying is closed until the number and the name are set. See [Selling](#selling). |
| `CHART_STUDIO_ADMIN_EMAIL` | empty | Where to send a note when a buyer says the money is sent. |
| `CHART_STUDIO_STORAGE_DIR` | `./data/files` | The folder of saved files. Docker Compose puts it on the volume `files` at `/data/files`. |
| `CHART_STUDIO_MAX_ANALYSIS_BYTES` | `5242880` | Largest saved analysis (settings and result), in bytes. |
| `CHART_STUDIO_LOG_FORMAT` | `text` | `text` for a terminal, `json` for one JSON object per line. Docker Compose sets `json`. |
| `CHART_STUDIO_LOG_LEVEL` | `INFO` | `DEBUG` also logs the health checks. |
| `CHART_STUDIO_REMIND_DAYS` | `3` | How many days before a paid period ends its owner is reminded. |
| `CHART_STUDIO_SELLER_NAME`, `_EMAIL`, `_PHONE`, `_ADDRESS` | empty | The seller, shown on the terms, privacy, refund and contact pages. |
| `CHART_STUDIO_REFUND_DAYS` | `7` | For how many days after a purchase its whole price is refunded on request. |

Docker Compose reads `FRONTEND_PORT` (default `8080`), `BACKEND_PORT` (default `8000`) and
`POSTGRES_PASSWORD` (default `chart_studio`). On a server, the settings are in
`/opt/chart-studio/.env` instead ([docs/deployment.md](docs/deployment.md)). In
Docker, nginx stops uploads over 12 MB before they reach the backend; raise `client_max_body_size`
in `frontend/nginx.conf` together with `CHART_STUDIO_MAX_UPLOAD_BYTES`.

## Project structure

~~~text
backend/    FastAPI service: file reading, summaries, XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR analysis, accounts, plans,
            payments, saved work and the file store, the database
frontend/   React app: chart studio, summary panel, XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR workspaces, account, plans and
            project pages; served by nginx in Docker
deploy/     The site on its server: the production stack, Caddy, and the scripts that set up the
            server, deploy, back up and restore
samples/    Example data files
docs/       Architecture, database, deployment, roadmap and decision records, and the pictures
.github/    Workflows, issue and pull request templates, Dependabot
~~~

| Part | Tools |
| --- | --- |
| Backend | Python 3.14, FastAPI, pandas, NumPy, SciPy, pybaselines, uv |
| Data | PostgreSQL 18 (SQLite for development and tests), SQLAlchemy 2, Alembic |
| Frontend | React, TypeScript, Vite, Tailwind CSS, Apache ECharts, Zustand, i18next |
| Quality | pytest, ruff, mypy (strict), Vitest, oxlint, Dependabot; the database tests also run on PostgreSQL in CI, and the production stack runs with its backup and restore |
| Server | Docker from Ubuntu, Caddy (HTTPS from Let's Encrypt), GitHub Actions over SSH |

## Development

~~~bash
# backend
cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest

# frontend
cd frontend && npm run lint && npm run build && npm test
~~~

Every pull request runs these checks, builds both Docker images and tries the running app.
Pull request titles follow
[Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` ...), because
the squashed title becomes the commit message on `main`. See [CONTRIBUTING.md](CONTRIBUTING.md),
[backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md).

What changed in each release is in [CHANGELOG.md](CHANGELOG.md).

## Documentation

The [docs](docs/README.md) folder describes how the app is built:
[architecture](docs/architecture.md), [database](docs/database.md) with a diagram of every
table, the [roadmap](docs/roadmap.md) and the [decision records](docs/adr/README.md).

## Roadmap

Version 2 comes in two milestones, described step by step in [docs/roadmap.md](docs/roadmap.md):

1. **The subscription platform:** accounts, plans and access, payments, saved work, admin pages
   and the launch as version 2.0.0, with charts and XRD free and Raman paid.
2. **The paid analysis tools**, one at a time: FTIR (in 2.1.0), UV-Vis (in 2.2.0),
   photoluminescence (in 2.3.0), XPS (in 2.4.0), EDS (in 2.5.0), XAS (in 2.6.0), NMR (in 2.7.0),
   mass spectra (in 2.8.0), TGA and DSC (in 2.9.0), and TPD and TPR (in 2.10.0). Every tool
   planned is now built.

Security problems are reported to the owner directly, see [SECURITY.md](SECURITY.md).

## License

Proprietary, all rights reserved: see [LICENSE](LICENSE). Version 1.0.0 stays available under
the MIT License in the
[public repository](https://github.com/h-shayeg/animated-chart-studio).
