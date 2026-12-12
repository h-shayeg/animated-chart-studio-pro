"""Raman spectrum analysis: spikes, smoothing, baseline, peaks, band fitting and carbon bands.

The steps themselves are in `spectrum`; this module chooses them from the request and adds what
belongs to Raman: the D, G and 2D bands of carbon materials and the crystallite size La.
"""

import numpy as np

from chart_studio_api.schemas import CarbonBands, RamanPeak, RamanRequest, RamanResult
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array

# Where the bands of sp2 carbon lie, in cm-1.
D_BAND = (1300.0, 1400.0)
G_BAND = (1530.0, 1625.0)
TWO_D_BAND = (2600.0, 2760.0)
# La (nm) = CANCADO * laser_wavelength_nm**4 / (AD/AG), Cançado et al., Appl. Phys. Lett. 88 (2006).
CANCADO = 2.4e-10


class RamanError(spectrum.SpectrumError):
    """Raised when a spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="Raman shift",
    data="spectrum",
    low=-2000.0,
    high=10_000.0,
    out_of_range="The Raman shift must lie between -2000 and 10000 cm-1.",
    error=RamanError,
)


def analyze(request: RamanRequest) -> RamanResult:
    shift, intensity = spectrum.prepare(AXIS, request.shift, request.intensity)
    despiked, spikes = (
        spectrum.despike(intensity, request.despike_threshold)
        if request.despike
        else (intensity, 0)
    )
    smoothed = spectrum.smooth(despiked, request.smoothing_window)
    baseline = _baseline(shift, smoothed, request)
    corrected = smoothed - baseline
    measured = spectrum.find_peaks(
        shift,
        corrected,
        floor=spectrum.detection_floor(despiked),
        min_prominence=request.min_prominence,
        min_distance=request.min_distance,
    )
    peaks, fit = _peaks(shift, corrected, measured, request)
    return RamanResult(
        shift=shift.tolist(),
        despiked=despiked.tolist(),
        spikes=spikes,
        smoothed=smoothed.tolist(),
        baseline=baseline.tolist(),
        corrected=corrected.tolist(),
        fit=None if fit is None else fit.tolist(),
        peaks=peaks,
        carbon=_carbon(peaks, request.laser_wavelength),
    )


def _baseline(shift: Array, values: Array, request: RamanRequest) -> Array:
    if request.baseline_method == "none":
        return np.zeros_like(values)
    if request.baseline_method == "arpls":
        return spectrum.arpls_baseline(shift, values, request.baseline_smoothness)
    return spectrum.snip_baseline(shift, values, request.baseline_window)


def _peaks(
    shift: Array, corrected: Array, measured: list[spectrum.Peak], request: RamanRequest
) -> tuple[list[RamanPeak], Array | None]:
    """The peaks as fitted Lorentzian bands when asked and possible, else as measured."""
    if not measured:
        return [], None
    bands = [spectrum.Band(peak.position, peak.height, peak.fwhm) for peak in measured]
    fit: Array | None = None
    fitted = False
    if request.peak_shape == "lorentzian":
        result = spectrum.fit_bands(shift, corrected, measured, "lorentzian")
        if result is not None:
            bands, fit = result
            fitted = True
    tallest = max(band.height for band in bands)
    peaks = [
        RamanPeak(
            position=band.position,
            height=band.height,
            relative_intensity=band.height / tallest * 100 if tallest > 0 else 0.0,
            fwhm=band.fwhm,
            area=spectrum.band_area("lorentzian", band.height, band.fwhm),
            fitted=fitted,
        )
        for band in bands
    ]
    return peaks, fit


def _strongest(peaks: list[RamanPeak], window: tuple[float, float]) -> RamanPeak | None:
    inside = [peak for peak in peaks if window[0] <= peak.position <= window[1]]
    return max(inside, key=lambda peak: peak.height) if inside else None


def _carbon(peaks: list[RamanPeak], laser_wavelength: float) -> CarbonBands | None:
    d_band = _strongest(peaks, D_BAND)
    g_band = _strongest(peaks, G_BAND)
    if d_band is None or g_band is None or g_band.height <= 0 or g_band.area <= 0:
        return None
    ad_ag = d_band.area / g_band.area
    two_d = _strongest(peaks, TWO_D_BAND)
    return CarbonBands(
        d_position=d_band.position,
        g_position=g_band.position,
        d_fwhm=d_band.fwhm,
        g_fwhm=g_band.fwhm,
        id_ig=d_band.height / g_band.height,
        ad_ag=ad_ag,
        la=CANCADO * laser_wavelength**4 / ad_ag if ad_ag > 0 else None,
        two_d_position=None if two_d is None else two_d.position,
        i2d_ig=None if two_d is None else two_d.height / g_band.height,
    )
