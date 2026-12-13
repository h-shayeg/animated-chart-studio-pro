"""Nuclear magnetic resonance (NMR): referencing, signals and their multiplets, integrals, and the
signals of the solvent, as a chemist reads a 1D spectrum.

The spectrum comes processed by the instrument's software (Fourier transformed and phased). Its
baseline is taken away (arPLS) and its lines are found above the noise. The axis is referenced by
moving the residual signal of the solvent, or the standard at 0 ppm, to its place (Fulmer et al.,
Organometallics 29 (2010) 2176).

Lines closer than the largest coupling belong to one signal. A first-order multiplet is read by
peeling its couplings off one at a time, smallest first: the first two lines of such a multiplet
are always one smallest coupling apart (Hoye et al., J. Org. Chem. 59 (1994) 4096). Each peel
halves the pattern; what is left when one line remains is the list of couplings, and the pattern
they make must match the lines found, or the signal is reported as "m".

Integrals are counted against one signal: a typed one with its number of nuclei, or the smallest
signal of the sample taken as 1, 2 or 3. With the concentration of an internal standard, each
signal also gets the concentration of its nuclei.
"""

import math
from dataclasses import dataclass

import numpy as np
from scipy.optimize import nnls

from chart_studio_api.schemas import NmrLine, NmrRequest, NmrResult, NmrSignal, NmrSignalKind
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array


class NmrError(spectrum.SpectrumError):
    """Raised when an NMR spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="shift",
    data="spectrum",
    low=-300_000,
    high=300_000,
    out_of_range="The shifts must lie between -300 000 and 300 000 (ppm or Hz).",
    error=NmrError,
)
# After any change from Hz, shifts beyond this (ppm) are surely in Hz.
MAX_PPM = 1000.0

# The baseline is stiff over about this much of the axis (ppm): far wider than a multiplet.
BASELINE_SCALE = {"1h": 0.5, "13c": 5.0, "19f": 5.0, "31p": 5.0}
# Two lines are at least this far apart (Hz); a line narrower than this share of the usual one is
# noise.
MIN_LINE_GAP = 0.2
NARROW_SHARE = 0.4
# An integration range runs this many line widths (of the usual line, or the signal's widest)
# beyond the outermost lines, and at least MIN_PAD Hz: about 96 % of a Lorentzian line's area.
PAD_WIDTHS = 8.0
MIN_PAD = 2.0
# A single line this many times wider than the usual line, and wider than BROAD_MIN Hz, is broad.
BROAD_FACTOR = 2.5
BROAD_MIN = 2.0

# Reading a multiplet: positions agree within this many Hz (or two points). The amplitudes of its
# lines, scaled so that they sum to 2^m for m couplings, must lie this close to whole numbers (or
# this share of them).
POSITION_TOLERANCE = 0.35
WHOLE_LINE = 0.35
WHOLE_LINE_SHARE = 0.08
# Mirror-image lines of a multiplet may differ in height by this factor (the roof effect).
MAX_ROOF = 3.0
MAX_LINES = 32
MAX_COUPLINGS = 6
# Couplings closer than this share of their size (or POSITION_TOLERANCE) are the same.
SAME_COUPLING = 0.06
LETTERS = {1: "d", 2: "t", 3: "q", 4: "quint", 5: "sext", 6: "sept"}

# Referencing: the reference signal is looked for this far (ppm) from where it belongs; its lines
# lie within its spread plus REFERENCE_SLACK Hz, and are at least REFERENCE_SHARE of the tallest.
REFERENCE_SEARCH = {"1h": 0.25, "13c": 2.5, "19f": 2.5, "31p": 2.5}
REFERENCE_SLACK = 3.0
REFERENCE_SHARE = 0.1
REFERENCE_FLOORS = 2.0
# A signal is the solvent's when its centre lies within the solvent signal's spread plus this
# (ppm); the water and the standard must also be single lines.
SOLVENT_WINDOW = {"1h": 0.03, "13c": 0.1, "19f": 0.1, "31p": 0.1}
WATER_WINDOW = 0.08
# 13C satellites of a 1H signal: about 0.55 % of it each, J(CH) / 2 to either side.
SATELLITE_SHARE = 0.015
SATELLITE_DISTANCE = (55.0, 130.0)
SATELLITE_MATCH = 3.0
# The smallest signal is tried as this many nuclei; every signal must then lie this close to a
# whole number (or this share of it).
AUTO_COUNTS = (1, 2, 3)
WHOLE_TOLERANCE = 0.15
WHOLE_SHARE = 0.06


@dataclass(frozen=True)
class SolventSignal:
    shift: float
    # Half the width of its multiplet (Hz): couplings to deuterium.
    spread: float = 0.0


@dataclass(frozen=True)
class Solvent:
    label: str
    # The residual 1H signal and the 13C signal that reference the axis, then any other 13C one.
    proton: SolventSignal
    water: float
    carbon: tuple[SolventSignal, ...] = ()


# Fulmer et al. (2010), Table 1 and 2: residual solvent signals and water, at 298 K.
SOLVENTS = {
    "cdcl3": Solvent("CDCl3", SolventSignal(7.26), 1.56, (SolventSignal(77.16, 32.0),)),
    "acetone-d6": Solvent(
        "acetone-d6",
        SolventSignal(2.05, 4.4),
        2.84,
        (SolventSignal(29.84, 58.2), SolventSignal(206.26)),
    ),
    "dmso-d6": Solvent("DMSO-d6", SolventSignal(2.50, 3.8), 3.33, (SolventSignal(39.52, 63.0),)),
    "c6d6": Solvent("C6D6", SolventSignal(7.16), 0.40, (SolventSignal(128.06, 24.3),)),
    "cd3cn": Solvent(
        "CD3CN", SolventSignal(1.94, 5.0), 2.13, (SolventSignal(1.32, 63.0), SolventSignal(118.26))
    ),
    "cd3od": Solvent("CD3OD", SolventSignal(3.31, 3.4), 4.87, (SolventSignal(49.00, 64.2),)),
    # HDO is both the residual signal and the water.
    "d2o": Solvent("D2O", SolventSignal(4.79), 4.79),
    "cd2cl2": Solvent("CD2Cl2", SolventSignal(5.32, 1.0), 1.52, (SolventSignal(53.84, 54.4),)),
}

# The spectrum is returned with shifts to 1e-7 ppm (far below a line's width) and intensities to
# six figures of the largest.
SHIFT_DECIMALS = 7
SIGNIFICANT_FIGURES = 6

SYMBOLS = {"1h": "H", "13c": "C", "19f": "F", "31p": "P"}
LABELS = {
    "1h": "\N{SUPERSCRIPT ONE}H",
    "13c": "\N{SUPERSCRIPT ONE}\N{SUPERSCRIPT THREE}C",
    "19f": "\N{SUPERSCRIPT ONE}\N{SUPERSCRIPT NINE}F",
    "31p": "\N{SUPERSCRIPT THREE}\N{SUPERSCRIPT ONE}P",
}
# Shifts are reported to this many decimals, and whether the number of nuclei is.
DECIMALS = {"1h": 2, "13c": 1, "19f": 2, "31p": 1}
COUNTED = {"1h": True, "13c": False, "19f": True, "31p": False}


@dataclass(frozen=True)
class Multiplet:
    name: str
    # Hz, largest first, one per letter.
    couplings: list[float]
    # Hz, the middle of the pattern.
    centre: float


@dataclass
class Group:
    """Lines that belong to one signal, as indexes into the list of lines."""

    members: list[int]
    start: int = 0
    end: int = 0
    multiplet: Multiplet | None = None
    kind: NmrSignalKind = "sample"
    integral: float = 0.0


def baseline_of(x: Array, y: Array, nucleus: str) -> Array:
    """The arPLS baseline, stiff over BASELINE_SCALE ppm."""
    return spectrum.arpls_baseline(x, y, 4 * math.log10(BASELINE_SCALE[nucleus]))


def symmetric(positions: Array, tolerance: float) -> bool:
    centre = (positions[0] + positions[-1]) / 2
    return bool(np.all(np.abs(positions + positions[::-1] - 2 * centre) <= 2 * tolerance))


def peel(positions: list[float], weights: list[int], tolerance: float) -> list[float] | None:
    """The couplings of a first-order multiplet whose lines (Hz, rising) carry these whole-number
    weights, smallest first; None when the lines are no such multiplet.

    Each round takes away the coupling between the first two lines: every remaining line pairs
    with one that coupling higher, which loses as much weight; the pairs' middles carry the
    pattern on (Hoye et al., 1994)."""
    couplings: list[float] = []
    while len(positions) > 1:
        if len(couplings) == MAX_COUPLINGS:
            return None
        coupling = positions[1] - positions[0]
        left = list(weights)
        kept_positions: list[float] = []
        kept_weights: list[int] = []
        gaps: list[float] = []
        for index, position in enumerate(positions):
            weight = left[index]
            if weight == 0:
                continue
            if weight < 0:
                return None
            target = position + coupling
            partner = min(
                range(index + 1, len(positions)),
                key=lambda other: abs(positions[other] - target),
                default=None,
            )
            if partner is None or abs(positions[partner] - target) > tolerance:
                return None
            gap = positions[partner] - position
            gaps.append(gap)
            left[partner] -= weight
            kept_positions.append(position + gap / 2)
            kept_weights.append(weight)
        positions, weights = kept_positions, kept_weights
        couplings.append(float(np.mean(gaps)))
    return couplings


def amplitudes(positions: Array, heights: Array, half_width: float) -> Array:
    """The heights the lines would have alone: overlapping Lorentzians of the usual width add up,
    which lifts lines with close neighbours."""
    distances = (positions[:, None] - positions[None, :]) / half_width
    overlap = 1 / (1 + distances**2)
    found, _ = nnls(overlap, heights)
    return np.asarray(found, dtype=np.float64)


def pattern(couplings: list[float], tolerance: float) -> tuple[Array, Array]:
    """The lines of a first-order multiplet with these couplings, centred on 0: positions and
    binomial weights, with lines closer than `tolerance` joined."""
    lines = [(0.0, 1.0)]
    for coupling in couplings:
        lines = [(p + side * coupling / 2, w / 2) for p, w in lines for side in (-1, 1)]
    lines.sort()
    positions: list[float] = []
    weights: list[float] = []
    for position, weight in lines:
        if positions and position - positions[-1] <= tolerance:
            total = weights[-1] + weight
            positions[-1] = (positions[-1] * weights[-1] + position * weight) / total
            weights[-1] = total
        else:
            positions.append(position)
            weights.append(weight)
    return np.array(positions), np.array(weights)


def name_of(couplings: list[float], tolerance: float) -> tuple[str, list[float]] | None:
    """The multiplicity ("dt") and its couplings, largest first; None for a pattern with no
    usual name."""
    ordered = sorted(couplings, reverse=True)
    groups: list[list[float]] = []
    for coupling in ordered:
        if groups and abs(groups[-1][0] - coupling) <= max(tolerance, SAME_COUPLING * coupling):
            groups[-1].append(coupling)
        else:
            groups.append([coupling])
    counts = [len(group) for group in groups]
    if len(groups) == 1:
        return LETTERS[counts[0]], [float(np.mean(groups[0]))]
    if len(groups) > 4 or any(count > 3 for count in counts):
        return None
    return "".join(LETTERS[count] for count in counts), [float(np.mean(g)) for g in groups]


def multiplet(
    positions: Array, heights: Array, tolerance: float, half_width: float
) -> Multiplet | None:
    """The first-order multiplet these lines (Hz, rising) make, or None."""
    count = len(positions)
    centre = float((positions[0] + positions[-1]) / 2)
    if count == 1:
        return Multiplet("s", [], centre)
    if count > MAX_LINES or not symmetric(positions, tolerance):
        return None
    mirror = heights[::-1]
    if np.any(heights > MAX_ROOF * mirror) or np.any(mirror > MAX_ROOF * heights):
        return None
    alone = amplitudes(positions, heights, half_width)
    if np.any(alone <= 0):
        return None
    # The roof effect leans a multiplet towards its partner; averaging mirror lines undoes it.
    weights = (alone + alone[::-1]) / 2
    # m couplings make at most 2^m lines, of whole-number weights summing to 2^m.
    for couplings_count in range(math.ceil(math.log2(count)), min(count - 1, MAX_COUPLINGS) + 1):
        scaled = weights / weights.sum() * 2**couplings_count
        whole_weights = np.rint(scaled)
        if np.any(whole_weights < 1) or np.any(
            np.abs(scaled - whole_weights) > np.maximum(WHOLE_LINE, WHOLE_LINE_SHARE * scaled)
        ):
            continue
        couplings = peel(positions.tolist(), [int(w) for w in whole_weights], tolerance)
        if couplings is None or len(couplings) != couplings_count:
            continue
        expected, _ = pattern(couplings, tolerance)
        if len(expected) != count or np.any(
            np.abs(expected - (positions - centre)) > 2 * tolerance
        ):
            continue
        named = name_of(couplings, tolerance)
        if named is not None:
            return Multiplet(named[0], named[1], centre)
    return None


def reference_centre(
    x_lines: Array,
    heights: Array,
    expected: float,
    spread_ppm: float,
    search: float,
    slack: float,
    floor: float,
) -> float | None:
    """The centre of the reference signal near `expected` (ppm).

    The line nearest to where the signal belongs anchors it: the tallest line nearby can be the
    sample's, and a residual solvent signal is often small; it must still stand REFERENCE_FLOORS
    times above the noise floor. The anchor may be an outer line of the solvent's multiplet, so
    its lines are first gathered over twice the spread, then again around their centre."""
    near = np.flatnonzero(
        (np.abs(x_lines - expected) <= search) & (heights >= REFERENCE_FLOORS * floor)
    )
    if len(near) == 0:
        return None
    anchor = float(x_lines[near[np.argmin(np.abs(x_lines[near] - expected))]])
    members = np.flatnonzero(np.abs(x_lines - anchor) <= 2 * spread_ppm + slack)
    top = float(heights[members].max())
    centre = anchor
    for middle, width in ((anchor, 2 * spread_ppm + slack), (None, spread_ppm + slack)):
        around = centre if middle is None else middle
        members = np.flatnonzero(
            (np.abs(x_lines - around) <= width) & (heights >= REFERENCE_SHARE * top)
        )
        # The middle of the outermost lines: sampled heights of equal lines differ.
        centre = float((x_lines[members].min() + x_lines[members].max()) / 2)
    return centre


def group_lines(positions_hz: Array, max_coupling: float) -> list[list[int]]:
    """Lines (rising, Hz) chained by gaps no larger than `max_coupling`."""
    groups: list[list[int]] = [[0]]
    for index in range(1, len(positions_hz)):
        if positions_hz[index] - positions_hz[index - 1] <= max_coupling:
            groups[-1].append(index)
        else:
            groups.append([index])
    return groups


def integrate(x: Array, y: Array, start: int, end: int) -> float:
    piece_x = x[start : end + 1]
    piece_y = y[start : end + 1]
    return float(np.sum((piece_y[1:] + piece_y[:-1]) / 2 * np.diff(piece_x)))


def solvent_kind(
    request: NmrRequest, centre: float, single: bool, frequency: float
) -> NmrSignalKind:
    """What a signal centred at `centre` (ppm) is, from where it lies."""
    solvent = SOLVENTS.get(request.solvent)
    window = SOLVENT_WINDOW[request.nucleus]
    if solvent is not None and request.nucleus in ("1h", "13c"):
        signals = (solvent.proton,) if request.nucleus == "1h" else solvent.carbon
        for signal in signals:
            if abs(centre - signal.shift) <= signal.spread / frequency + window:
                return "solvent"
        if request.nucleus == "1h" and single and abs(centre - solvent.water) <= WATER_WINDOW:
            return "water"
    if single and abs(centre) <= window:
        return "standard"
    return "sample"


def mark_satellites(groups: list[Group], centres: Array, frequency: float) -> None:
    """Mark pairs of small signals that stand J(CH) / 2 to either side of a large one."""
    for parent in groups:
        if parent.kind != "sample":
            continue
        small = [
            index
            for index, group in enumerate(groups)
            if group.kind == "sample"
            and group is not parent
            and group.integral <= SATELLITE_SHARE * parent.integral
        ]
        centre = centres[groups.index(parent)]
        for one in small:
            distance = (centres[one] - centre) * frequency
            if not SATELLITE_DISTANCE[0] <= abs(distance) <= SATELLITE_DISTANCE[1]:
                continue
            for other in small:
                mirror = (centres[other] - centre) * frequency
                if (
                    other != one
                    and abs(mirror + distance) <= SATELLITE_MATCH
                    and 0.5 <= groups[other].integral / groups[one].integral <= 2
                ):
                    groups[one].kind = groups[other].kind = "satellite"


def whole(values: list[float]) -> bool:
    return all(
        abs(value - round(value)) <= max(WHOLE_TOLERANCE, WHOLE_SHARE * value) for value in values
    )


def format_shift(value: float, decimals: int) -> str:
    text = f"{value:.{decimals}f}"
    return "0." + "0" * decimals if text.strip("-0.") == "" else text


def data_line(request: NmrRequest, signals: list[NmrSignal]) -> str:
    """The signals as a journal reports them, highest shift first."""
    nucleus = request.nucleus
    decimals = DECIMALS[nucleus]
    symbol = SYMBOLS[nucleus]
    solvent = SOLVENTS.get(request.solvent)
    conditions = f"{round(request.frequency)} MHz" + (f", {solvent.label}" if solvent else "")
    items: list[str] = []
    for signal in signals:
        if signal.kind != "sample":
            continue
        if COUNTED[nucleus] and (signal.rounded is None or signal.rounded < 1):
            continue
        details: list[str] = []
        if signal.multiplicity == "m":
            where = (
                f"{format_shift(signal.high, decimals)}\N{EN DASH}"
                f"{format_shift(signal.low, decimals)}"
            )
        else:
            where = format_shift(signal.shift, decimals)
        if COUNTED[nucleus] or signal.multiplicity not in ("s", "br s"):
            details.append(signal.multiplicity)
        if signal.couplings:
            joined = ", ".join(f"{coupling:.1f}" for coupling in signal.couplings)
            details.append(f"J = {joined} Hz")
        if COUNTED[nucleus]:
            details.append(f"{signal.rounded}{symbol}")
        items.append(where + (f" ({', '.join(details)})" if details else ""))
    delta = "\N{GREEK SMALL LETTER DELTA}"
    body = ", ".join(items) if items else "no signals"
    return f"{LABELS[nucleus]} NMR ({conditions}) {delta} {body}."


def significant_decimals(y: Array) -> int:
    """The decimals that keep SIGNIFICANT_FIGURES figures of the largest value of `y`."""
    largest = float(np.abs(y).max())
    if largest == 0:
        return 0
    return max(0, SIGNIFICANT_FIGURES - 1 - math.floor(math.log10(largest)))


def analyze(request: NmrRequest) -> NmrResult:
    x, raw = spectrum.prepare(AXIS, request.shift, request.intensity)
    frequency = request.frequency
    if request.shift_unit == "hz":
        x = x / frequency
    if x[0] < -MAX_PPM or x[-1] > MAX_PPM:
        raise NmrError(
            f"The shifts must lie between -{MAX_PPM:g} and {MAX_PPM:g} ppm; "
            "if they are in Hz, choose Hz."
        )
    nucleus = request.nucleus
    baseline = baseline_of(x, raw, nucleus) if request.baseline == "auto" else np.zeros_like(raw)
    y = raw - baseline
    noise = spectrum.noise(y)
    floor = spectrum.detection_floor(y)
    # A line must stand above the floor, not only rise above a dip of the noise next to it.
    found = [
        peak
        for peak in spectrum.find_peaks(
            x, y, floor=floor, min_prominence=0.0, min_distance=MIN_LINE_GAP / frequency
        )
        if peak.height >= floor
    ]
    if found:
        # Noise that rises above the floor on the tail of a line is far narrower than a line.
        usual = float(np.median([peak.fwhm for peak in found]))
        found = [peak for peak in found if peak.fwhm >= NARROW_SHARE * usual]
    if not found:
        raise NmrError("No signal stands out of the noise.")
    line_x = np.array([peak.position for peak in found])
    heights = np.array([peak.height for peak in found])
    widths = np.array([peak.fwhm for peak in found]) * frequency

    # Referencing: move the solvent's residual signal (or the standard) to where it belongs.
    expected: float | None = None
    spread = 0.0
    solvent = SOLVENTS.get(request.solvent)
    if request.reference == "standard":
        expected = 0.0
    elif request.reference == "solvent" and solvent is not None:
        if nucleus == "1h":
            expected, spread = solvent.proton.shift, solvent.proton.spread
        elif nucleus == "13c" and solvent.carbon:
            expected, spread = solvent.carbon[0].shift, solvent.carbon[0].spread
    offset = 0.0
    found_reference = False
    if expected is not None:
        centre = reference_centre(
            line_x,
            heights,
            expected,
            spread / frequency,
            REFERENCE_SEARCH[nucleus],
            REFERENCE_SLACK / frequency,
            floor,
        )
        if centre is not None:
            offset = expected - centre
            found_reference = True
    x = x + offset
    line_x = line_x + offset

    # Signals: lines chained by gaps up to the largest coupling, integrated a few widths beyond.
    usual_width = float(np.median(widths))
    tolerance = max(POSITION_TOLERANCE, 2 * spectrum.step(x) * frequency)
    groups = [Group(members) for members in group_lines(line_x * frequency, request.max_coupling)]
    bounds: list[tuple[float, float]] = []
    for index, group in enumerate(groups):
        # A broad line's tails reach further: the range follows the widest line of the signal.
        widest = max(usual_width, float(widths[group.members].max()))
        pad = max(PAD_WIDTHS * widest, MIN_PAD) / frequency
        low = line_x[group.members[0]] - pad
        high = line_x[group.members[-1]] + pad
        if index > 0:
            low = max(low, (line_x[groups[index - 1].members[-1]] + line_x[group.members[0]]) / 2)
        if index < len(groups) - 1:
            following = groups[index + 1].members[0]
            high = min(high, (line_x[group.members[-1]] + line_x[following]) / 2)
        bounds.append((low, high))
    centres = np.zeros(len(groups))
    for index, (group, (low, high)) in enumerate(zip(groups, bounds, strict=True)):
        group.start = int(np.searchsorted(x, low))
        group.end = max(group.start, int(np.searchsorted(x, high, side="right")) - 1)
        group.integral = integrate(x, y, group.start, group.end)
        members = group.members
        hz = line_x[members] * frequency
        group.multiplet = multiplet(hz, heights[members], tolerance, usual_width / 2)
        if group.multiplet is not None:
            centres[index] = group.multiplet.centre / frequency
        else:
            centres[index] = float(np.average(line_x[members], weights=heights[members]))
        single = group.multiplet is not None and group.multiplet.name == "s"
        group.kind = solvent_kind(request, float(centres[index]), single, frequency)
    if nucleus == "1h":
        mark_satellites(groups, centres, frequency)

    # Small signals of the sample are left out: noise, impurities below the chosen share.
    sample = [group.integral for group in groups if group.kind == "sample"]
    largest = max(sample, default=0.0)
    kept = [
        index
        for index, group in enumerate(groups)
        if group.kind != "sample" or group.integral >= request.min_integral / 100 * largest
    ]

    # Integrals against the reference signal.
    unit: float | None = None
    auto_count: int | None = None
    reference_shift: float | None = None
    reference_count = request.reference_count
    if request.integral_reference is not None:
        target = request.integral_reference
        chosen = [index for index in kept if bounds[index][0] <= target <= bounds[index][1]]
        if not chosen:
            raise NmrError(
                f"No signal lies at {target:g} ppm, the shift typed for the integral reference."
            )
        reference_index = chosen[0]
        if groups[reference_index].integral <= 0:
            raise NmrError("The integral of the reference signal is not positive.")
        unit = groups[reference_index].integral / reference_count
        reference_shift = float(centres[reference_index])
    else:
        positive = [
            index for index in kept if groups[index].kind == "sample" and groups[index].integral > 0
        ]
        if positive:
            smallest = min(positive, key=lambda index: groups[index].integral)
            reference_shift = float(centres[smallest])
            auto_count = AUTO_COUNTS[0]
            for count in AUTO_COUNTS:
                trial = groups[smallest].integral / count
                if whole([groups[index].integral / trial for index in positive]):
                    auto_count = count
                    break
            reference_count = float(auto_count)
            unit = groups[smallest].integral / auto_count

    concentration_scale = (
        request.standard_concentration
        if request.standard_concentration is not None and request.integral_reference is not None
        else None
    )
    order = sorted(kept, key=lambda index: -centres[index])
    position = {index: rank for rank, index in enumerate(order)}
    signals: list[NmrSignal] = []
    for index in order:
        group = groups[index]
        members = group.members
        nuclei = group.integral / unit if unit is not None else None
        name = "m"
        couplings: list[float] = []
        if group.multiplet is not None:
            name, couplings = group.multiplet.name, group.multiplet.couplings
            if name == "s" and widths[members[0]] > max(BROAD_FACTOR * usual_width, BROAD_MIN):
                name = "br s"
        signals.append(
            NmrSignal(
                shift=float(centres[index]),
                start=float(x[group.start]),
                end=float(x[group.end]),
                low=float(line_x[members[0]]),
                high=float(line_x[members[-1]]),
                multiplicity=name,
                couplings=couplings,
                lines=len(members),
                integral=group.integral,
                count=nuclei,
                rounded=round(nuclei) if nuclei is not None else None,
                concentration=nuclei * concentration_scale
                if nuclei is not None and concentration_scale is not None
                else None,
                kind=group.kind,
            )
        )
    owner = {member: position.get(index) for index, g in enumerate(groups) for member in g.members}
    lines = [
        NmrLine(
            shift=float(line_x[index]),
            height=float(heights[index]),
            width=float(widths[index]),
            signal=owner[index],
        )
        for index in range(len(found))
    ]
    # Rounded so a saved 64k-point analysis stays well inside the size of a saved analysis.
    decimals = significant_decimals(raw)
    return NmrResult(
        shift=np.round(x, SHIFT_DECIMALS).tolist(),
        intensity=np.round(y, decimals).tolist(),
        baseline=np.round(baseline, decimals).tolist(),
        nucleus=nucleus,
        frequency=frequency,
        solvent=request.solvent,
        reference=request.reference,
        reference_expected=expected,
        reference_found=found_reference,
        offset=offset,
        noise=noise,
        lines=lines,
        signals=signals,
        integral_reference=reference_shift,
        reference_count=reference_count,
        auto_count=auto_count,
        standard_concentration=request.standard_concentration,
        max_coupling=request.max_coupling,
        min_integral=request.min_integral,
        data_line=data_line(request, signals),
    )
