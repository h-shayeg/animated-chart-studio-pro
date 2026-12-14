"""Temperature-programmed reduction (TPR) and desorption (TPD).

The curve is a detector's signal (a TCD, or a mass spectrometer's ion current) against the
temperature of one heating ramp. A straight baseline joins the signal at the two ends of the range
analysed. The signal less the baseline is split into components (Gaussian or Lorentzian), started
at its peaks and at the shoulders its curvature shows, or at temperatures the user gives.

Each component's area over temperature, times 60 over the heating rate in K/min, is its area over
time; a calibration (µmol of gas per unit of signal x second, from a CuO standard or a pulse of
known volume) turns it into µmol, and the sample's mass into µmol/g.

For TPD, Redhead's equation for first-order desorption gives each component's activation energy
from the temperature of its top:

    E / (R Tm**2) = (nu / beta) exp(-E / (R Tm)),  so  E = R Tm W(nu Tm / beta),

with nu the pre-exponential factor, beta the heating rate and W the Lambert W function. This is
exact; the usual E = R Tm (ln(nu Tm / beta) - 3.64) holds only for nu / beta between 1e8 and 1e13
per kelvin.
"""

import math

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares
from scipy.signal import find_peaks as scipy_find_peaks
from scipy.signal import savgol_coeffs
from scipy.special import lambertw

from chart_studio_api.schemas import TpdrPeak, TpdrRequest, TpdrResult
from chart_studio_api.services import spectrum, thermal

Array = NDArray[np.float64]


class TpdrError(spectrum.SpectrumError):
    """Raised when a TPD or TPR curve cannot be analysed."""


GAS_CONSTANT = 8.314462618
LOWEST = -300.0
HIGHEST = 3000.0
MIN_POINTS = 20
# The linear baseline meets the mean of the first and last 5 % of the range (at least 3 points),
# which should be flat.
EDGE_SHARE = 0.05
MIN_EDGE = 3
# The most components a curve is split into.
MAX_COMPONENTS = 12
# Shoulders: the curvature is smoothed over this many times the smoothing; its tops must stand
# out NOISE_SIGMAS deviations of its noise and CURVATURE_SHARE of its tallest top above their
# surroundings, lie a smoothing window apart, and further than SHOULDER_GAP widths from a peak.
CURVATURE_WINDOW = 3.0
CURVATURE_ORDER = 2
NOISE_SIGMAS = 6.0
CURVATURE_SHARE = 0.05
SHOULDER_GAP = 0.5
# The curvature of a Gaussian changes sign one standard deviation from its top; its full width
# at half height is this many times the distance between the two changes.
SPAN_TO_FWHM = math.sqrt(2 * math.log(2))
# A typed position with no peak near it starts this share of the range wide.
DEFAULT_WIDTH_SHARE = 0.1
# A component may move by its width or this share of the range, whichever is more, grow to
# HEIGHT_LIMIT times the tallest point, and be from two steps to half the range wide.
REACH_SHARE = 0.05
HEIGHT_LIMIT = 3.0
WIDEST_SHARE = 0.5


def prepare(request: TpdrRequest) -> tuple[Array, Array]:
    """The temperatures (degrees Celsius, rising and evenly spaced) and the signal, turned over
    if asked; repeated temperatures are averaged."""
    if len(request.temperature) != len(request.signal):
        raise TpdrError("The temperature and signal columns must have the same length.")
    t = np.asarray(request.temperature, dtype=np.float64)
    y = np.asarray(request.signal, dtype=np.float64)
    if not (np.isfinite(t).all() and np.isfinite(y).all()):
        raise TpdrError("The curve contains values that are not finite numbers.")
    t = thermal.to_celsius(t, request.temperature_unit)
    if t.min() < LOWEST or t.max() > HIGHEST:
        raise TpdrError(
            f"The temperatures must lie between {LOWEST:g} and {HIGHEST:g} degrees Celsius; "
            "if they are in kelvin, choose K."
        )
    unique, inverse = np.unique(t, return_inverse=True)
    if len(unique) < MIN_POINTS:
        raise TpdrError(f"The curve needs at least {MIN_POINTS} different temperatures.")
    merged = np.bincount(inverse, weights=y) / np.bincount(inverse)
    grid, signal = thermal.uniform(unique, merged)
    return grid, -signal if request.invert else signal


def celsius(value: float, request: TpdrRequest) -> float:
    return value - thermal.KELVIN if request.temperature_unit == "k" else value


def range_of(grid: Array, request: TpdrRequest) -> tuple[int, int]:
    """The first and last index of the range analysed."""
    start = grid[0] if request.range_start is None else celsius(request.range_start, request)
    end = grid[-1] if request.range_end is None else celsius(request.range_end, request)
    if start >= end:
        raise TpdrError("The range must start below where it ends.")
    inside = np.flatnonzero((grid >= start) & (grid <= end))
    if len(inside) < MIN_POINTS:
        raise TpdrError(f"The range must hold at least {MIN_POINTS} points of the curve.")
    return int(inside[0]), int(inside[-1])


def baseline_of(grid: Array, signal: Array, low: int, high: int, request: TpdrRequest) -> Array:
    """A straight line through the mean signal at each end of the range, over the whole curve."""
    if request.baseline == "none":
        return np.zeros_like(signal)
    edge = max(MIN_EDGE, round(EDGE_SHARE * (high - low + 1)))
    left = slice(low, low + edge)
    right = slice(high - edge + 1, high + 1)
    t0, t1 = float(grid[left].mean()), float(grid[right].mean())
    y0, y1 = float(signal[left].mean()), float(signal[right].mean())
    slope = (y1 - y0) / (t1 - t0)
    return np.asarray(y0 + slope * (grid - t0), dtype=np.float64)


def curvature_noise(t: Array, corrected: Array, size: int) -> float:
    """The standard deviation the noise of the signal leaves in its smoothed curvature."""
    step = float(t[1] - t[0])
    coefficients = savgol_coeffs(size, CURVATURE_ORDER, deriv=2, delta=step)
    return spectrum.noise(corrected) * float(np.sqrt(np.sum(coefficients**2)))


def shoulder_width(t: Array, curvature: Array, index: int) -> float:
    """From where the curvature changes sign (or stops falling) on each side of a shoulder."""
    left = index
    while left > 0 and 0 < curvature[left - 1] < curvature[left]:
        left -= 1
    right = index
    while right < len(curvature) - 1 and 0 < curvature[right + 1] < curvature[right]:
        right += 1
    return float(t[right] - t[left]) * SPAN_TO_FWHM


def shoulders(
    t: Array, corrected: Array, smooth: Array, peaks: list[spectrum.Peak], request: TpdrRequest
) -> list[spectrum.Peak]:
    """Components the peaks hide: tops of the curvature (-d2y/dT2) away from every peak."""
    size = thermal.window(t, CURVATURE_WINDOW * request.smoothing)
    curvature = -thermal.smoothed(t, corrected, CURVATURE_WINDOW * request.smoothing, 2)
    top = float(curvature.max())
    if top <= 0:
        return []
    least = max(NOISE_SIGMAS * curvature_noise(t, corrected, size), CURVATURE_SHARE * top)
    tallest = float(smooth.max())
    floor = max(spectrum.detection_floor(corrected), request.min_prominence / 100 * tallest)
    found, _ = scipy_find_peaks(curvature, height=0, prominence=least, distance=size)
    hidden: list[spectrum.Peak] = []
    for index in (int(i) for i in found):
        position = spectrum.refine(t, curvature, index)
        if smooth[index] < floor:
            continue
        if any(abs(position - peak.position) <= SHOULDER_GAP * peak.fwhm for peak in peaks):
            continue
        width = shoulder_width(t, curvature, index)
        hidden.append(spectrum.Peak(index, position, float(smooth[index]), width))
    return hidden


def typed_starts(
    t: Array, smooth: Array, peaks: list[spectrum.Peak], request: TpdrRequest
) -> list[spectrum.Peak]:
    """Components started where the user said, as wide as the nearest peak found."""
    starts: list[spectrum.Peak] = []
    for typed in request.positions or []:
        position = celsius(typed, request)
        if position < t[0] or position > t[-1]:
            raise TpdrError(f"The position {typed:g} lies outside the range analysed.")
        index = int(np.argmin(np.abs(t - position)))
        nearest = min(peaks, key=lambda peak: abs(peak.position - position), default=None)
        width = nearest.fwhm if nearest else DEFAULT_WIDTH_SHARE * float(t[-1] - t[0])
        height = max(float(smooth[index]), 1e-12)
        starts.append(spectrum.Peak(index, position, height, width))
    return starts


def starts_of(t: Array, corrected: Array, request: TpdrRequest) -> list[spectrum.Peak]:
    """Where the components start: the peaks and shoulders, or the positions typed."""
    smooth = thermal.smoothed(t, corrected, request.smoothing)
    peaks = spectrum.find_peaks(
        t,
        smooth,
        floor=spectrum.detection_floor(corrected),
        min_prominence=request.min_prominence,
        min_distance=request.smoothing,
    )
    if request.positions:
        return typed_starts(t, smooth, peaks, request)
    found = peaks + (shoulders(t, corrected, smooth, peaks, request) if request.shoulders else [])
    found = sorted(found, key=lambda peak: peak.height, reverse=True)[:MAX_COMPONENTS]
    return sorted(found, key=lambda peak: peak.position)


def fit_components(
    t: Array, corrected: Array, starts: list[spectrum.Peak], request: TpdrRequest
) -> tuple[list[spectrum.Band], Array] | None:
    """Fits all components together; their tops may move further and their widths change more
    than the shared fit of narrow spectral bands allows, as TPD and TPR peaks overlap broadly."""
    step = float(t[1] - t[0])
    span = float(t[-1] - t[0])
    tallest = max(float(corrected.max()), 1e-12)
    start: list[float] = []
    lower: list[float] = []
    upper: list[float] = []
    for peak in starts:
        width = min(max(peak.fwhm, 4 * step), WIDEST_SHARE * span)
        reach = max(width, REACH_SHARE * span)
        start += [max(peak.height, 1e-12), peak.position, width]
        lower += [0.0, max(float(t[0]), peak.position - reach), 2 * step]
        upper += [
            HEIGHT_LIMIT * tallest,
            min(float(t[-1]), peak.position + reach),
            WIDEST_SHARE * span,
        ]
    low, high = np.asarray(lower), np.asarray(upper)
    first = np.clip(np.asarray(start), low + 1e-9 * (high - low), high - 1e-9 * (high - low))
    solution = least_squares(
        lambda parameters: spectrum.band_curves(request.shape, t, parameters) - corrected,
        first,
        bounds=(low, high),
        max_nfev=400 * len(starts),
    )
    if not solution.success or not np.isfinite(solution.x).all():
        return None
    values = solution.x
    bands = [
        spectrum.Band(position=float(c), height=float(h), fwhm=float(w))
        for h, c, w in values.reshape(-1, 3)
    ]
    bands.sort(key=lambda band: band.position)
    return bands, spectrum.band_curves(request.shape, t, values)


def redhead(peak_kelvin: float, rate: float, prefactor: float) -> float:
    """Redhead's activation energy (J/mol) of first-order desorption at a top `peak_kelvin`,
    for a heating rate in K/s and a pre-exponential factor in 1/s."""
    return GAS_CONSTANT * peak_kelvin * float(lambertw(prefactor * peak_kelvin / rate).real)


def amounts(area_time: float, request: TpdrRequest) -> tuple[float | None, float | None]:
    """µmol and µmol/g, when a calibration (and a mass) is given."""
    if request.calibration is None:
        return None, None
    amount = area_time * request.calibration
    per_gram = amount / (request.sample_mass / 1000) if request.sample_mass else None
    return amount, per_gram


def analyze(request: TpdrRequest) -> TpdrResult:
    grid, signal = prepare(request)
    low, high = range_of(grid, request)
    baseline = baseline_of(grid, signal, low, high, request)
    t = grid[low : high + 1]
    corrected = signal[low : high + 1] - baseline[low : high + 1]
    # Seconds per degree: areas over temperature become areas over time.
    seconds = 60 / request.heating_rate
    total_area = float(np.trapezoid(corrected, t))
    total_amount, total_per_gram = amounts(total_area * seconds, request)

    starts = starts_of(t, corrected, request)
    fitted = fit_components(t, corrected, starts, request) if starts else None
    peaks: list[TpdrPeak] = []
    components: list[list[float]] = []
    fit: list[float] | None = None
    r_squared: float | None = None
    if fitted is not None:
        bands, curve = fitted
        areas = [spectrum.band_area(request.shape, b.height, b.fwhm) for b in bands]
        whole = sum(areas)
        for band, area in zip(bands, areas, strict=True):
            amount, per_gram = amounts(area * seconds, request)
            energy = (
                redhead(
                    band.position + thermal.KELVIN, request.heating_rate / 60, request.prefactor
                )
                / 1000
                if request.mode == "tpd"
                else None
            )
            peaks.append(
                TpdrPeak(
                    position=band.position,
                    fwhm=band.fwhm,
                    height=band.height,
                    area=area,
                    area_time=area * seconds,
                    share=100 * area / whole if whole > 0 else 0.0,
                    amount=amount,
                    amount_per_gram=per_gram,
                    activation_energy=energy,
                )
            )
            parameters = np.array([band.height, band.position, band.fwhm])
            components.append(spectrum.band_curves(request.shape, t, parameters).tolist())
        fit = curve.tolist()
        spread = float(np.sum((corrected - corrected.mean()) ** 2))
        residual = float(np.sum((corrected - curve) ** 2))
        r_squared = 1 - residual / spread if spread > 0 else 1.0

    return TpdrResult(
        temperature=grid.tolist(),
        signal=signal.tolist(),
        baseline=baseline.tolist(),
        mode=request.mode,
        temperature_unit=request.temperature_unit,
        range_start=float(t[0]),
        range_end=float(t[-1]),
        range_temperature=t.tolist(),
        corrected=corrected.tolist(),
        peaks=peaks,
        components=components,
        fit=fit,
        r_squared=r_squared,
        total_area=total_area,
        total_area_time=total_area * seconds,
        total_amount=total_amount,
        total_per_gram=total_per_gram,
        shape=request.shape,
        heating_rate=request.heating_rate,
        calibration=request.calibration,
        sample_mass=request.sample_mass,
        prefactor=request.prefactor,
    )
