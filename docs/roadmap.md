# Roadmap of version 2

Version 2 turns the app into a subscription site: charts and XRD stay free, the other analyses
need a paid plan ([ADR 0002](adr/0002-subscriptions-and-feature-access.md)). The work is cut into
steps; each step is one branch and one pull request that leaves `main` working.

The platform comes first, so that every analysis tool added later is a paid feature from its
first day. Version 2.0.0 is released when the platform is live with charts and XRD free and
Raman paid. After that, each new tool is released as a minor version (2.1, 2.2 ...).

## Milestone A: the subscription platform (release 2.0.0)

| Step | What it delivers | Status |
| --- | --- | --- |
| 1 | **Database layer and data model.** PostgreSQL in Docker, SQLAlchemy models of every table, Alembic migrations, the plans and features to start with, the readiness check, and these documents. | Done |
| 2 | **Accounts.** Sign up, sign in and out with a secure cookie session, email confirmation, a forgotten password, the account menu and pages in English and Persian. | Done |
| 3 | **Plans and access.** The service that says what a user may use, the check on every paid endpoint (Raman becomes paid), locked tabs with an upgrade prompt, the pricing page, and the `chart-studio-admin` command to give plans by hand. | Done |
| 4 | **Payments.** Card-to-card transfers with a unique amount ([ADR 0004](adr/0004-card-transfer-payments.md)), "I have paid", confirmation by an admin on `/admin/payments` or the command line, subscription periods, emails to buyer and owner, prices set by command, and the payments on the account page. | Done |
| 5 | **Saved work.** Projects, saving files and analyses from every tool and opening them again with their settings and results, the recent work, the limits of each plan with a meter, and the file store on disk ([ADR 0005](adr/0005-saved-work-and-file-store.md)), with `chart-studio-admin storage`. | Done |
| 6 | **Admin and operations.** Admin pages for accounts, plans and prices, and payments with refunds; the audit log; email reminders before a paid period ends; limits on heavy requests; security headers on the page and the API; one JSON log line per request with a request id ([ADR 0006](adr/0006-admin-and-operations.md)). | Done |
| 7 | **Production and launch.** The production stack in `deploy/` for a server in Iran, with Caddy and HTTPS, the backend port closed, secrets on the server, nightly backups and a restore, the daily `chart-studio-admin remind`, deployment from GitHub Actions with a way back, releases on a new version, the terms, privacy and refund pages, and the 2.0.0 release ([ADR 0007](adr/0007-production-and-launch.md), [deployment guide](deployment.md)). | Done |

## Milestone B: the paid analysis tools (releases 2.1 and on)

| Step | What it delivers | Status |
| --- | --- | --- |
| 8 | **Shared spectrum engine.** The checks, noise, smoothing, spike removal, baselines, peak search, band fits (Lorentzian and Gaussian) and library matching that XRD and Raman repeated, in one backend module (`services/spectrum.py`); one workspace on the page that every tool is a description for ([ADR 0008](adr/0008-shared-spectrum-engine.md)). | Done |
| 9 | **FTIR.** Transmittance (percent or fraction) or absorbance, with the unit guessed from the file; the rubberband or arPLS baseline; peaks; and the functional groups that could explain each band, ranked by position and width, from a library of 50 groups in English and Persian, with a warning for the CO₂ of the air ([ADR 0009](adr/0009-ftir-functional-groups.md)). Released as 2.1.0. | Done |
| 10 | **UV-Vis.** Absorbance, transmittance or diffuse reflectance (as the Kubelka–Munk function); λmax; the band gap from the Tauc plot, direct or indirect, with the straight part of the edge found automatically and the correction for absorption below the edge ([ADR 0010](adr/0010-uvvis-band-gap.md)); and the concentration from the Beer–Lambert law. Released as 2.2.0. | Done |
| 11 | **Photoluminescence.** Emission bands fitted as Gaussians or Lorentzians on the energy axis after the Jacobian conversion, widths in nm and eV, the excitation light and its second order named, and the integrated emission ([ADR 0011](adr/0011-pl-energy-axis.md)). Released as 2.3.0. | Done |
| 12 | **XPS.** Charge correction with C 1s, the Shirley background, Gaussian–Lorentzian product fits, elements found in a survey with their atomic percent (Scofield cross sections), and the possible chemical states of each component from a library built on the NIST XPS Database ([ADR 0012](adr/0012-xps-library-and-quantification.md)). Docker images can come from a mirror of Docker Hub. Released as 2.4.0. | Done |
| 13 | **EDS.** EMSA files; Schamber's top-hat filter in place of a background model; the energy calibration and resolution corrected from the spectrum; elements from their K, L and M lines, hidden ones and detector artifacts included; standardless weight and atomic percentages with Bethe ionization and Philibert's absorption correction ([ADR 0013](adr/0013-eds-top-hat-and-standardless-quantification.md)). Released as 2.5.0. | Done |
| 14 | **XAS.** Normalisation with a pre-edge line and post-edge polynomial, E0 and its edge from xraylib, the white line, the background by AUTOBK, and the EXAFS χ(k) with its Fourier transform ([ADR 0014](adr/0014-xas-normalization-and-autobk.md)). Released as 2.6.0. | Done |
| 15 | **NMR.** JCAMP-DX and TopSpin text files; referencing to the solvent or the standard; signals, first-order multiplets and J couplings by peeling couplings off; integrals as proton ratios and, against an internal standard, concentrations; the solvent, water, standard and ¹³C satellites marked; the data line as journals print it ([ADR 0015](adr/0015-nmr-multiplets-and-integrals.md)). Released as 2.7.0. | Done |
| 16 | **Mass spectrometry.** mzML files; profile data or centroids; peaks with their resolution; isotope clusters with their charge and Cl/Br patterns; neutral masses from pairs of adducts; a formula's adducts with exact m/z, ppm errors and isotope patterns compared with the spectrum ([ADR 0016](adr/0016-ms-isotope-patterns-and-adducts.md)). Released as 2.8.0. | Done |
| 17 | **TGA and DSC.** Mass-loss steps with the DTG curve, onsets and ends, losses from plateau to plateau, the residue and the gases a loss fits; DSC peaks found in the slope with their enthalpies over a straight baseline, the glass transition and its ΔCp, and the crystallinity ([ADR 0017](adr/0017-thermal-steps-and-dsc-peaks.md)). Released as 2.9.0. | Done |
| 18 | **TPD and TPR.** A straight baseline between the ends of a chosen range; components started at the peaks and at the shoulders the curvature shows, or where the user types, fitted together; each component's area, share and, with a calibration and the sample's mass, µmol and µmol/g; Redhead's activation energy solved exactly ([ADR 0018](adr/0018-tpdr-components-and-redhead.md)). Released as 2.10.0. | Done |

Every analysis tool planned for version 2 is built. What comes next is chosen from the optional
list below, or from what the users of the site ask for.

**Optional, when needed:**

- A payment gateway (ZarinPal, Zibal or another) as a second way to pay, once the site has an
  eNamad. It reuses `payments.confirm`, so the rest does not change.
- Reading the vendor formats `.xrdml`, `.brml` and `.raw`.
- A file store in S3 or a compatible object service, when more than one backend server runs. It
  only needs a new `FileStore` ([ADR 0005](adr/0005-saved-work-and-file-store.md)).

## What every step includes

A step is done when its pull request has all of this:

- [ ] Code, with tests for every change in behaviour; coverage does not fall.
- [ ] `ruff`, `ruff format`, `mypy`, `pytest`, `oxlint`, the frontend build and `vitest` pass,
      and CI is green, including the PostgreSQL run and the Docker smoke test.
- [ ] A migration for every change to a model, and [database.md](database.md) updated.
- [ ] Every text on the page in English and Persian.
- [ ] The READMEs, the pages in `docs/` that the change touches, and `CHANGELOG.md` updated.
- [ ] A decision record in `docs/adr/` for any choice that will be hard to undo.
- [ ] This roadmap updated: the step marked done and the next one marked next.

An analysis tool also needs:

- [ ] Its feature row in a migration, added to the paid plan.
- [ ] Its router checking access: `dependencies=[Depends(require_feature("<code>"))]`. A test
      fails for any paid tool whose endpoints answer without a plan.
- [ ] A synthetic sample file in `samples/` and a screenshot for the README.
- [ ] The method, with its equations and references, in the backend README or a page of `docs/`.
