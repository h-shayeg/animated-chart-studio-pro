"""X-ray diffraction (XRD) pattern analysis: smoothing, baseline removal and peaks.

The steps themselves are in `spectrum`; this module adds what belongs to XRD: the d-spacing of
each peak (Bragg's law) and the crystallite size (Scherrer's equation).
"""

import math

import numpy as np

from chart_studio_api.schemas import XrdPeak, XrdRequest, XrdResult
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array


class XrdError(spectrum.SpectrumError):
    """Raised when a pattern cannot be analysed."""


AXIS = spectrum.Axis(
    name="angle",
    data="pattern",
    low=0,
    high=180,
    out_of_range="The angles (2theta) must be between 0 and 180 degrees.",
    error=XrdError,
)


def analyze(request: XrdRequest) -> XrdResult:
    angle, intensity = spectrum.prepare(AXIS, request.two_theta, request.intensity)
    smoothed = spectrum.smooth(intensity, request.smoothing_window)
    baseline = _baseline(angle, smoothed, request)
    corrected = smoothed - baseline
    found = spectrum.find_peaks(
        angle,
        corrected,
        floor=spectrum.detection_floor(intensity),
        min_prominence=request.min_prominence,
        min_distance=request.min_distance,
    )
    tallest = max((peak.height for peak in found), default=0.0)
    return XrdResult(
        two_theta=angle.tolist(),
        smoothed=smoothed.tolist(),
        baseline=baseline.tolist(),
        corrected=corrected.tolist(),
        peaks=[_build_peak(peak, tallest, request) for peak in found],
    )


def _baseline(angle: Array, values: Array, request: XrdRequest) -> Array:
    if request.baseline_method == "none":
        return np.zeros_like(values)
    return spectrum.snip_baseline(angle, values, request.baseline_window)


def _build_peak(peak: spectrum.Peak, tallest: float, request: XrdRequest) -> XrdPeak:
    theta = math.radians(peak.position / 2)
    return XrdPeak(
        position=peak.position,
        d_spacing=request.wavelength / (2 * math.sin(theta)),
        height=peak.height,
        relative_intensity=peak.height / tallest * 100,
        fwhm=peak.fwhm,
        crystallite_size=_crystallite_size(peak.fwhm, peak.position, request),
    )


def _crystallite_size(fwhm: float, position: float, request: XrdRequest) -> float | None:
    observed = math.radians(fwhm)
    instrument = math.radians(request.instrument_broadening)
    if observed <= instrument:
        return None
    width = math.sqrt(observed**2 - instrument**2)
    theta = math.radians(position / 2)
    size_angstrom = request.shape_factor * request.wavelength / (width * math.cos(theta))
    return size_angstrom / 10
