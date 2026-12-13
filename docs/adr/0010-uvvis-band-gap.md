# 0010. UV-Vis: the band gap from an automatic Tauc fit, and its correction

- Status: Accepted
- Date: 2026-12-13

## Context

The band gap is what most users of UV-Vis on solids want: for a photocatalyst, a pigment or a
semiconductor film. It is read from a Tauc plot, `(F hν)^n` against `hν`, by drawing a line
through the straight part of the absorption edge and taking where it meets zero. Two things make
that hard to do by program:

- **Which part is straight** is usually judged by eye. A line drawn too low takes in the tail
  below the edge, one drawn too high takes in the bend at the top; both move the band gap by a
  tenth of an electronvolt or more. Diffuse reflectance makes it worse: where the sample absorbs
  strongly, the reflectance is a few percent and the Kubelka–Munk function becomes very noisy.
- **Absorption below the edge** (a dopant, a co-catalyst, defects) lifts the plot below the gap
  and pulls the Tauc line down, so it meets zero too low. Makuła, Pacia and Macyk (J. Phys. Chem.
  Lett. 2018, 9, 6814) take the band gap where the Tauc line meets a line through that
  absorption instead.

Simple rules failed on synthetic spectra with known gaps: the steepest point of a noisy plot is a
noise spike at the top; a fixed slope tolerance breaks a straight but noisy edge into pieces; a
single-point test lets the line creep into the bend; and noise around zero can look like a steep
edge.

## Decision

- The plot is built from absorbance, or from F(R) for a reflectance, smoothed for drawing. The
  line is fitted to the measured points, whose noise is independent from one to the next.
- **The start**: slopes are read as lines fitted over 0.1 eV on an even energy grid, on the first
  rise of the plot (up to where it first reaches half its top). Each slope counts less three
  times its uncertainty, worked out from the noise, and the line starts where that first comes
  within 15 % of the steepest: the beginning of the steep part, where the noise is also lowest.
- **The growth**: the line takes in its neighbours on the side that fits better while the mean
  distance of the next five points is within three times its uncertainty: the noise of that mean
  and the uncertainty of the line there. A bend moves several points to one side; noise does
  not.
- **The noise** of each point comes from second differences, which a straight or gently curving
  trend leaves at almost nothing, of the plot with its sign kept, so noise around zero is seen
  whole.
- **The guards**: an automatic line must fit with R² of at least 0.8, rise across its points by
  at least twelve times their noise (real edges rise by twenty times or more, noise spikes by a
  handful), and meet zero inside the measured spectrum. Otherwise no band gap is given, and the
  page says so and offers the manual range.
- **The correction** is given beside the plain band gap, not instead of it, when the absorption
  in the half electronvolt below the edge reaches 1 % of the plot's top.
- The user chooses direct or indirect: the plot cannot tell which the material has.

## Consequences

- On synthetic powders with known gaps (2.4, 3.2 and 3.8 eV), direct and indirect, with and
  without stray light, the band gap comes back within 0.02 eV, and within 0.05 eV in steps of
  5 nm or with three times the usual noise. None of 200 spectra of pure noise gets a band gap.
  These cases are tests.
- The method has constants (0.1 eV, 15 %, five points, three times the uncertainty, 0.8, twelve
  times the noise) that were chosen on synthetic spectra. Real spectra may need them tuned; the
  manual range is always there, and the card shows the range, the points and R² of the line so a
  user can judge it.
- A wrong choice of transition still gives a line, with a lower R². The card says that the
  method assumes the transition.
