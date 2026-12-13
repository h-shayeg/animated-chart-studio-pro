# 0013. EDS: the top-hat filter, a self-corrected calibration, and standardless quantification

- Status: Accepted
- Date: 2026-12-14

## Context

An EDS spectrum answers which elements a spot holds and roughly how much of each. Users bring the
EMSA files their EDS software exports, without standards, often with a calibration that has
drifted by ten or twenty eV and a resolution they do not know exactly.

Three things make this hard. The bremsstrahlung background has no simple shape: the detector
window cuts it below about 1 keV, so it rises steeply and turns over just where O, Na, Mg, Al,
Si and the L lines of the transition metals lie. Lines overlap: S Kα, Mo Lα and Pb Mα lie within
55 eV of each other, V Lα under O Kα, V Kα under Ti Kβ. And an element's lines must be weighed
against each other across families and elements without standards.

Tried on synthetic spectra, a SNIP background ran up to half the true background below 2 keV,
and the humps it left were taken for Zn, Ga, Ge and Dy. A 20 eV calibration drift lost Al and made
up Br and Ta. Peaks read from the tallest down took O Kα for V Lα in TiO2.

## Decision

**Line data** come from xraylib (BSD licence): line energies, radiative rates, fluorescence
yields, edges, atomic weights and mass attenuation coefficients, for 88 elements, built into
`data/eds_lines.json` by `scripts/build_eds_library.py`. Each line is a Gaussian whose FWHM
follows silicon's counting statistics, FWHM² = R² + 2.32 eV × (E − 5.899 keV).

**No background model.** The spectrum and every line template go through Schamber's top-hat
filter (a centre one FWHM wide between two negative sides half as wide, summing to zero), and all
fitting is done on the filtered spectrum, weighted by its counting variance. Any background that
is straight over the filter's width vanishes, whatever its overall shape. The background drawn is
what the fitted lines leave, smoothed.

**The calibration corrects itself.** After a first reading of the main elements, the energy
offset, then the gain (when the lines span at least 3 keV), then the resolution are each searched
for the joint fit with the least chi-square. Positions of single peaks are not used: blends and
curved backgrounds bias them by several eV. The correction is shown, and can be switched off.

**Elements** are read from the peak of highest energy down. A candidate's family pattern must fit
around its lines, and a family at higher energy that it should show strongly must not be missing.
Lower families are not asked for, since absorption makes them weak. Elements hidden under others
are added where the joint fit leaves a clear hump that is not an escape or sum position. Escape
peaks (a line less 1.740 keV) and sum peaks are named and skipped. Elements not three standard
deviations above zero are dropped.

**Quantification** fits all families of all elements together (non-negative least squares), so
overlaps are shared out, and takes each element on K when the overvoltage is at least 1.5, else
L, else M. The photons per atom are the thick-target Bethe generation z (U ln U − U + 1) times the
photons per ionization, corrected for absorption with Philibert's f(χ) and Heinrich's Lenard
coefficient, iterated with the composition and normalised to 100 %. Uncertainties come from the
fit's covariance, from counting statistics only.

## Consequences

- Backgrounds of any shape, drifts of tens of eV and a resolution set wrong by 15 eV give the
  same elements and composition as a perfect spectrum. On the synthetic tests, compositions come
  back within 1 atomic percent, overlaps included (MoS2 at 15 kV, PbS, TiO2 at 10 kV).
- The synthetic spectra are made with the same model, so they test that the analysis is
  consistent, not that the model is right. Real accuracy is that of standardless analysis: a few
  relative percent for major elements on K lines with good overvoltage, worse for light elements
  (no detector efficiency is modelled, and their absorption correction is large), for L and M
  lines (their cross sections are much less well known than K, especially below an overvoltage
  of 2), and for rough, tilted or thin specimens. The page says so and calls the result
  semi-quantitative.
- No atomic number correction beyond the Bethe term (no backscatter or stopping-power factors),
  no secondary fluorescence, no peak tailing, no automatic beam energy: a later step can add a
  Duane-Hunt estimate of the beam energy, a detector efficiency model, or quantification against
  standards, without changing the filter or the library.
- Elements under 10 % of a large overlapping peak are not found automatically; the user types
  them, and the joint fit shares the overlap.
