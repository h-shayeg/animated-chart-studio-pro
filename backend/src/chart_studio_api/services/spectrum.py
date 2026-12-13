"""The steps every spectrum tool shares (docs/adr/0008-shared-spectrum-engine.md).

A tool (XRD and Raman now; FTIR, UV-Vis, PL, XPS ... after them) checks its data with
`prepare`, then chains the steps it needs: `despike`, `smooth`, a baseline, `find_peaks`,
`fit_bands`, and `match_lines` against its reference library. Each step takes NumPy arrays, and
settings in the units of the tool's own x axis (degrees 2theta, cm-1, eV ...); none of them knows
which technique it serves. What a peak means (a d-spacing, a crystallite size, a carbon band)
stays in the tool.
"""

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Literal

import numpy as np
from numpy.typing import NDArray
from pybaselines import Baseline
from scipy.ndimage import median_filter
from scipy.optimize import least_squares
from scipy.signal import find_peaks as scipy_find_peaks
from scipy.signal import peak_widths, savgol_filter
from scipy.spatial import QhullError

Array = NDArray[np.float64]

# The order of the Savitzky-Golay polynomial that smooths a spectrum.
SMOOTHING_ORDER = 3
# A cosmic-ray spike is at most this many points wide; real bands are wider.
MAX_SPIKE_POINTS = 2
SPIKE_FILTER_POINTS = 7
# How the stiffness of an arPLS baseline grows as the points get closer together.
ARPLS_STEP_POWER = 4
# Fitting many bands at once becomes slow and unstable, so larger sets keep their measured values.
MAX_FIT_BANDS = 40

BandShape = Literal["lorentzian", "gaussian"]


class SpectrumError(ValueError):
    """Raised when a spectrum cannot be analysed. Each tool raises its own kind of it."""


@dataclass(frozen=True)
class Axis:
    """A tool's x axis: how its messages name it, and the values it may take."""

    # As in "The {name} and intensity columns must have the same length": "angle", "Raman shift".
    name: str
    # As in "The {data} contains values that are not finite numbers": "pattern", "spectrum".
    data: str
    # Every x value must lie strictly between these.
    low: float
    high: float
    # What to say when one does not.
    out_of_range: str
    error: type[SpectrumError] = SpectrumError


def prepare(axis: Axis, xs: Sequence[float], ys: Sequence[float]) -> tuple[Array, Array]:
    """The spectrum as arrays sorted by x, after checking that it can be analysed."""
    if len(xs) != len(ys):
        raise axis.error(f"The {axis.name} and intensity columns must have the same length.")
    x = np.asarray(xs, dtype=np.float64)
    y = np.asarray(ys, dtype=np.float64)
    if not (np.isfinite(x).all() and np.isfinite(y).all()):
        raise axis.error(f"The {axis.data} contains values that are not finite numbers.")
    order = np.argsort(x, kind="stable")
    x, y = x[order], y[order]
    if x[0] <= axis.low or x[-1] >= axis.high:
        raise axis.error(axis.out_of_range)
    if np.any(np.diff(x) <= 0):
        raise axis.error(f"The {axis.name} column must not contain repeated values.")
    return x, y


# h c in eV nm: the photon energy of a wavelength in nm is HC / wavelength.
HC = 1239.841984

# A transmittance of zero or less has no absorbance; it is read as this much: 0.01 % of the
# light through.
MAX_ABSORBANCE = 4.0


@dataclass(frozen=True)
class Absorbance:
    values: Array
    # Points whose transmittance was zero or less.
    clipped: int


def to_absorbance(y: Array, kind: str) -> Absorbance:
    """The data as absorbance, A = -log10(T), with T as a fraction.

    `kind` is "absorbance", "transmittance" (from 0 to 1) or "transmittance_percent".
    """
    if kind == "absorbance":
        return Absorbance(y.copy(), 0)
    fraction = y / 100 if kind == "transmittance_percent" else y.copy()
    dark = fraction <= 10**-MAX_ABSORBANCE
    safe = np.where(dark, 10**-MAX_ABSORBANCE, fraction)
    return Absorbance(np.asarray(-np.log10(safe), dtype=np.float64), int(dark.sum()))


def step(x: Array) -> float:
    """The usual distance between two points on the x axis."""
    return float(np.median(np.diff(x)))


def noise(y: Array) -> float:
    """The standard deviation of the noise, from the jumps between neighbouring points.

    The median of the jumps ignores the peaks, which are few; 1.4826 turns a median absolute
    deviation into a standard deviation, and the square root of two undoes the difference."""
    jumps = np.diff(y)
    return float(1.4826 * np.median(np.abs(jumps - np.median(jumps))) / math.sqrt(2))


def detection_floor(y: Array) -> float:
    """The smallest height a peak needs to stand out of the noise of `y`."""
    return max(5 * noise(y), 1e-6 * max(1.0, float(np.abs(y).max())))


def smooth(y: Array, window: int) -> Array:
    """A Savitzky-Golay smoothing over `window` points; below 3 points, `y` as it is."""
    if window < 3:
        return y.copy()
    size = window if window % 2 == 1 else window + 1
    largest = len(y) if len(y) % 2 == 1 else len(y) - 1
    size = min(size, largest)
    order = min(SMOOTHING_ORDER, size - 1)
    return np.asarray(savgol_filter(y, size, order), dtype=np.float64)


def despike(y: Array, threshold: float) -> tuple[Array, int]:
    """Replaces cosmic-ray spikes, and says how many there were.

    A spike is one or two points far above their neighbours: more than `threshold` times the
    spread of the points around a running median. Points two places away must be ordinary,
    since a real band rises and falls more slowly."""
    background = median_filter(y, size=SPIKE_FILTER_POINTS, mode="nearest")
    residual = y - background
    spread = 1.4826 * float(np.median(np.abs(residual - np.median(residual))))
    if spread == 0:
        return y.copy(), 0
    high = residual > threshold * spread
    cleaned = y.copy()
    count = 0
    index = 0
    size = len(y)
    while index < size:
        if not high[index]:
            index += 1
            continue
        end = index
        while end + 1 < size and high[end + 1]:
            end += 1
        width = end - index + 1
        left, right = index - 2, end + 2
        calm = all(
            0 <= side < size and residual[side] < threshold * spread / 2 for side in (left, right)
        )
        if width <= MAX_SPIKE_POINTS and calm:
            cleaned[index : end + 1] = background[index : end + 1]
            count += 1
        index = end + 1
    return cleaned, count


def snip_baseline(x: Array, y: Array, width: float, *, pad: str | None = None) -> Array:
    """The SNIP baseline: peaks narrower than `width` (in x units) are cut off below them.

    The ends are padded by straight extrapolation unless `pad` names another numpy pad mode:
    "edge" repeats the end values, for spectra that rise steeply at an end (EDS at low energy),
    where an extrapolated line would run far below zero."""
    half_window = max(2, round(width / step(x) / 2))
    half_window = min(half_window, (len(y) - 1) // 2)
    padding = {} if pad is None else {"pad_kwargs": {"mode": pad}}
    fitted, _ = Baseline(x_data=x).snip(y, max_half_window=half_window, **padding)
    return np.asarray(fitted, dtype=np.float64)


def arpls_baseline(x: Array, y: Array, smoothness: float) -> Array:
    """The arPLS baseline, stiffer as `smoothness` grows (a power of ten).

    The smoothness is given per step of 1 in x units, so it means the same whatever the
    spacing of the points."""
    lam = 10**smoothness / step(x) ** ARPLS_STEP_POWER
    fitted, _ = Baseline(x_data=x).arpls(y, lam=lam)
    return np.asarray(fitted, dtype=np.float64)


def rubberband_baseline(x: Array, y: Array) -> Array:
    """The rubberband baseline: the lower edge of the convex hull of the spectrum, as a band
    stretched under it. It needs no setting, and suits absorbance spectra whose background bends
    only one way."""
    try:
        fitted, _ = Baseline(x_data=x).rubberband(y)
    except QhullError:
        # Points all on one straight line have no hull: the line is its own lower edge.
        return y.copy()
    return np.asarray(fitted, dtype=np.float64)


@dataclass(frozen=True)
class Peak:
    """A peak as measured on the points: no shape is assumed."""

    index: int
    # Between two points, from a parabola through the top three.
    position: float
    height: float
    # Full width at half height, in x units.
    fwhm: float


def refine(x: Array, y: Array, index: int) -> float:
    """Where the top of the peak at `index` lies, from a parabola through it and its neighbours."""
    if index == 0 or index == len(y) - 1:
        return float(x[index])
    left, middle, right = y[index - 1], y[index], y[index + 1]
    curvature = left - 2 * middle + right
    if curvature == 0:
        return float(x[index])
    offset = float(np.clip(0.5 * (left - right) / curvature, -1.0, 1.0))
    local_step = (x[index + 1] - x[index - 1]) / 2
    return float(x[index] + offset * local_step)


def find_peaks(
    x: Array, y: Array, *, floor: float, min_prominence: float, min_distance: float
) -> list[Peak]:
    """The peaks of a spectrum whose baseline is removed.

    A peak must rise `min_prominence` percent of the tallest point above its surroundings, and
    at least `floor` (see `detection_floor`); two peaks are at least `min_distance` apart, in x
    units."""
    top = float(y.max())
    if top <= floor:
        return []
    found, _ = scipy_find_peaks(
        y,
        prominence=max(min_prominence / 100 * top, floor),
        distance=max(1, round(min_distance / step(x))),
    )
    if len(found) == 0:
        return []
    _, _, left_ips, right_ips = peak_widths(y, found, rel_height=0.5)
    grid = np.arange(len(x), dtype=np.float64)
    widths = np.interp(right_ips, grid, x) - np.interp(left_ips, grid, x)
    return [
        Peak(
            index=int(index),
            position=refine(x, y, int(index)),
            height=float(y[index]),
            fwhm=float(width),
        )
        for index, width in zip(found, widths, strict=True)
    ]


@dataclass(frozen=True)
class Band:
    """A band of a known shape: where it is, how tall and how wide (full width at half height)."""

    position: float
    height: float
    fwhm: float


# A Gaussian of full width w at half height has the exponent -4 ln 2 ((x - c) / w)**2.
_GAUSSIAN_EXPONENT = 4 * math.log(2)


def band_curves(shape: BandShape, x: Array, parameters: Array) -> Array:
    """The sum of bands of one shape; `parameters` holds height, position and width of each."""
    heights, centres, widths = parameters[0::3], parameters[1::3], parameters[2::3]
    if shape == "lorentzian":
        half = widths[:, None] / 2
        shapes = heights[:, None] / (1 + ((x[None, :] - centres[:, None]) / half) ** 2)
    else:
        relative = (x[None, :] - centres[:, None]) / widths[:, None]
        shapes = heights[:, None] * np.exp(-_GAUSSIAN_EXPONENT * relative**2)
    return np.asarray(shapes.sum(axis=0), dtype=np.float64)


def band_area(shape: BandShape, height: float, fwhm: float) -> float:
    """The area under one band."""
    if shape == "lorentzian":
        return math.pi / 2 * height * fwhm
    return height * fwhm * math.sqrt(math.pi / _GAUSSIAN_EXPONENT)


def fit_bands(
    x: Array, y: Array, peaks: Sequence[Peak], shape: BandShape
) -> tuple[list[Band], Array] | None:
    """Fits one band of `shape` at each peak, all together, and returns the bands sorted by
    position with the curve of their sum; None when there are too many peaks or the fit fails.

    Each band may move as far as its width (at least three steps), grow to three times its
    measured height, and narrow to half a step or widen to four times its measured width."""
    if not peaks or len(peaks) > MAX_FIT_BANDS:
        return None
    spacing = step(x)
    start: list[float] = []
    lower: list[float] = []
    upper: list[float] = []
    for peak in peaks:
        width = max(peak.fwhm, 2 * spacing)
        reach = max(width, 3 * spacing)
        top = max(peak.height, 1e-12)
        start += [top, peak.position, width]
        lower += [0.0, peak.position - reach, spacing / 2]
        upper += [3 * top, peak.position + reach, max(4 * width, 10 * spacing)]
    low = np.asarray(lower)
    high = np.asarray(upper)
    first = np.clip(np.asarray(start), low + 1e-12 * (high - low), high - 1e-12 * (high - low))
    try:
        solution = least_squares(
            lambda parameters: band_curves(shape, x, parameters) - y,
            first,
            bounds=(low, high),
            max_nfev=200 * len(peaks),
        )
    except ValueError, np.linalg.LinAlgError:
        return None
    if not solution.success or not np.isfinite(solution.x).all():
        return None
    values = solution.x
    bands = [
        Band(
            position=float(values[3 * index + 1]),
            height=float(values[3 * index]),
            fwhm=float(values[3 * index + 2]),
        )
        for index in range(len(peaks))
    ]
    bands.sort(key=lambda band: band.position)
    return bands, band_curves(shape, x, values)


@dataclass(frozen=True)
class Line:
    """A line of a reference (a reflection, a band): where it lies, and its relative intensity
    in the reference, out of 100."""

    position: float
    intensity: float


@dataclass(frozen=True)
class ObservedPeak:
    """A peak found in the data, as the matching sees it."""

    position: float
    # Out of 100, the tallest peak being 100.
    relative_intensity: float


@dataclass(frozen=True)
class LineMatch:
    """How well one reference explains the peaks."""

    # From 0 to 1: the geometric mean of how much of the reference's strong lines are found
    # and how much of the observed intensity they explain, each pair counting by its closeness.
    score: float
    # Peak index -> line index.
    pairs: dict[int, int]
    # Strong lines of the reference that no peak matched.
    missing: int


def pair_up(peaks: Sequence[float], lines: Sequence[float], tolerance: float) -> dict[int, int]:
    """Pairs peak positions with line positions closer than `tolerance`, closest first, each
    used at most once. Returns peak index -> line index."""
    candidates = [
        (abs(peak - line), peak_index, line_index)
        for peak_index, peak in enumerate(peaks)
        for line_index, line in enumerate(lines)
        if abs(peak - line) <= tolerance
    ]
    candidates.sort()
    taken_peaks: set[int] = set()
    taken_lines: set[int] = set()
    pairs: dict[int, int] = {}
    for _, peak_index, line_index in candidates:
        if peak_index in taken_peaks or line_index in taken_lines:
            continue
        taken_peaks.add(peak_index)
        taken_lines.add(line_index)
        pairs[peak_index] = line_index
    return pairs


def match_lines(
    peaks: Sequence[ObservedPeak],
    lines: Sequence[Line],
    tolerance: float,
    *,
    strong: float,
    min_pairs: Callable[[int, int], int],
) -> LineMatch | None:
    """How well the reference `lines` explain the observed `peaks`, or None when they do not.

    Lines of at least `strong` intensity are the ones a match must find. `min_pairs` says how
    many pairs a match needs, given the number of peaks and of strong lines."""
    strong_lines = {index for index, line in enumerate(lines) if line.intensity >= strong}
    pairs = pair_up([peak.position for peak in peaks], [line.position for line in lines], tolerance)
    if not strong_lines or len(pairs) < min_pairs(len(peaks), len(strong_lines)):
        return None

    # A peak counts in proportion to how close it is to its line.
    closeness = {
        peak_index: max(
            0.0, 1 - (abs(peaks[peak_index].position - lines[line_index].position) / tolerance) ** 2
        )
        for peak_index, line_index in pairs.items()
    }
    strong_total = sum(lines[index].intensity for index in strong_lines)
    strong_found = sum(
        lines[line_index].intensity * closeness[peak_index]
        for peak_index, line_index in pairs.items()
        if line_index in strong_lines
    )
    observed_total = sum(peak.relative_intensity for peak in peaks)
    observed_found = sum(
        peaks[peak_index].relative_intensity * closeness[peak_index] for peak_index in pairs
    )
    reference_share = strong_found / strong_total
    observed_share = observed_found / max(observed_total, 1e-9)
    return LineMatch(
        score=math.sqrt(reference_share * observed_share),
        pairs=pairs,
        missing=len(strong_lines) - len(strong_lines.intersection(pairs.values())),
    )


def assign(matched: Sequence[Sequence[int]], min_new: int) -> dict[int, int]:
    """Gives each peak the first reference that explains it.

    `matched` holds, best reference first, the peak indices each reference matched. A reference
    after the first takes its peaks only if at least `min_new` of them are not taken yet.
    Returns peak index -> rank of the reference."""
    assigned: dict[int, int] = {}
    for rank, peak_indices in enumerate(matched):
        fresh = [index for index in peak_indices if index not in assigned]
        if rank > 0 and len(fresh) < min_new:
            continue
        for index in fresh:
            assigned[index] = rank
    return assigned
