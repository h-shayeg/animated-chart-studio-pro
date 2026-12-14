"""Thermal analysis of a heating ramp: thermogravimetry (TGA) and differential scanning
calorimetry (DSC).

TGA: the mass as a share of the start, its derivative (DTG = -dm/dT) after Savitzky-Golay
smoothing, and the steps where the mass changes, split where the DTG is lowest between them. Each
step has its extrapolated onset and end, where the tangent at its fastest point meets the levels
before and after (ISO 11358-1), and its loss; with the molar mass of the compound, the loss in
g/mol and the volatile species it fits.

DSC: the heat flow per gram, and its peaks in both directions, found in its slope, where a peak
shows as two lobes of opposite sign side by side and a step as one alone. Each peak is integrated
over a straight baseline between its ends and divided by the heating rate, which gives its
enthalpy in J/g; its onset and end come from tangents at its steepest flanks. A
glass transition is measured in a range the user gives: the tangent at its inflection against
the baselines before and after (onset and end), the half-step point (midpoint, ASTM E1356) and the
step in heat capacity.
"""

import numpy as np
from scipy.signal import find_peaks as scipy_find_peaks
from scipy.signal import peak_widths, savgol_filter

from chart_studio_api.schemas import (
    DscGlassTransition,
    DscPeak,
    DscResult,
    TgaResult,
    TgaStep,
    ThermalRequest,
    ThermalResult,
)
from chart_studio_api.services import ms, spectrum
from chart_studio_api.services.spectrum import Array


class ThermalError(spectrum.SpectrumError):
    """Raised when a TGA or DSC curve cannot be analysed."""


KELVIN = 273.15
LOWEST, HIGHEST = -300.0, 3000.0
MIN_POINTS = 20
SMOOTHING_ORDER = 2
MIN_WINDOW = 5

# TGA: a step runs out to where the DTG falls below this share of its peak (a logistic step keeps
# all but 0.25 % of its loss inside); DTG peaks lower than DTG_FLOOR (%/degree), or than
# NOISE_SIGMAS deviations of its noise, are not steps. The species a loss may be: up to
# MAX_MULTIPLE of one kind, within SPECIES_TOLERANCE g/mol or SPECIES_SHARE of the loss.
EDGE_SHARE = 0.005
DTG_FLOOR = 0.002
LOSSES = (5.0, 10.0, 50.0)
VOLATILES = (
    "H2O", "NH3", "CO", "CO2", "N2", "O2", "H2", "CH4", "C2H4", "HCl", "HF", "Cl2", "SO2",
    "SO3", "NO2", "HNO3", "CH3OH", "C2H5OH", "CH3COOH", "C6H6",
)  # fmt: skip
MAX_MULTIPLE = 6
NOISE_SIGMAS = 6.0
SPECIES_TOLERANCE = 0.8
SPECIES_SHARE = 0.03
MAX_SPECIES = 3

# DSC: slopes are taken over this many degrees. A peak shows in the slope as two lobes of opposite
# sign side by side (its rising and falling flanks); a step, such as a glass transition, as one
# alone. Lobes stand LOBE_SIGMAS noise deviations above the slope of the baseline; two pair when
# the gap between them is at most as wide as the wider of them. A peak runs out to where its
# lobes fall to LOBE_EDGE of their heights, and half as far again.
DSC_SLOPE_WINDOW = 1.5
LOBE_SIGMAS = 6.0
LOBE_EDGE = 0.02
# Slopes within a peak are taken over this fraction of its range (at least MIN_WINDOW points).
PEAK_WINDOW_SHARE = 20
# The top of a DTG peak is the vertex of a parabola through the points above this share of it:
# a wide step's DTG is flat on top, and noise moves its highest point.
TOP_SHARE = 0.8
# The baselines of a glass transition are fitted over this share of its range at each end, and
# its inflection is looked for in between.
TG_SHARE = 0.25


def spread(values: Array) -> float:
    """A standard deviation that peaks and steps do not move: 1.4826 times the median absolute
    deviation."""
    return 1.4826 * float(np.median(np.abs(values - np.median(values))))


def to_celsius(values: Array, unit: str) -> Array:
    return values - KELVIN if unit == "k" else values


def prepare(request: ThermalRequest) -> tuple[Array, Array]:
    """The temperatures (degrees Celsius, rising, each once: repeats are averaged) and the
    signal."""
    if len(request.temperature) != len(request.signal):
        raise ThermalError("The temperature and signal columns must have the same length.")
    t = np.asarray(request.temperature, dtype=np.float64)
    y = np.asarray(request.signal, dtype=np.float64)
    if not (np.isfinite(t).all() and np.isfinite(y).all()):
        raise ThermalError("The curve contains values that are not finite numbers.")
    t = to_celsius(t, request.temperature_unit)
    if t.min() < LOWEST or t.max() > HIGHEST:
        raise ThermalError(
            f"The temperatures must lie between {LOWEST:g} and {HIGHEST:g} degrees Celsius; "
            "if they are in kelvin, choose K."
        )
    unique, inverse = np.unique(t, return_inverse=True)
    if len(unique) < MIN_POINTS:
        raise ThermalError(f"The curve needs at least {MIN_POINTS} different temperatures.")
    merged = np.bincount(inverse, weights=y) / np.bincount(inverse)
    return unique, merged


def uniform(t: Array, y: Array) -> tuple[Array, Array]:
    """The curve on evenly spaced temperatures, as derivatives need."""
    step = float(np.median(np.diff(t)))
    count = min(round((t[-1] - t[0]) / step) + 1, 4 * len(t))
    grid = np.linspace(t[0], t[-1], max(count, MIN_POINTS))
    return grid, np.interp(grid, t, y)


def window(grid: Array, degrees: float) -> int:
    """An odd number of points that spans about `degrees`, at least MIN_WINDOW."""
    size = max(MIN_WINDOW, round(degrees / float(grid[1] - grid[0])))
    size = size if size % 2 else size + 1
    largest = len(grid) if len(grid) % 2 else len(grid) - 1
    return min(size, largest)


def smoothed(grid: Array, y: Array, degrees: float, derivative: int = 0) -> Array:
    size = window(grid, degrees)
    step = float(grid[1] - grid[0])
    return np.asarray(
        savgol_filter(y, size, min(SMOOTHING_ORDER, size - 1), deriv=derivative, delta=step),
        dtype=np.float64,
    )


def crossing(grid: Array, y: Array, level: float) -> float | None:
    """The first temperature where `y` falls to `level`, between points."""
    below = np.flatnonzero(y <= level)
    if len(below) == 0:
        return None
    index = int(below[0])
    if index == 0:
        return float(grid[0])
    x0, x1, y0, y1 = grid[index - 1], grid[index], y[index - 1], y[index]
    return float(x0 + (level - y0) * (x1 - x0) / (y1 - y0)) if y1 != y0 else float(x1)


def regions(signal: Array, peaks: list[int], edge: Array) -> list[tuple[int, int, int, int]]:
    """The range of each peak of `signal` (positive at its top): out to where it falls below its
    edge, and never past the lowest point between it and the next peak; then the outer limits,
    those lowest points (or the ends of the data)."""
    order = sorted(peaks)
    found: list[tuple[int, int, int, int]] = []
    for rank, top in enumerate(order):
        low = 0 if rank == 0 else order[rank - 1] + int(np.argmin(signal[order[rank - 1] : top]))
        high = (
            len(signal) - 1
            if rank == len(order) - 1
            else top + int(np.argmin(signal[top : order[rank + 1]]))
        )
        start = top
        while start > low and signal[start] > edge[rank]:
            start -= 1
        end = top
        while end < high and signal[end] > edge[rank]:
            end += 1
        found.append((start, end, low, high))
    return found


# TGA -------------------------------------------------------------------------------------------


def top_of(grid: Array, values: Array, index: int) -> float:
    """Where a peak of `values` at `index` really has its top."""
    height = float(values[index])
    sign = 1.0 if height >= 0 else -1.0
    low = index
    while low > 0 and sign * values[low - 1] >= TOP_SHARE * abs(height):
        low -= 1
    high = index
    while high < len(values) - 1 and sign * values[high + 1] >= TOP_SHARE * abs(height):
        high += 1
    if high - low < 2:
        return float(grid[index])
    curve = np.polyfit(grid[low : high + 1], values[low : high + 1], 2)
    if curve[0] == 0:
        return float(grid[index])
    vertex = -curve[1] / (2 * curve[0])
    return float(np.clip(vertex, grid[low], grid[high]))


def molar_masses() -> list[tuple[str, float]]:
    return [
        (formula, sum(ms.average(s) * n for s, n in ms.parse_formula(formula).items()))
        for formula in VOLATILES
    ]


def species_for(molar_loss: float) -> list[str]:
    """Volatile species, n of one kind, whose molar mass fits a loss in g/mol."""
    tolerance = max(SPECIES_TOLERANCE, SPECIES_SHARE * molar_loss)
    fits: list[tuple[float, int, str]] = []
    for formula, mass in molar_masses():
        for count in range(1, MAX_MULTIPLE + 1):
            error = abs(count * mass - molar_loss)
            if error <= tolerance:
                fits.append((error, count, formula if count == 1 else f"{count} {formula}"))
    fits.sort(key=lambda item: (item[0], item[1]))
    return [name for _, _, name in fits[:MAX_SPECIES]]


def tga(t: Array, y: Array, request: ThermalRequest) -> TgaResult:
    initial_mg: float | None = None
    if request.mass_unit == "mg":
        initial_mg = float(np.median(y[: max(3, len(y) // 200)]))
        if initial_mg <= 0:
            raise ThermalError("The starting mass must be above zero.")
        mass = y / initial_mg * 100
    else:
        mass = y.copy()
    grid, raw = uniform(t, mass)
    level = smoothed(grid, raw, request.smoothing)
    dtg = -smoothed(grid, raw, request.smoothing, derivative=1)
    # Most of a TGA curve is plateaus: the spread of the DTG there is its noise. (The jumps
    # between points, which spectra use, say nothing once the DTG is smoothed.)
    floor = max(NOISE_SIGMAS * spread(dtg), DTG_FLOOR)
    tops: list[int] = []
    for sign in (1, -1):
        found, _ = scipy_find_peaks(sign * dtg, height=floor, prominence=floor)
        tops.extend(int(i) for i in found)
    tops.sort()
    magnitude = np.abs(dtg)
    steps: list[TgaStep] = []
    if tops:
        edges = np.array([EDGE_SHARE * magnitude[top] for top in tops])
        for top, (start, end, low, high) in zip(tops, regions(magnitude, tops, edges), strict=True):
            # The loss runs from plateau to plateau: from where the DTG is lowest before the step
            # (or the start) to where it is lowest after it (or the end), so the tails that the
            # noise hides are counted, and with any smaller changes left out the losses and the
            # residue add up to the whole.
            before, after = float(level[low]), float(level[high])
            loss = before - after
            if abs(loss) < request.min_step or np.sign(loss) != np.sign(dtg[top]):
                continue
            peak_t = top_of(grid, dtg, top)
            slope = -float(np.interp(peak_t, grid, dtg))
            peak_mass = float(np.interp(peak_t, grid, level))
            onset = peak_t + (before - peak_mass) / slope
            endset = peak_t + (after - peak_mass) / slope
            molar = loss / 100 * request.molar_mass if request.molar_mass else None
            steps.append(
                TgaStep(
                    start=float(grid[start]),
                    end=float(grid[end]),
                    onset=float(np.clip(onset, grid[start], peak_t)),
                    endset=float(np.clip(endset, peak_t, grid[end])),
                    peak=peak_t,
                    rate=-slope,
                    loss=loss,
                    loss_mg=loss / 100 * initial_mg if initial_mg is not None else None,
                    molar_loss=molar,
                    species=species_for(molar) if molar and molar > 0 else [],
                )
            )
    first = float(level[0])
    residue = float(level[-1])
    marks = [crossing(grid, level, first - share) for share in LOSSES]
    return TgaResult(
        mass=mass.tolist(),
        dtg=np.interp(t, grid, dtg).tolist(),
        initial_mass_mg=initial_mg,
        residue=residue,
        residue_mg=residue / 100 * initial_mg if initial_mg is not None else None,
        residue_molar=residue / 100 * request.molar_mass if request.molar_mass else None,
        t5=marks[0],
        t10=marks[1],
        t50=marks[2],
        steps=steps,
        smoothing=request.smoothing,
        min_step=request.min_step,
        molar_mass=request.molar_mass,
    )


# DSC -------------------------------------------------------------------------------------------


def tangent_meets(grid: Array, curve: Array, slope: Array, index: int) -> float:
    """Where the tangent to `curve` at `index` reaches zero."""
    if slope[index] == 0:
        return float(grid[index])
    return float(grid[index] - curve[index] / slope[index])


def measure_peak(
    grid: Array, endo: Array, span: tuple[int, int], beta: float, sign: float
) -> tuple[float, float, float, float, float, float, float] | None:
    """The onset, peak, endset, height (W/g) and enthalpy (J/g) of a peak pointing `sign` (1
    endothermic, -1 exothermic), with its baseline's ends; None when it has no width."""
    start, end = span
    if end - start < 2:
        return None
    line = np.interp(grid[start : end + 1], [grid[start], grid[end]], [endo[start], endo[end]])
    above = endo[start : end + 1] - line
    points = grid[start : end + 1]
    # Slopes over a window that suits this peak: a sharp melting edge would be rounded off by one
    # that suits a broad peak.
    size = max(MIN_WINDOW, (end - start) // PEAK_WINDOW_SHARE)
    size = min(size if size % 2 else size + 1, len(above) if len(above) % 2 else len(above) - 1)
    order = min(SMOOTHING_ORDER, size - 1)
    step = float(points[1] - points[0])
    slope_above = np.asarray(
        savgol_filter(above, size, order, deriv=1, delta=step), dtype=np.float64
    )
    top = int(np.argmax(sign * above))
    enthalpy = float(np.sum((above[1:] + above[:-1]) / 2 * np.diff(points))) / beta
    lead = int(np.argmax(sign * slope_above[: top + 1])) if top > 0 else 0
    trail = top + int(np.argmin(sign * slope_above[top:])) if top < len(above) - 1 else top
    onset = tangent_meets(points, above, slope_above, lead)
    endset = tangent_meets(points, above, slope_above, trail)
    peak = spectrum.refine(points, sign * above, top)
    return (
        float(np.clip(onset, points[0], peak)),
        float(peak),
        float(np.clip(endset, peak, points[-1])),
        float(above[top]),
        enthalpy,
        float(endo[start]),
        float(endo[end]),
    )


def glass_transition(
    grid: Array, endo: Array, slopes: Array, low: float, high: float, beta: float, sign: float
) -> DscGlassTransition:
    inside = np.flatnonzero((grid >= low) & (grid <= high))
    if len(inside) < 3 * MIN_WINDOW:
        raise ThermalError("The glass transition range holds too few points: widen it.")
    span = high - low
    before = inside[grid[inside] <= low + TG_SHARE * span]
    after = inside[grid[inside] >= high - TG_SHARE * span]
    middle = inside[
        (grid[inside] > low + TG_SHARE * span) & (grid[inside] < high - TG_SHARE * span)
    ]
    if len(before) < 2 or len(after) < 2 or len(middle) < 1:
        raise ThermalError("The glass transition range holds too few points: widen it.")
    pre = np.polyfit(grid[before], endo[before], 1)
    post = np.polyfit(grid[after], endo[after], 1)
    steepest = int(middle[np.argmax(np.abs(slopes[middle]))])
    slope = float(slopes[steepest])
    point = float(endo[steepest])

    def meet(line: Array) -> float:
        if slope == line[0]:
            return float(grid[steepest])
        return float((line[1] - point + slope * grid[steepest]) / (slope - line[0]))

    half = endo[inside] - (np.polyval(pre, grid[inside]) + np.polyval(post, grid[inside])) / 2
    turns = np.flatnonzero(np.sign(half[:-1]) != np.sign(half[1:]))
    if len(turns) == 0:
        raise ThermalError("No step in heat flow lies in the glass transition range.")
    # The crossing nearest the steepest point is the midpoint.
    at = int(turns[np.argmin(np.abs(inside[turns] - steepest))])
    x0, x1 = grid[inside[at]], grid[inside[at + 1]]
    midpoint = float(x0 - half[at] * (x1 - x0) / (half[at + 1] - half[at]))
    step = float(np.polyval(post, midpoint) - np.polyval(pre, midpoint))
    return DscGlassTransition(
        onset=float(np.clip(meet(pre), low, high)),
        midpoint=midpoint,
        endset=float(np.clip(meet(post), low, high)),
        delta_cp=step / beta,
        before_slope=float(sign * pre[0]),
        before_intercept=float(sign * pre[1]),
        after_slope=float(sign * post[0]),
        after_intercept=float(sign * post[1]),
    )


def lobe_pairs(slopes: Array) -> list[tuple[tuple[int, int], float]]:
    """The ranges of the peaks of a heat flow (endothermic upwards) from its slope, with their
    direction: 1 for an endothermic peak (a rising lobe, then a falling one), -1 for an
    exothermic one."""
    level = slopes - float(np.median(slopes))
    threshold = max(LOBE_SIGMAS * spread(level), 1e-9)
    lobes: list[tuple[int, float, float, float]] = []
    for sign in (1.0, -1.0):
        # Noise makes small summits on a lobe: each must stand out by the threshold.
        found, _ = scipy_find_peaks(sign * level, height=threshold, prominence=threshold)
        if len(found) == 0:
            continue
        _, _, lefts, rights = peak_widths(sign * level, found, rel_height=0.5)
        for index, left, right in zip(found, lefts, rights, strict=True):
            lobes.append((int(index), sign, float(left), float(right)))
    lobes.sort()
    # Summits of one lobe that are left overlap at half height: the highest stands for them.
    merged: list[tuple[int, float, float, float]] = []
    for lobe in lobes:
        if merged and merged[-1][1] == lobe[1] and lobe[2] <= merged[-1][3]:
            previous = merged[-1]
            higher = lobe[1] * level[previous[0]] >= lobe[1] * level[lobe[0]]
            keep = previous if higher else lobe
            merged[-1] = (keep[0], keep[1], min(previous[2], lobe[2]), max(previous[3], lobe[3]))
        else:
            merged.append(lobe)
    lobes = merged
    pairs: list[tuple[tuple[int, int], float]] = []
    rank = 0
    while rank < len(lobes) - 1:
        here, there = lobes[rank], lobes[rank + 1]
        widest = max(here[3] - here[2], there[3] - there[2])
        if here[1] != there[1] and there[2] - here[3] <= widest:
            first = walk(level, here[0], here[1], -1)
            last = walk(level, there[0], there[1], 1)
            # The walk stops where the flank sinks into the noise; the peak's tails go on, and a
            # straight baseline set on them would cut its area (by 2 % at three widths).
            first = max(0, first - (here[0] - first) // 2)
            last = min(len(level) - 1, last + (last - there[0]) // 2)
            pairs.append(((first, last), here[1]))
            rank += 2
        else:
            rank += 1
    # Neighbouring peaks share no point: each ends where the next begins.
    for index in range(len(pairs) - 1):
        (first, last), direction = pairs[index]
        (following, end), other = pairs[index + 1]
        if last > following:
            middle = (last + following) // 2
            pairs[index] = ((first, middle), direction)
            pairs[index + 1] = ((middle, end), other)
    return pairs


def walk(level: Array, index: int, sign: float, step: int) -> int:
    """From the top of a lobe out to where it falls to LOBE_EDGE of its height."""
    edge = LOBE_EDGE * sign * level[index]
    while 0 < index < len(level) - 1 and sign * level[index] > edge:
        index += step
    return index


def dsc(t: Array, y: Array, request: ThermalRequest) -> DscResult:
    if request.heat_flow_unit == "mw":
        if request.sample_mass is None:
            raise ThermalError("A heat flow in mW needs the sample's mass in mg.")
        flow = y / request.sample_mass
    else:
        flow = y.copy()
    # Endothermic upwards, whatever the instrument's convention.
    sign = 1.0 if request.endo == "up" else -1.0
    grid, endo = uniform(t, sign * flow)
    slopes = smoothed(grid, endo, DSC_SLOPE_WINDOW, derivative=1)
    beta = request.heating_rate / 60
    low = high = None
    if request.tg_start is not None and request.tg_end is not None:
        low, high = sorted(
            float(v)
            for v in to_celsius(
                np.array([request.tg_start, request.tg_end]), request.temperature_unit
            )
        )
    peaks: list[DscPeak] = []
    for (first, last), direction in lobe_pairs(slopes):
        apex = first + int(np.argmax(direction * endo[first : last + 1]))
        if low is not None and high is not None and low <= grid[apex] <= high:
            continue
        measured = measure_peak(grid, endo, (first, last), beta, direction)
        if measured is None:
            continue
        onset, peak, endset, height, enthalpy, before, after = measured
        if abs(enthalpy) < request.min_enthalpy or enthalpy * direction <= 0:
            continue
        peaks.append(
            DscPeak(
                kind="endo" if direction > 0 else "exo",
                start=float(grid[first]),
                end=float(grid[last]),
                onset=onset,
                peak=peak,
                endset=endset,
                height=height,
                enthalpy=enthalpy,
                baseline_start=sign * before,
                baseline_end=sign * after,
            )
        )
    peaks.sort(key=lambda p: p.peak)
    transition = (
        glass_transition(grid, endo, slopes, low, high, beta, sign)
        if low is not None and high is not None
        else None
    )
    melting = [p for p in peaks if p.kind == "endo"]
    melting_enthalpy = sum(p.enthalpy for p in melting) if melting else None
    cold = None
    crystallinity = None
    if melting:
        main = max(melting, key=lambda p: p.enthalpy)
        earlier = [p.enthalpy for p in peaks if p.kind == "exo" and p.peak < main.peak]
        cold = sum(earlier) if earlier else None
        if request.reference_enthalpy and melting_enthalpy is not None:
            net = melting_enthalpy + (cold or 0.0)
            crystallinity = 100 * net / request.reference_enthalpy
    return DscResult(
        heat_flow=flow.tolist(),
        peaks=peaks,
        glass_transition=transition,
        melting_enthalpy=melting_enthalpy,
        cold_crystallization_enthalpy=cold,
        crystallinity=crystallinity,
        heating_rate=request.heating_rate,
        sample_mass=request.sample_mass,
        endo=request.endo,
        reference_enthalpy=request.reference_enthalpy,
        min_enthalpy=request.min_enthalpy,
    )


def analyze(request: ThermalRequest) -> ThermalResult:
    t, y = prepare(request)
    if request.mode == "tga":
        return ThermalResult(
            temperature=t.tolist(),
            mode="tga",
            temperature_unit=request.temperature_unit,
            tga=tga(t, y, request),
            dsc=None,
        )
    if (request.tg_start is None) != (request.tg_end is None):
        raise ThermalError("A glass transition range needs both its ends.")
    return ThermalResult(
        temperature=t.tolist(),
        mode="dsc",
        temperature_unit=request.temperature_unit,
        tga=None,
        dsc=dsc(t, y, request),
    )
