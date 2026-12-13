# 0014. XAS: normalization as Athena does it, AUTOBK, and no path fitting

- Status: Accepted
- Date: 2026-12-14

## Context

An XAS spectrum has two parts. Near the edge (XANES) users want E0, the edge step, a normalized
spectrum they can compare between samples, the white line, and which element's edge it is.
Above it (EXAFS) they want χ(k) and its Fourier transform, whose peaks show the shells of
neighbours.

Athena and Larch are what most groups use, and their choices are what readers expect: E0 at the
largest derivative, a pre-edge line and a post-edge polynomial, a flattened spectrum, and the
background by AUTOBK. Results that differ from them without reason would be distrusted.

Turning |χ(R)| into bond lengths and coordination numbers needs scattering amplitudes and phases
for each path, computed by FEFF for a structural model and fitted; that is a separate program and
a separate skill.

## Decision

- **E0** is the maximum of the derivative of lightly smoothed μ, refined between three points;
  the user can type it.
- **Normalization** follows Athena: a line from E0 − 150 to E0 − 30 eV, a polynomial from E0 + 100 eV
  to the end of the data (quadratic over 300 eV or more, linear over 50 eV or more, else a
  constant), the edge step as their difference at E0, the normalized spectrum, and the flattened
  one. Every range and the order can be set.
- **The edge** is named from xraylib's edge energies (K, L1 to L3, M4 and M5 of 89 elements) within
  25 eV of E0, with the shift. The page says the shift follows the oxidation state but only a
  reference measured on the same beamline says by how much.
- **AUTOBK** (Newville, Livins, Yacoby, Rehr and Stern, Phys. Rev. B 47 (1993) 14126) as Larch
  sets it: a cubic B-spline in k with knots spaced π / Rbkg apart, fitted so that the Fourier
  transform of μ − μ0 holds as little as possible below Rbkg, with the end of χ(k) clamped.
- **The transform**: χ(k) kʷ in a Hanning window with sills, zero-padded to 2048 points 0.05 Å⁻¹
  apart, χ(R) = (Δk / √π) FFT. Peaks of |χ(R)| are listed without phase correction, and the page
  says so.
- **No path fitting**: no FEFF, no coordination numbers or distances from fits.

## Consequences

- Numbers are comparable with Athena's and Larch's for the same settings; the settings shown on
  the page are those used.
- The synthetic tests show the pieces work together: E0 within 1 eV, the step within a few
  percent, and |χ(R)| peaks within 0.1 Å of where the model puts them, phase shift included.
- Without a fit, R values are about 0.3 to 0.5 Å short of bond lengths, and the heights of |χ(R)|
  depend on the k range and weight as well as on the number of neighbours; comparing samples
  needs the same settings.
- Glitches, self-absorption in fluorescence, energy calibration against a reference foil, and
  merging of scans are not handled; data should come in as one μ(E), calibrated and merged.
- A later step can add linear combination fitting of XANES against references, or a path fit with
  FEFF amplitudes, without changing what is here.
