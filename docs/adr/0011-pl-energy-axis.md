# 0011. PL: bands fitted on the energy axis, and the excitation light kept out

- Status: Accepted
- Date: 2026-12-13

## Context

A photoluminescence spectrum is measured per nanometre, but its bands are not Gaussians in
wavelength. Each band comes from transitions spread in energy, so its shape is set on the energy
axis. Turning the x axis into energy is not enough: the intensity per nanometre has to become
intensity per electronvolt, `I(E) = I(λ) λ² / hc`, the Jacobian conversion (Mooney and
Kambhampati, J. Phys. Chem. Lett. 2013, 4, 3316). Without it a broad band, such as the defect
emission of an oxide, is skewed and its centre moves.

Spectra also hold light that is not emission: the excitation light scattered by the sample, and
the second order of the grating, which passes twice the excitation wavelength (a 325 nm laser
shows again at 650 nm). Both are sharp and strong, and a band fitted to them, or a fit pulled by
them, is wrong.

## Decision

- The bands are fitted on the energy axis by default, after the Jacobian conversion, scaled to
  1 at the top of the emission so the heights keep their size there. Fitting on the wavelength
  axis stays a choice, for comparison with older work.
- Each band is reported on both axes: its position in nm and eV, and its width in nm and in eV,
  each worked out from the band's own edges, not from a single factor.
- Given the excitation wavelength, the light within 10 nm of it and of twice it is excitation
  light: its peaks are named, left out of the fit, of the shares of the bands and of the
  integrated emission, and its range is shaded on the chart.
- The dark level of the detector is taken off by default, as the 5th percentile of the smoothed
  spectrum; arPLS is a choice for a sloping background.
- A fit that does not converge falls back to the bands measured on the points, and the page says
  so; "Measure only" gives those without trying a fit.

## Consequences

- On synthetic spectra built as Gaussians in energy, the energy fit returns the centres and
  widths exactly, and the wavelength fit of a band 0.6 eV wide is off by more than 0.01 eV. Both
  cases are tests.
- The excitation light is named only when the user gives the excitation wavelength; without it, a
  sharp line is treated as a band. The setting sits in the ribbon with a short explanation.
- The integrated emission is only comparable between samples measured with the same settings
  (slits, power, detector). The page says so next to it.
