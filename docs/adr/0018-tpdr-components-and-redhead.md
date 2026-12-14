# 0018. TPD and TPR: components over a straight baseline, and Redhead solved exactly

- Status: Accepted
- Date: 2026-12-14

## Context

A TPR or TPD run is one heating ramp with a detector's signal, usually a TCD in mV. Its peaks are
broad and overlap. A chemist wants each peak's temperature, its share of the whole, and, with a
calibration, how much gas it took up or gave off, per gram of sample. For TPD, the strength of the
sites is often given as Redhead's activation energy of desorption.

The TCD baseline drifts with temperature. Instruments differ in which way the peaks point, in the
signal's unit, and in whether the file gives temperatures in °C or K.

The shared band fit of the spectrum engine
([ADR 0008](0008-shared-spectrum-engine.md)) lets a band move only by its own width and change its
width at most fourfold. That suits narrow spectral lines. It left broad, overlapping TPR
components stuck where they started when noise moved the starting point.

## Decision

- **The curve.** Temperatures become degrees Celsius, sorted, with repeats averaged. The curve is
  resampled evenly. The signal is turned over if the peaks point down.
- **Baseline.** A straight line joins the mean signal over the first and the last 5 % of the range
  analysed. This is what instrument software draws by default, and it needs no setting. The user
  chooses the range, whose two ends should be flat, or no baseline at all.
- **Starting points.** The peaks of the smoothed signal, plus the shoulders that its curvature
  shows:
  - a shoulder is a top of −d²y/dT² that stands out by six times the noise the smoothing leaves in
    the curvature and by 5 % of its tallest top;
  - it lies further than half a width from every peak;
  - its width comes from where the curvature changes sign.

  The user can type the temperatures to start from instead.
- **Fit.** All components (Gaussian by default, or Lorentzian) are fitted together by bounded
  least squares, with looser bounds than the spectral fit:
  - a top may move by its width or 5 % of the range;
  - a width may go from two steps to half the range;
  - a height may reach three times the tallest point.
- **Amounts.**
  - The area over temperature × 60 / β (K/min) is the area over time.
  - × the calibration (µmol per signal·s, from a CuO standard or a pulse) gives µmol.
  - ÷ the sample's mass gives µmol/g.

  The total under the whole corrected curve is reported beside the components, so it does not
  depend on the fit.
- **Redhead**, TPD only, first order:
  - E / (R Tm²) = (ν / β) exp(−E / (R Tm)) is solved exactly, as E = R Tm W(ν Tm / β), with W the
    Lambert W function;
  - ν is a setting, 10¹³ s⁻¹ by default.

## Consequences

- On curves built from known Gaussians, positions, widths and areas come back exactly. On the
  noisy samples, the large components' areas come within 1 %, the small one at 520 °C within
  7 %, and the CuO uptake within 2 %. Two peaks one width apart, with noise, are split by their
  shoulder.
- A straight baseline cannot follow a curved drift. A range whose ends are not flat gives a wrong
  total. The hint and the raw view, which shows the baseline, make this visible.
- Components are a model. Peaks that are really asymmetric (TPD with readsorption) are split into
  more Gaussians than there are kinds of site. The note under the table says to compare components
  only between samples fitted alike.
- Redhead's energy assumes first-order desorption and a ν that is rarely measured. Kissinger's
  method from several heating rates is more reliable, and needs several files at once; it can come
  later.
