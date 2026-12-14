# 0017. TGA steps between plateaus, and DSC peaks found in the slope

- Status: Accepted
- Date: 2026-12-14

## Context

A thermogravimetric (TGA) curve is mostly plateaus with steps between them. A chemist wants each
step's loss, where it starts and ends, how fast it goes, what is left at the end, and, for a
known compound, which gas left. Losses that do not add up to the total, or onsets that move with
the smoothing, make a result hard to trust.

A DSC curve has peaks in both directions (melting up or down depending on the instrument,
crystallization the other way) on a baseline that drifts, and steps such as a glass transition.
A flexible baseline (arPLS) from the shared engine was tried first: it bent into broad peaks and
into the glass transition and left noise that looked like small peaks.

Instruments write temperatures in degrees Celsius or kelvin, masses in mg or as a percentage,
and heat flow in W/g, mW/mg or mW; some draw endothermic peaks down, others up.

## Decision

- **One temperature axis.** Temperatures become degrees Celsius, sorted, with repeats averaged,
  and the curve is resampled on an even grid for the derivatives.
- **TGA steps** are peaks of the DTG (−dm/dT, Savitzky-Golay over a typed number of degrees)
  higher than six robust noise deviations (1.4826 × MAD of the DTG, most of which is plateau) and
  0.002 %/°C. Each **loss is measured from plateau to plateau**: from the lowest DTG before the
  step to the lowest after it, so the tails the noise hides are counted and the losses and the
  residue add up to the whole. Steps smaller than a typed share (0.5 %) are left out.
- **Onset and end** are where the tangent at the DTG's top meets the plateaus before and after
  (ISO 11358-1). The top is the vertex of a parabola through the DTG above 80 % of it, since a
  wide step is flat on top and noise moves its highest point.
- **Species** are only suggested, from a typed molar mass: each loss in g/mol against 20 small
  volatile molecules, up to six of one kind, within 0.8 g/mol or 3 % of the loss, the three
  closest shown.
- **DSC peaks are found in the slope.** A peak makes two lobes of opposite sign side by side (its
  flanks), a step one alone. Lobes must stand six noise deviations above the slope of the
  baseline; same-sign lobes that overlap are joined; two pair when the gap between them is at
  most as wide as the wider. A peak runs out to where its lobes fall to 2 % of their heights, and
  half as far again for the tails.
- **Enthalpy** is the area between the curve and a straight line joining the peak's ends, divided
  by the heating rate: J/g, positive for endothermic. Onset and end come from the tangents at the
  steepest flanks.
- **Glass transition** only in a range the user gives: straight baselines over a quarter of the
  range at each end, the tangent at the steepest point between them (onset and end), the
  half-step point (midpoint, ASTM E1356) and ΔCp, the step divided by the heating rate.
- **Crystallinity** with the user's enthalpy of the fully crystalline material: (ΣΔHm + ΔHcc) /
  ΔH⁰m, the cold crystallization being the exothermic peaks below the main melting peak.

## Consequences

- On the synthetic samples the losses come within 0.05 % of those built in and the onsets within
  1.5 °C; an indium-like peak gives its onset within 0.05 °C and its enthalpy within 1 %.
- Overlapping steps whose DTG does not fall between them are one step; the DTG curve shows it,
  and a smaller smoothing can split them.
- A straight baseline under a peak is what most instrument software uses by default; a peak on
  a strong change of heat capacity (a melt that ends far above where it starts) needs a sigmoidal
  baseline, which a later step can add.
- Cooling segments and isothermal holds are not analysed: the curve is read as one heating ramp.
- The species are candidates; only gas analysis (TGA-MS, TGA-FTIR) shows which gas left.
