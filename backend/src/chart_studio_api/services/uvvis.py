"""UV-Vis analysis: absorbance or the Kubelka-Munk function, peaks (lambda max), the Tauc plot and
the band gap, and the concentration from the Beer-Lambert law.

The steps every spectrum shares come from `spectrum.py`; this module adds the units of UV-Vis and
the band gap.
"""

from dataclasses import dataclass

import numpy as np
from scipy.signal import savgol_filter

from chart_studio_api.schemas import (
    BeerLambert,
    TaucBaseline,
    TaucFit,
    TaucResult,
    UvVisPeak,
    UvVisRequest,
    UvVisResult,
)
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array

# h c in eV nm: the photon energy of a wavelength is HC / wavelength.
HC = 1239.841984
# A reflectance this small is read as this much, so the Kubelka-Munk function stays finite.
MIN_REFLECTANCE = 1e-4
EXPONENTS = {"direct": 2.0, "indirect": 0.5}

# The automatic Tauc line takes at least this many points, fits them at least this well, and
# rises across them by at least MIN_RISE times their noise: real edges rise by twenty times or
# more, a few noise spikes by a handful.
MIN_FIT_POINTS = 5
MIN_R_SQUARED = 0.8
MIN_RISE = 12.0
# A given range needs at least this many points.
MIN_RANGE_POINTS = 3
# The slope of the edge is read on an even grid of at most this many points, smoothed over this
# many eV.
MAX_GRID_POINTS = 20_000
EDGE_SMOOTHING = 0.1
# The steepest point is looked for on the first rise of the plot, between these shares of its
# top: under the first is noise, and past where it first reaches the second the edge has bent.
EDGE_FLOOR = 0.02
EDGE_CEILING = 0.5
# Slopes are compared after taking off this many times their uncertainty, and the steep part
# starts where that first comes this close to the steepest.
SLOPE_SIGMAS = 3.0
STEEP_SHARE = 0.15
# The line starts from the points this wide (eV) around that start.
START_WIDTH = 0.05
# The line grows while the mean distance of the next FIT_BLOCK points from it lies within this
# many standard deviations of the noise of that mean, or within this share of the plot's top,
# whichever is more. The noise is measured over NOISE_POINTS neighbours.
FIT_BLOCK = 5
FIT_SIGMAS = 3.0
FIT_SLACK = 0.002
NOISE_POINTS = 21

# The line through the absorption below the edge is fitted from this far (eV) below the band gap,
# over at most this width, and kept only when that absorption reaches this share of the plot's
# height at the band gap.
BASELINE_GAP = 0.1
BASELINE_WIDTH = 0.5
MIN_BASELINE_POINTS = 5
MIN_BASELINE_LEVEL = 0.01


class UvVisError(spectrum.SpectrumError):
    """Raised when a spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="wavelength",
    data="spectrum",
    low=100,
    high=3500,
    out_of_range="The wavelengths must lie between 100 and 3500 nm.",
    error=UvVisError,
)


@dataclass(frozen=True)
class Values:
    values: Array
    # Points that could not be measured.
    clipped: int


def kubelka_munk(y: Array, kind: str) -> Values:
    """The Kubelka-Munk function F(R) = (1 - R)^2 / 2R of a diffuse reflectance.

    F(R) follows the absorption coefficient of a powder, as absorbance does for a solution.
    """
    fraction = y / 100 if kind == "reflectance_percent" else y.copy()
    outside = (fraction < MIN_REFLECTANCE) | (fraction > 1)
    reflectance = np.clip(fraction, MIN_REFLECTANCE, 1.0)
    function = (1 - reflectance) ** 2 / (2 * reflectance)
    return Values(np.asarray(function, dtype=np.float64), int(outside.sum()))


def to_values(y: Array, kind: str) -> Values:
    """The data as absorbance, or as the Kubelka-Munk function for a reflectance."""
    if kind.startswith("reflectance"):
        return kubelka_munk(y, kind)
    absorbance = spectrum.to_absorbance(y, kind)
    return Values(absorbance.values, absorbance.clipped)


@dataclass(frozen=True)
class Line:
    slope: float
    intercept: float
    r_squared: float


class Sums:
    """Running sums of a least-squares line, so that a point is added in constant time.

    They also sum the variance of the noise of the points, to say how sure the line is.
    """

    def __init__(self, x: Array, y: Array, variance: Array) -> None:
        self.n = x.size
        self.x, self.y = float(x.sum()), float(y.sum())
        self.xx, self.xy = float(x @ x), float(x @ y)
        self.variance = float(variance.sum())

    def add(self, x: float, y: float, variance: float) -> None:
        self.n += 1
        self.x += x
        self.y += y
        self.xx += x * x
        self.xy += x * y
        self.variance += variance

    def line(self) -> tuple[float, float]:
        """The slope and intercept."""
        sxx = self.xx - self.x * self.x / self.n
        slope = (self.xy - self.x * self.y / self.n) / sxx if sxx > 0 else 0.0
        return slope, (self.y - slope * self.x) / self.n

    def doubt(self, at: float) -> float:
        """The variance of the line's value at `at`."""
        mean = self.x / self.n
        sxx = self.xx - self.x * mean
        lever = (at - mean) ** 2 / sxx if sxx > 0 else 0.0
        return self.variance / self.n * (1 / self.n + lever)


def local_noise(y: Array) -> Array:
    """The standard deviation of the noise of `y` around each point.

    It comes from second differences, y[i-1] - 2 y[i] + y[i+1], which a straight or gently
    curving trend leaves at almost nothing; their variance is six times that of the noise. The
    median over NOISE_POINTS neighbours ignores a stray spike.
    """
    if y.size < NOISE_POINTS + 2:
        return np.full(y.size, spectrum.noise(y))
    second = np.abs(np.diff(y, 2))
    windows = np.lib.stride_tricks.sliding_window_view(second, NOISE_POINTS)
    noise = 1.4826 * np.median(windows, axis=1) / np.sqrt(6)
    before = (y.size - noise.size) // 2
    return np.pad(noise, (before, y.size - noise.size - before), mode="edge")


def fit_line(x: Array, y: Array) -> Line | None:
    """The least-squares line through the points, or None when they share one x."""
    dx = x - x.mean()
    sxx = float(dx @ dx)
    if x.size < 2 or sxx <= 0:
        return None
    dy = y - y.mean()
    slope = float(dx @ dy) / sxx
    intercept = float(y.mean() - slope * x.mean())
    total = float(dy @ dy)
    residual = y - (slope * x + intercept)
    r_squared = 1 - float(residual @ residual) / total if total > 0 else 1.0
    return Line(slope, intercept, r_squared)


def tauc_values(energy: Array, values: Array, exponent: float, *, scale: bool = True) -> Array:
    """(F h nu)^exponent, scaled so that the largest is 1; negative F counts as none."""
    plot = np.asarray((np.clip(values, 0, None) * energy) ** exponent, dtype=np.float64)
    top = float(np.max(plot))
    return plot / top if scale and top > 0 else plot


def steepest_point(energy: Array, values: Array, noise: Array) -> int | None:
    """The index of the start of the steepest part of the first rise of the plot.

    The slope is that of a line fitted over EDGE_SMOOTHING eV around each point of an even
    energy grid. The first rise runs from the foot of the edge to where the plot first reaches
    EDGE_CEILING of its top: an analyst draws the line through it, not through a later rise.
    Slopes are compared by how surely they are steep: each counts less SLOPE_SIGMAS times its
    uncertainty, which grows with the noise, so a noisy stretch does not win by a random bump.
    Where the plot is about as steep over a stretch, the start of that stretch is taken.
    """
    # At least half the gaps between the 20 or more points are as wide as their median, so the
    # grid has at least ten points.
    spacing = max(float(np.median(np.diff(energy))), (energy[-1] - energy[0]) / MAX_GRID_POINTS)
    grid = np.arange(energy[0], energy[-1] + spacing / 2, spacing)
    window = min(
        max(MIN_FIT_POINTS, round(EDGE_SMOOTHING / spacing)) // 2 * 2 + 1,
        grid.size // 2 * 2 - 1,
    )
    even = np.interp(grid, energy, values)
    # A straight line fitted around each point gives the slope; its centre is the smoothed value.
    calm = savgol_filter(even, window, 2)
    top = int(np.argmax(calm))
    rising = calm[: top + 1]
    if rising.size < MIN_FIT_POINTS or rising[top] <= 0:
        return None
    slopes = savgol_filter(even, window, 2, deriv=1, delta=spacing)[: top + 1]
    # The uncertainty of a slope fitted over a width W to points dE apart with noise s is
    # s sqrt(12 dE) / W^1.5.
    width = window * spacing
    gaps = np.interp(grid[: top + 1], energy, np.gradient(energy))
    doubt = np.interp(grid[: top + 1], energy, noise) * np.sqrt(12 * gaps) / width**1.5
    sure = slopes - SLOPE_SIGMAS * doubt
    searched = rising >= EDGE_FLOOR * rising[top]
    searched[int(np.argmax(rising >= EDGE_CEILING * rising[top])) + 1 :] = False
    candidates = np.where(searched, sure, -np.inf)
    steepest = float(candidates.max())
    if steepest <= 0:
        return None
    start = int(np.argmax(candidates >= (1 - STEEP_SHARE) * steepest))
    return int(np.argmin(np.abs(energy - grid[start])))


def find_edge(
    energy: Array, values: Array, smoothed: Array, noise: Array
) -> tuple[int, int] | None:
    """The first and last index of the straight part of the absorption edge.

    A line through the points within START_WIDTH eV of the steepest point (at least
    MIN_FIT_POINTS of them) takes in its neighbours, one at a time on the side that fits better.
    A side is judged by its next FIT_BLOCK points together: the line goes on while their mean
    distance from it is within FIT_SIGMAS times the uncertainty of that distance (the noise of
    the mean and the uncertainty of the line there), and never less than FIT_SLACK. A bend moves
    several points to the same side of the line, which noise does not, so a block sees a bend
    that a single noisy point would hide. The line is fitted again over all its points each
    time, so it cannot bend to follow a curve: it stops where the edge stops being straight.

    `values` are the measured points, whose noise is independent from one to the next, as the
    test of a block needs; `smoothed` is the same plot smoothed, where the steepest point is
    looked for; and `noise` is the noise of `values` at each point.
    """
    middle = steepest_point(energy, smoothed, noise)
    if middle is None:
        return None
    near = np.flatnonzero(np.abs(energy - energy[middle]) <= START_WIDTH / 2)
    first, last = int(near[0]), int(near[-1])
    if last - first + 1 < MIN_FIT_POINTS:
        first = max(0, min(middle - MIN_FIT_POINTS // 2, energy.size - MIN_FIT_POINTS))
        last = first + MIN_FIT_POINTS - 1
    variance = noise**2
    part = slice(first, last + 1)
    sums = Sums(energy[part], values[part], variance[part])
    while True:
        slope, intercept = sums.line()
        best: tuple[float, int] | None = None
        for side in (-1, 1):
            start = first - 1 if side < 0 else last + 1
            block = np.arange(start, start + side * FIT_BLOCK, side)
            block = block[(block >= 0) & (block < energy.size)]
            if block.size == 0:
                continue
            miss = abs(float(np.mean(values[block] - (slope * energy[block] + intercept))))
            # The noise of the block's mean, and the uncertainty of the line where it is.
            spread = np.sqrt(
                float(np.mean(variance[block])) / block.size
                + sums.doubt(float(np.mean(energy[block])))
            )
            score = miss / max(FIT_SLACK, FIT_SIGMAS * spread)
            if score <= 1 and (best is None or score < best[0]):
                best = (score, start)
        if best is None:
            return first, last
        index = best[1]
        sums.add(float(energy[index]), float(values[index]), float(variance[index]))
        if index < first:
            first = index
        else:
            last = index


def _fit(energy: Array, values: Array, first: int, last: int, automatic: bool) -> TaucFit | None:
    part = slice(first, last + 1)
    line = fit_line(energy[part], values[part])
    if line is None or line.slope <= 0:
        return None
    # A line found by itself must be a line: a few noise spikes can rise steeply too.
    if automatic and line.r_squared < MIN_R_SQUARED:
        return None
    band_gap = -line.intercept / line.slope
    # The edge must have been measured: the line meets zero inside the spectrum, below the line.
    # A spectrum without an edge (F the same everywhere still rises as E^2) meets it outside.
    if not energy[0] < band_gap < energy[last]:
        return None
    return TaucFit(
        low=float(energy[first]),
        high=float(energy[last]),
        points=last - first + 1,
        slope=line.slope,
        intercept=line.intercept,
        r_squared=line.r_squared,
        band_gap=band_gap,
        edge_wavelength=HC / band_gap,
        automatic=automatic,
    )


def baseline_below(energy: Array, values: Array, fit: TaucFit) -> TaucBaseline | None:
    """A line through the absorption below the edge, and where the Tauc line meets it.

    Below the band gap a pure semiconductor absorbs almost nothing. A modified one (doped, with
    a co-catalyst, defects) can absorb there, and the Tauc line then meets zero too low; the
    meeting point with this line is the corrected band gap.
    """
    high = fit.band_gap - BASELINE_GAP
    inside = (energy <= high) & (energy >= high - BASELINE_WIDTH)
    if int(inside.sum()) < MIN_BASELINE_POINTS:
        return None
    line = fit_line(energy[inside], values[inside])
    # Kept only under the Tauc line, and where there is something to correct.
    if (
        line is None
        or line.slope >= fit.slope
        or line.slope * fit.band_gap + line.intercept < MIN_BASELINE_LEVEL
    ):
        return None
    band_gap = (line.intercept - fit.intercept) / (fit.slope - line.slope)
    return TaucBaseline(
        low=float(energy[inside][0]),
        high=float(energy[inside][-1]),
        slope=line.slope,
        intercept=line.intercept,
        band_gap=band_gap,
    )


def tauc(energy: Array, values: Array, raw: Array, request: UvVisRequest) -> TaucResult:
    """The Tauc plot of the spectrum and the band gap read from it.

    `energy` runs from low to high; `values` is the smoothed absorbance or F(R) at each energy,
    and `raw` the same before smoothing, from which the noise is measured.
    """
    exponent = EXPONENTS[request.transition]
    scale = float(tauc_values(energy, values, exponent, scale=False).max())
    if scale <= 0:
        scale = 1.0
    plot = tauc_values(energy, values, exponent, scale=False) / scale
    # The line is fitted to the measured points; smoothing only shapes the plot that is drawn.
    measured = tauc_values(energy, raw, exponent, scale=False) / scale
    # The noise is measured with the sign kept: cutting the plot at zero would hide half of it,
    # and noise around zero would look like a steep edge.
    signed = np.sign(raw) * np.abs(raw * energy) ** exponent / scale
    noise = local_noise(signed)
    fit: TaucFit | None
    if request.fit_low is not None and request.fit_high is not None:
        chosen = np.flatnonzero((energy >= request.fit_low) & (energy <= request.fit_high))
        if chosen.size < MIN_RANGE_POINTS:
            raise UvVisError(
                f"Fewer than {MIN_RANGE_POINTS} points lie in the Tauc fit range. "
                "Widen it, or leave it empty to find it automatically."
            )
        fit = _fit(energy, measured, int(chosen[0]), int(chosen[-1]), automatic=False)
        if fit is None:
            raise UvVisError(
                "The line through the fit range does not rise to meet zero within the spectrum. "
                "Choose the straight, rising part of the absorption edge."
            )
    else:
        edge = find_edge(energy, measured, plot, noise)
        fit = None if edge is None else _fit(energy, measured, *edge, automatic=True)
        if fit is not None and edge is not None:
            rise = fit.slope * (fit.high - fit.low)
            if rise < MIN_RISE * float(np.median(noise[edge[0] : edge[1] + 1])):
                fit = None
    return TaucResult(
        transition=request.transition,
        exponent=exponent,
        energy=energy.tolist(),
        values=plot.tolist(),
        fit=fit,
        baseline=None if fit is None else baseline_below(energy, measured, fit),
    )


def beer_lambert(
    wavelength: Array, smoothed: Array, peaks: list[UvVisPeak], request: UvVisRequest
) -> BeerLambert | None:
    """The concentration c = A / (epsilon l), at the chosen wavelength or the tallest peak."""
    if request.epsilon is None:
        return None
    if request.concentration_wavelength is not None:
        at = request.concentration_wavelength
        if not wavelength[0] <= at <= wavelength[-1]:
            raise UvVisError("The wavelength for the concentration must lie within the spectrum.")
    elif peaks:
        at = max(peaks, key=lambda peak: peak.height).position
    else:
        at = float(wavelength[int(np.argmax(smoothed))])
    absorbance = float(np.interp(at, wavelength, smoothed))
    return BeerLambert(
        wavelength=at,
        absorbance=absorbance,
        epsilon=request.epsilon,
        path_length=request.path_length,
        concentration=absorbance / (request.epsilon * request.path_length),
    )


def analyze(request: UvVisRequest) -> UvVisResult:
    wavelength, intensity = spectrum.prepare(AXIS, request.wavelength, request.intensity)
    converted = to_values(intensity, request.y_kind)
    smoothed = spectrum.smooth(converted.values, request.smoothing_window)
    found = spectrum.find_peaks(
        wavelength,
        smoothed,
        floor=spectrum.detection_floor(converted.values),
        min_prominence=request.min_prominence,
        min_distance=request.min_distance,
    )
    tallest = max((peak.height for peak in found), default=0.0)
    peaks = [
        UvVisPeak(
            position=peak.position,
            energy=HC / peak.position,
            height=float(np.interp(peak.position, wavelength, smoothed)),
            relative_intensity=peak.height / tallest * 100 if tallest > 0 else 0.0,
            fwhm=peak.fwhm,
        )
        for peak in found
    ]
    reflectance = request.y_kind.startswith("reflectance")
    # From low to high energy, which is from long to short wavelengths.
    energy = HC / wavelength[::-1]
    return UvVisResult(
        y_kind=request.y_kind,
        quantity="kubelka_munk" if reflectance else "absorbance",
        wavelength=wavelength.tolist(),
        values=converted.values.tolist(),
        smoothed=smoothed.tolist(),
        clipped=converted.clipped,
        peaks=peaks,
        tauc=tauc(energy, smoothed[::-1], converted.values[::-1], request),
        # F(R) is not an absorbance, so it gives no concentration.
        beer_lambert=None if reflectance else beer_lambert(wavelength, smoothed, peaks, request),
    )
