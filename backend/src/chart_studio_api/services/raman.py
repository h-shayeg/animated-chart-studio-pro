"""Raman spectrum analysis: spikes, smoothing, baseline, peaks, band fitting and carbon bands."""

import math

import numpy as np
from numpy.typing import NDArray
from pybaselines import Baseline
from scipy.ndimage import median_filter
from scipy.optimize import least_squares
from scipy.signal import find_peaks, peak_widths, savgol_filter

from chart_studio_api.schemas import CarbonBands, RamanPeak, RamanRequest, RamanResult

Array = NDArray[np.float64]

POLYNOMIAL_ORDER = 3
SHIFT_MIN = -2000.0
SHIFT_MAX = 10_000.0
# A cosmic-ray spike is at most this many points wide; real Raman bands are wider.
MAX_SPIKE_POINTS = 2
SPIKE_FILTER_POINTS = 7
# How the stiffness of an arPLS baseline grows as the points get closer together.
ARPLS_STEP_POWER = 4
# Fitting many bands at once becomes slow and unstable, so larger sets keep their measured values.
MAX_FIT_PEAKS = 40
# Where the bands of sp2 carbon lie, in cm-1.
D_BAND = (1300.0, 1400.0)
G_BAND = (1530.0, 1625.0)
TWO_D_BAND = (2600.0, 2760.0)
# La (nm) = CANCADO * laser_wavelength_nm**4 / (AD/AG), Cançado et al., Appl. Phys. Lett. 88 (2006).
CANCADO = 2.4e-10


class RamanError(ValueError):
    """Raised when a spectrum cannot be analysed."""


def analyze(request: RamanRequest) -> RamanResult:
    shift, intensity = _prepare(request.shift, request.intensity)
    despiked, spikes = (
        _despike(intensity, request.despike_threshold) if request.despike else (intensity, 0)
    )
    smoothed = _smooth(despiked, request.smoothing_window)
    baseline = _baseline(shift, smoothed, request)
    corrected = smoothed - baseline
    floor = max(5 * _noise(despiked), 1e-6 * max(1.0, float(np.abs(despiked).max())))
    measured = _find(shift, corrected, floor, request)
    peaks, fit = _fit(shift, corrected, measured, request)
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


def _prepare(shifts: list[float], counts: list[float]) -> tuple[Array, Array]:
    if len(shifts) != len(counts):
        raise RamanError("The Raman shift and intensity columns must have the same length.")
    shift = np.asarray(shifts, dtype=np.float64)
    intensity = np.asarray(counts, dtype=np.float64)
    if not (np.isfinite(shift).all() and np.isfinite(intensity).all()):
        raise RamanError("The spectrum contains values that are not finite numbers.")
    order = np.argsort(shift, kind="stable")
    shift, intensity = shift[order], intensity[order]
    if shift[0] <= SHIFT_MIN or shift[-1] >= SHIFT_MAX:
        raise RamanError("The Raman shift must lie between -2000 and 10000 cm-1.")
    if np.any(np.diff(shift) <= 0):
        raise RamanError("The Raman shift column must not contain repeated values.")
    return shift, intensity


def _noise(values: Array) -> float:
    steps = np.diff(values)
    return float(1.4826 * np.median(np.abs(steps - np.median(steps))) / math.sqrt(2))


def _step(shift: Array) -> float:
    return float(np.median(np.diff(shift)))


def _despike(values: Array, threshold: float) -> tuple[Array, int]:
    """Replaces cosmic-ray spikes: points far above their neighbours over one or two points."""
    background = median_filter(values, size=SPIKE_FILTER_POINTS, mode="nearest")
    residual = values - background
    spread = 1.4826 * float(np.median(np.abs(residual - np.median(residual))))
    if spread == 0:
        return values.copy(), 0
    high = residual > threshold * spread
    cleaned = values.copy()
    count = 0
    index = 0
    size = len(values)
    while index < size:
        if not high[index]:
            index += 1
            continue
        end = index
        while end + 1 < size and high[end + 1]:
            end += 1
        width = end - index + 1
        # Points two places away must be ordinary: a real band rises and falls more slowly.
        left, right = index - 2, end + 2
        calm = all(
            0 <= side < size and residual[side] < threshold * spread / 2 for side in (left, right)
        )
        if width <= MAX_SPIKE_POINTS and calm:
            cleaned[index : end + 1] = background[index : end + 1]
            count += 1
        index = end + 1
    return cleaned, count


def _smooth(values: Array, window: int) -> Array:
    if window < 3:
        return values.copy()
    size = window if window % 2 == 1 else window + 1
    largest = len(values) if len(values) % 2 == 1 else len(values) - 1
    size = min(size, largest)
    order = min(POLYNOMIAL_ORDER, size - 1)
    return np.asarray(savgol_filter(values, size, order), dtype=np.float64)


def _baseline(shift: Array, values: Array, request: RamanRequest) -> Array:
    if request.baseline_method == "none":
        return np.zeros_like(values)
    fitter = Baseline(x_data=shift)
    if request.baseline_method == "arpls":
        # The smoothness is given per 1 cm-1 step, so it means the same whatever the point spacing.
        lam = 10**request.baseline_smoothness / _step(shift) ** ARPLS_STEP_POWER
        fitted, _ = fitter.arpls(values, lam=lam)
    else:
        half_window = max(2, round(request.baseline_window / _step(shift) / 2))
        half_window = min(half_window, (len(values) - 1) // 2)
        fitted, _ = fitter.snip(values, max_half_window=half_window)
    return np.asarray(fitted, dtype=np.float64)


def _refine(shift: Array, values: Array, index: int) -> float:
    if index == 0 or index == len(values) - 1:
        return float(shift[index])
    left, middle, right = values[index - 1], values[index], values[index + 1]
    curvature = left - 2 * middle + right
    if curvature == 0:
        return float(shift[index])
    offset = float(np.clip(0.5 * (left - right) / curvature, -1.0, 1.0))
    local_step = (shift[index + 1] - shift[index - 1]) / 2
    return float(shift[index] + offset * local_step)


def _find(
    shift: Array, corrected: Array, floor: float, request: RamanRequest
) -> list[tuple[float, float, float]]:
    """The measured position, height and width of each peak."""
    top = float(corrected.max())
    if top <= floor:
        return []
    found, _ = find_peaks(
        corrected,
        prominence=max(request.min_prominence / 100 * top, floor),
        distance=max(1, round(request.min_distance / _step(shift))),
    )
    if len(found) == 0:
        return []
    _, _, left_ips, right_ips = peak_widths(corrected, found, rel_height=0.5)
    grid = np.arange(len(shift), dtype=np.float64)
    widths = np.interp(right_ips, grid, shift) - np.interp(left_ips, grid, shift)
    return [
        (_refine(shift, corrected, int(index)), float(corrected[index]), float(width))
        for index, width in zip(found, widths, strict=True)
    ]


def _lorentzians(shift: Array, parameters: Array) -> Array:
    heights, centres, widths = parameters[0::3], parameters[1::3], parameters[2::3]
    half = widths[:, None] / 2
    shapes = heights[:, None] / (1 + ((shift[None, :] - centres[:, None]) / half) ** 2)
    return np.asarray(shapes.sum(axis=0), dtype=np.float64)


def _area(height: float, fwhm: float) -> float:
    """The area under a Lorentzian band."""
    return math.pi / 2 * height * fwhm


def _fit(
    shift: Array,
    corrected: Array,
    measured: list[tuple[float, float, float]],
    request: RamanRequest,
) -> tuple[list[RamanPeak], Array | None]:
    if not measured:
        return [], None
    bands = measured
    fit: Array | None = None
    fitted = False
    if request.peak_shape == "lorentzian" and len(measured) <= MAX_FIT_PEAKS:
        result = _fit_lorentzians(shift, corrected, measured)
        if result is not None:
            bands, fit = result
            fitted = True
    tallest = max(height for _, height, _ in bands)
    peaks = [
        RamanPeak(
            position=position,
            height=height,
            relative_intensity=height / tallest * 100 if tallest > 0 else 0.0,
            fwhm=width,
            area=_area(height, width),
            fitted=fitted,
        )
        for position, height, width in bands
    ]
    return peaks, fit


def _fit_lorentzians(
    shift: Array, corrected: Array, measured: list[tuple[float, float, float]]
) -> tuple[list[tuple[float, float, float]], Array] | None:
    step = _step(shift)
    start: list[float] = []
    lower: list[float] = []
    upper: list[float] = []
    for position, height, width in measured:
        width = max(width, 2 * step)
        reach = max(width, 3 * step)
        top = max(height, 1e-12)
        start += [top, position, width]
        lower += [0.0, position - reach, step / 2]
        upper += [3 * top, position + reach, max(4 * width, 10 * step)]
    low = np.asarray(lower)
    high = np.asarray(upper)
    first = np.clip(np.asarray(start), low + 1e-12 * (high - low), high - 1e-12 * (high - low))
    try:
        solution = least_squares(
            lambda parameters: _lorentzians(shift, parameters) - corrected,
            first,
            bounds=(low, high),
            max_nfev=200 * len(measured),
        )
    except ValueError, np.linalg.LinAlgError:
        return None
    if not solution.success or not np.isfinite(solution.x).all():
        return None
    values = solution.x
    bands = [
        (float(values[3 * index + 1]), float(values[3 * index]), float(values[3 * index + 2]))
        for index in range(len(measured))
    ]
    order = sorted(range(len(bands)), key=lambda index: bands[index][0])
    return [bands[index] for index in order], _lorentzians(shift, values)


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
