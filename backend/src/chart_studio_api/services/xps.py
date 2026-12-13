"""X-ray photoelectron spectroscopy (XPS): the elements of a survey with their atomic percent, and
the components of a narrow region with the chemical states that could explain them.

Binding energies are charge corrected by moving adventitious carbon (C 1s, C-C and C-H) to
284.8 eV. The peaks of a survey are matched to the core levels of the library
(`data/xps_lines.json`): an element is taken when the lines it should show are found, and each
element is quantified on one line, its area above a Shirley background divided by its
sensitivity, Scofield's cross section times the kinetic energy to a power. A region is fitted with
Gaussian-Lorentzian product components above a Shirley background, and each component is offered
the chemical states (`data/xps_states.json`) whose usual binding energy is near it.
"""

import json
import math
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.integrate import quad
from scipy.optimize import brentq, least_squares

from chart_studio_api.schemas import (
    XpsBackground,
    XpsComponent,
    XpsElement,
    XpsLineMatch,
    XpsPeak,
    XpsRequest,
    XpsResult,
    XpsSource,
    XpsState,
)
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array, Peak

DATA = Path(__file__).resolve().parent.parent / "data"
PHOTON_ENERGY: dict[XpsSource, float] = {"al": 1486.6, "mg": 1253.6}
C1S_REFERENCE = 284.8
# Where C 1s is looked for before the correction: charging moves it by a few eV.
C1S_SEARCH = (279.0, 296.0)
# Survey: peaks narrower than this (eV) stand out of the baseline they are found on.
SURVEY_BASELINE_WIDTH = 40.0
SURVEY_MIN_DISTANCE = 1.0
# A line is expected to show when its cross section is at least this share of the strongest line
# of its element, and when its electrons leave with at least this kinetic energy (eV).
VISIBLE_SHARE = 0.25
MIN_KINETIC = 30.0
# An element is taken when at least this share of the lines it should show are found.
MIN_FOUND_SHARE = 0.5
MAX_ELEMENTS = 20
# The window integrated for an element runs this far (eV) below its main component and above
# the other component of the doublet: chemical shifts and satellites lie at higher binding energy.
WINDOW_BELOW = 4.0
WINDOW_ABOVE = 6.0
# Shirley background: each end level is the mean of this many points; the iteration stops when
# the background moves less than this share of the tallest point.
SHIRLEY_END_POINTS = 3
SHIRLEY_ITERATIONS = 50
SHIRLEY_TOLERANCE = 1e-6
# Auger lines named in a survey, for the elements found: their kinetic energies (eV) and how far
# (eV) a broad Auger peak may lie from them.
AUGER_KINETIC = {"C": 263.0, "N": 379.0, "O": 510.0, "F": 655.0, "Na": 990.0}
AUGER_HALF_WIDTH = 10.0
# Region: components at least this far apart (eV) are found as separate peaks; each may move
# this far (eV) from where it started and be this wide (FWHM parameter, eV).
REGION_MIN_DISTANCE = 0.8
CENTER_FREEDOM = 1.5
MIN_WIDTH = 0.3
MAX_WIDTH = 6.0
START_WIDTH = 1.5
MAX_COMPONENTS = 10
# Region: a component is added where what is left after the fit rises above this many noise
# levels and this share of the tallest point, and at least EDGE_MARGIN (eV) inside the region.
MAX_SHOULDERS = 4
SHOULDER_SIGMAS = 5.0
SHOULDER_SHARE = 0.03
EDGE_MARGIN = 1.0
MAX_STATES = 4
_FOUR_LN2 = 4 * math.log(2)
COMPONENTS = {"p": "1/2", "d": "3/2", "f": "5/2"}


class XpsError(spectrum.SpectrumError):
    """Raised when a spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="energy",
    data="spectrum",
    low=-50,
    high=2000,
    out_of_range="The energies must lie between -50 and 2000 eV.",
    error=XpsError,
)


@dataclass(frozen=True)
class Line:
    """A core level of an element: "2p", whose main component "2p3/2" usually lies at `be`, and
    in most compounds between `low` and `high`."""

    line: str
    main: str
    be: float
    low: float
    high: float
    entries: int
    # How far the other component of the doublet lies above the main one; 0 for s lines and
    # unresolved doublets.
    splitting: float
    rsf_al: float
    rsf_mg: float

    def rsf(self, source: XpsSource) -> float:
        return self.rsf_al if source == "al" else self.rsf_mg

    @property
    def partner(self) -> str | None:
        """The other component of the doublet: "2p1/2"."""
        if self.main == self.line or self.splitting <= 0:
            return None
        return self.line + COMPONENTS[self.line[1]]


@dataclass(frozen=True)
class Element:
    symbol: str
    z: int
    # The line used to quantify comes first.
    lines: tuple[Line, ...]


@dataclass(frozen=True)
class State:
    element: str
    line: str
    label: str
    kind: str
    be: float
    low: float
    high: float


@lru_cache(maxsize=1)
def load_lines() -> dict[str, Element]:
    raw = json.loads((DATA / "xps_lines.json").read_text(encoding="utf-8"))
    elements = {}
    for entry in raw["elements"]:
        lines = tuple(
            Line(
                line=line["line"],
                main=line["main"],
                be=line["be"],
                low=line["low"],
                high=line["high"],
                entries=line["entries"],
                splitting=line["splitting"],
                rsf_al=line["rsf_al"],
                rsf_mg=line["rsf_mg"],
            )
            for line in entry["lines"]
        )
        elements[entry["symbol"]] = Element(entry["symbol"], entry["z"], lines)
    return elements


@lru_cache(maxsize=1)
def load_states() -> tuple[State, ...]:
    """The chemical states of the library, with the other component of each doublet added at the
    splitting of its line."""
    raw = json.loads((DATA / "xps_states.json").read_text(encoding="utf-8"))
    lines = load_lines()
    states = []
    for entry in raw["states"]:
        state = State(
            element=entry["element"],
            line=entry["line"],
            label=entry["label"],
            kind=entry["kind"],
            be=entry["be"],
            low=entry["low"],
            high=entry["high"],
        )
        states.append(state)
        element = lines.get(state.element)
        if element is None:
            continue
        line = next((line for line in element.lines if line.main == state.line), None)
        if line is not None and line.partner is not None:
            shift = line.splitting
            states.append(
                State(
                    element=state.element,
                    line=line.partner,
                    label=state.label,
                    kind=state.kind,
                    be=round(state.be + shift, 1),
                    low=round(state.low + shift, 1),
                    high=round(state.high + shift, 1),
                )
            )
    return tuple(states)


# Line shapes and backgrounds ---------------------------------------------------------------------


def gl_shape(u: Array, lorentzian: float) -> Array:
    """The Gaussian-Lorentzian product shape at `u` = (x - centre) / width, of height 1, with
    `lorentzian` the Lorentzian share (0 to 1): GL(m) in CasaXPS."""
    squared = u * u
    return np.asarray(
        np.exp(-_FOUR_LN2 * (1 - lorentzian) * squared) / (1 + 4 * lorentzian * squared),
        dtype=np.float64,
    )


@lru_cache(maxsize=128)
def gl_factors(lorentzian: float) -> tuple[float, float]:
    """The FWHM and the area of a GL shape of width parameter 1 and height 1.

    Between the two pure shapes the width parameter is not quite the FWHM: it is measured."""

    def half(u: float) -> float:
        return float(gl_shape(np.array([u]), lorentzian)[0]) - 0.5

    fwhm = 2 * brentq(half, 1e-6, 1.0)
    area, _ = quad(lambda u: float(gl_shape(np.array([u]), lorentzian)[0]), -np.inf, np.inf)
    return fwhm, area


def shirley(x: Array, y: Array) -> Array:
    """The Shirley background under `y`, binding energies `x` rising: at each energy it rises
    from the level of the low end towards that of the high end in proportion to the peak area
    below that energy, since electrons that lose energy appear at higher binding energy."""
    ends = max(1, min(SHIRLEY_END_POINTS, len(y) // 4))
    low_level = float(y[:ends].mean())
    high_level = float(y[-ends:].mean())
    background = np.full_like(y, low_level)
    scale = max(float(np.abs(y).max()), 1e-12)
    for _ in range(SHIRLEY_ITERATIONS):
        signal = y - background
        steps = (signal[1:] + signal[:-1]) / 2 * np.diff(x)
        below = np.concatenate([[0.0], np.cumsum(steps)])
        total = below[-1]
        if total <= 0:
            break
        updated = low_level + (high_level - low_level) * below / total
        moved = float(np.abs(updated - background).max())
        background = updated
        if moved < SHIRLEY_TOLERANCE * scale:
            break
    return np.asarray(background, dtype=np.float64)


def linear(x: Array, y: Array) -> Array:
    ends = max(1, min(SHIRLEY_END_POINTS, len(y) // 4))
    low_level, high_level = float(y[:ends].mean()), float(y[-ends:].mean())
    return np.asarray(
        low_level + (high_level - low_level) * (x - x[0]) / (x[-1] - x[0]), dtype=np.float64
    )


def background_of(kind: XpsBackground, x: Array, y: Array) -> Array:
    if kind == "shirley":
        return shirley(x, y)
    if kind == "linear":
        return linear(x, y)
    return np.zeros_like(y)


# Energies and the charge correction --------------------------------------------------------------


def binding_energies(request: XpsRequest) -> tuple[Array, Array, float]:
    """The binding energies, rising, with their counts, and the photon energy."""
    photon = PHOTON_ENERGY[request.source]
    energy, intensity = spectrum.prepare(AXIS, request.energy, request.intensity)
    if request.energy_axis == "kinetic":
        energy = photon - energy[::-1]
        intensity = intensity[::-1].copy()
    return energy, intensity, photon


def find_c1s(energy: Array, smoothed: Array) -> float | None:
    """Where the C 1s peak is, before the correction: the tallest peak in C1S_SEARCH above a
    straight line between the ends of that range."""
    inside = (energy >= C1S_SEARCH[0]) & (energy <= C1S_SEARCH[1])
    if inside.sum() < 5:
        return None
    x, y = energy[inside], smoothed[inside]
    above = y - linear(x, y)
    found = spectrum.find_peaks(
        x, above, floor=spectrum.detection_floor(above), min_prominence=10, min_distance=1.0
    )
    if not found:
        return None
    return max(found, key=lambda peak: peak.height).position


# Survey ------------------------------------------------------------------------------------------


def outside(low: float, high: float, position: float) -> float:
    """How far `position` lies outside the range from `low` to `high`."""
    return max(low - position, position - high, 0.0)


def observed(peaks: list[Peak], low: float, high: float, tolerance: float) -> Peak | None:
    """The tallest peak in the range, widened by `tolerance`."""
    inside = [peak for peak in peaks if outside(low, high, peak.position) <= tolerance]
    return max(inside, key=lambda peak: peak.height) if inside else None


def visible_lines(element: Element, source: XpsSource, energy: Array, photon: float) -> list[Line]:
    """The lines an element should show in this spectrum: strong enough, inside it, and with
    electrons fast enough to leave."""
    strongest = max(line.rsf(source) for line in element.lines)
    return [
        line
        for line in element.lines
        if line.rsf(source) >= VISIBLE_SHARE * strongest
        and energy[0] <= line.be <= energy[-1]
        and photon - line.high >= MIN_KINETIC
    ]


def explains(element: Element, position: float, tolerance: float, photon: float) -> str | None:
    """The line of `element` a peak at `position` could be: "2p3/2", "2p1/2", "KLL"."""
    best: tuple[float, str] | None = None
    for line in element.lines:
        candidates = [(line.main, 0.0)]
        if line.partner is not None:
            candidates.append((line.partner, line.splitting))
        for name, shift in candidates:
            distance = outside(line.low + shift, line.high + shift, position)
            if distance <= tolerance and (best is None or distance < best[0]):
                best = (distance, name)
    if best is not None:
        return best[1]
    kinetic = AUGER_KINETIC.get(element.symbol)
    if kinetic is not None and abs(photon - kinetic - position) <= AUGER_HALF_WIDTH:
        return "KLL"
    return None


def identify(
    peaks: list[Peak],
    library: dict[str, Element],
    source: XpsSource,
    energy: Array,
    tolerance: float,
) -> list[Element]:
    """The elements the peaks come from, the tallest peaks first.

    For each peak no element found so far explains, the candidates are the elements with a line
    whose usual range holds it and whose strongest line is seen. The element taken is the one
    that shows the largest share of the lines it should show, then the one most often measured
    (the NIST entries of the line)."""
    photon = PHOTON_ENERGY[source]
    chosen: list[Element] = []
    for peak in sorted(peaks, key=lambda peak: -peak.height):
        if len(chosen) >= MAX_ELEMENTS:
            break
        if any(explains(element, peak.position, tolerance, photon) for element in chosen):
            continue
        best: tuple[tuple[float, int], Element] | None = None
        for element in library.values():
            if element in chosen:
                continue
            visible = visible_lines(element, source, energy, photon)
            own = [
                line for line in visible if outside(line.low, line.high, peak.position) <= tolerance
            ]
            strongest = max(visible, key=lambda line: line.rsf(source))
            if not own or observed(peaks, strongest.low, strongest.high, tolerance) is None:
                continue
            found = sum(
                observed(peaks, line.low, line.high, tolerance) is not None for line in visible
            )
            score = (found / len(visible), max(line.entries for line in own))
            if best is None or score > best[0]:
                best = (score, element)
        if best is not None and best[0][0] >= MIN_FOUND_SHARE:
            chosen.append(best[1])
    return chosen


def window_of(line: Line, peaks: list[Peak], tolerance: float) -> tuple[float, float]:
    peak = observed(peaks, line.low, line.high, tolerance)
    centre = peak.position if peak is not None else line.be
    return centre - WINDOW_BELOW, centre + line.splitting + WINDOW_ABOVE


def quantify(
    elements: list[Element],
    found: set[str],
    peaks: list[Peak],
    energy: Array,
    intensity: Array,
    request: XpsRequest,
    photon: float,
) -> list[XpsElement]:
    """Each element's area on its first line that fits in the spectrum, and its atomic percent."""
    measured = []
    for element in elements:
        for line in element.lines:
            low, high = window_of(line, peaks, request.tolerance)
            if low < energy[0] or high > energy[-1] or photon - high < MIN_KINETIC:
                continue
            inside = (energy >= low) & (energy <= high)
            if inside.sum() < 5:
                continue
            x, y = energy[inside], intensity[inside]
            under = background_of(request.background, x, y)
            area = max(float(np.trapezoid(y - under, x)), 0.0)
            kinetic = (photon - line.be) / (photon - C1S_REFERENCE)
            sensitivity = line.rsf(request.source) * kinetic**request.ke_exponent
            measured.append((element, line, (low, high), area, sensitivity, x, under))
            break
    total = sum(area / sensitivity for _, _, _, area, sensitivity, _, _ in measured)
    results = []
    for element, line, (low, high), area, sensitivity, x, under in measured:
        overlaps = [
            other.symbol
            for other, _, (other_low, other_high), *_ in measured
            if other is not element and other_low < high and low < other_high
        ]
        matches = []
        for each in element.lines:
            peak = observed(peaks, each.low, each.high, request.tolerance)
            matches.append(
                XpsLineMatch(
                    line=each.line,
                    main=each.main,
                    be=each.be,
                    observed=None if peak is None else round(peak.position, 2),
                )
            )
        stride = max(1, len(x) // 200)
        results.append(
            XpsElement(
                symbol=element.symbol,
                line=line.line,
                main=line.main,
                rsf=line.rsf(request.source),
                sensitivity=round(sensitivity, 4),
                window=[round(low, 2), round(high, 2)],
                area=area,
                atomic_percent=100 * area / sensitivity / total if total > 0 else 0.0,
                background=[
                    [float(a), float(b)] for a, b in zip(x[::stride], under[::stride], strict=True)
                ],
                lines=matches,
                found=element.symbol in found,
                overlaps=overlaps,
            )
        )
    return results


def survey(
    energy: Array, intensity: Array, smoothed: Array, request: XpsRequest, photon: float
) -> tuple[Array, list[XpsPeak], list[XpsElement]]:
    library = load_lines()
    baseline = spectrum.snip_baseline(energy, smoothed, SURVEY_BASELINE_WIDTH)
    floor = spectrum.detection_floor(intensity - baseline)
    peaks = spectrum.find_peaks(
        energy,
        smoothed - baseline,
        floor=floor,
        min_prominence=request.min_prominence,
        min_distance=SURVEY_MIN_DISTANCE,
    )
    identified = identify(peaks, library, request.source, energy, request.tolerance)
    found = {element.symbol for element in identified}
    if request.elements is not None:
        unknown = [symbol for symbol in request.elements if symbol not in library]
        if unknown:
            raise XpsError(f"Unknown element: {', '.join(unknown)}.")
        elements = [library[symbol] for symbol in dict.fromkeys(request.elements)]
    else:
        elements = identified
    labelled = []
    for peak in peaks:
        label = None
        for element in elements:
            line = explains(element, peak.position, request.tolerance, photon)
            if line is not None:
                label = f"{element.symbol} {line}"
                break
        labelled.append(
            XpsPeak(
                position=round(peak.position, 2),
                height=peak.height,
                fwhm=round(peak.fwhm, 2),
                label=label,
            )
        )
    quantified = quantify(elements, found, peaks, energy, intensity, request, photon)
    return baseline, labelled, quantified


# Region ------------------------------------------------------------------------------------------


def curves(x: Array, parameters: Array, lorentzian: float) -> Array:
    """Each component of `parameters` (height, centre, width per component) on `x`."""
    triples = parameters.reshape(-1, 3)
    return np.array([h * gl_shape((x - c) / w, lorentzian) for h, c, w in triples])


def fit(x: Array, y: Array, starts: list[tuple[float, float, float]], lorentzian: float) -> Array:
    """Heights, centres and widths of the components, fitted by least squares from `starts`."""
    initial, lower, upper = [], [], []
    top = max(float(y.max()), 1e-12)
    for centre, height, width in starts:
        low_c = max(float(x[0]), centre - CENTER_FREEDOM)
        high_c = min(float(x[-1]), centre + CENTER_FREEDOM)
        lower += [0.0, low_c, MIN_WIDTH]
        upper += [2 * top, high_c, MAX_WIDTH]
        initial += [
            min(max(height, 1e-3 * top), 1.9 * top),
            min(max(centre, low_c + 1e-9), high_c - 1e-9),
            min(max(width, MIN_WIDTH * 1.01), MAX_WIDTH * 0.99),
        ]

    def residual(parameters: Array) -> Array:
        return np.asarray(curves(x, parameters, lorentzian).sum(axis=0) - y, dtype=np.float64)

    solution = least_squares(
        residual, np.array(initial), bounds=(np.array(lower), np.array(upper)), max_nfev=4000
    )
    return np.asarray(solution.x, dtype=np.float64)


def region_element(centre: float, library: dict[str, Element]) -> str | None:
    """The core level a region is of: of the lines whose usual range holds its tallest component,
    the one most often measured. "Ti 2p"."""
    best: tuple[int, str] | None = None
    for element in library.values():
        for line in element.lines:
            ranges = [(line.low, line.high)]
            if line.partner is not None:
                ranges.append((line.low + line.splitting, line.high + line.splitting))
            if any(low <= centre <= high for low, high in ranges):
                name = f"{element.symbol} {line.line}"
                if best is None or line.entries > best[0]:
                    best = (line.entries, name)
    return None if best is None else best[1]


def states_for(
    centre: float, tolerance: float, states: tuple[State, ...], element: str | None
) -> list[XpsState]:
    """The chemical states a component at `centre` could be, those of the region's element first,
    then the closest."""
    candidates = []
    for state in states:
        distance = outside(state.low, state.high, centre)
        if distance <= tolerance:
            candidates.append((state.element != element, distance, abs(centre - state.be), state))
    candidates.sort(key=lambda candidate: candidate[:3])
    return [
        XpsState(
            element=state.element,
            line=state.line,
            label=state.label,
            kind=state.kind,
            be=state.be,
            low=state.low,
            high=state.high,
            delta=round(centre - state.be, 2),
        )
        for *_, state in candidates[:MAX_STATES]
    ]


@dataclass(frozen=True)
class Region:
    background: Array
    fit: Array
    components: Array
    bands: list[XpsComponent]
    r_squared: float | None
    element: str | None


def region(energy: Array, intensity: Array, smoothed: Array, request: XpsRequest) -> Region:
    background = background_of(request.background, energy, smoothed)
    above = intensity - background
    smooth_above = smoothed - background
    lorentzian = request.lorentzian_percent / 100
    width_factor, area_factor = gl_factors(lorentzian)
    top = float(smooth_above.max())
    if request.positions is not None:
        if any(not energy[0] <= p <= energy[-1] for p in request.positions):
            raise XpsError("The component positions must lie inside the region.")
        starts = [
            (p, float(np.interp(p, energy, smooth_above)), START_WIDTH) for p in request.positions
        ]
    else:
        found = spectrum.find_peaks(
            energy,
            smooth_above,
            floor=spectrum.detection_floor(above),
            min_prominence=request.min_prominence,
            min_distance=REGION_MIN_DISTANCE,
        )
        starts = [
            (peak.position, peak.height, peak.fwhm / width_factor)
            for peak in found[:MAX_COMPONENTS]
        ]
    empty = np.zeros((0, len(energy)))
    if not starts:
        return Region(background, np.array([]), empty, [], None, None)
    parameters = fit(energy, above, starts, lorentzian)
    if request.positions is None:
        noise = spectrum.noise(intensity)
        window = max(request.smoothing_window, 5)
        for _ in range(MAX_SHOULDERS):
            if len(parameters) // 3 >= MAX_COMPONENTS:
                break
            left = spectrum.smooth(
                above - curves(energy, parameters, lorentzian).sum(axis=0), window
            )
            inner = (energy >= energy[0] + EDGE_MARGIN) & (energy <= energy[-1] - EDGE_MARGIN)
            if not inner.any():
                break
            index = int(np.argmax(np.where(inner, left, -np.inf)))
            if left[index] < max(SHOULDER_SIGMAS * noise, SHOULDER_SHARE * top):
                break
            widths = parameters.reshape(-1, 3)[:, 2]
            starts = [(float(c), float(h), float(w)) for h, c, w in parameters.reshape(-1, 3)]
            starts.append((float(energy[index]), float(left[index]), float(np.median(widths))))
            parameters = fit(energy, above, starts, lorentzian)
    triples = parameters.reshape(-1, 3)
    triples = triples[np.argsort(triples[:, 1])]
    components = curves(energy, triples.ravel(), lorentzian)
    total = components.sum(axis=0)
    residual = above - total
    spread = float(((above - above.mean()) ** 2).sum())
    r_squared = 1 - float((residual**2).sum()) / spread if spread > 0 else None
    areas = triples[:, 0] * triples[:, 2] * area_factor
    area_sum = float(areas.sum())
    tallest = float(triples[int(np.argmax(triples[:, 0])), 1])
    element = region_element(tallest, load_lines())
    symbol = element.split()[0] if element else None
    states = load_states()
    bands = [
        XpsComponent(
            center=round(float(c), 2),
            height=float(h),
            fwhm=round(float(w * width_factor), 2),
            area=float(area),
            area_percent=100 * float(area) / area_sum if area_sum > 0 else 0.0,
            states=states_for(float(c), request.state_tolerance, states, symbol),
        )
        for (h, c, w), area in zip(triples, areas, strict=True)
    ]
    return Region(
        background=background,
        fit=total + background,
        components=components + background,
        bands=bands,
        r_squared=r_squared,
        element=element,
    )


def analyze(request: XpsRequest) -> XpsResult:
    energy, intensity, photon = binding_energies(request)
    smoothed = spectrum.smooth(intensity, request.smoothing_window)
    c1s: float | None = None
    shift = 0.0
    if request.charge_reference == "auto":
        c1s = find_c1s(energy, smoothed)
    elif request.charge_reference == "manual":
        if request.c1s_measured is None:
            raise XpsError("Give the measured position of C 1s for a manual charge correction.")
        c1s = request.c1s_measured
    if c1s is not None:
        shift = C1S_REFERENCE - c1s
        energy = energy + shift
    peaks: list[XpsPeak] = []
    elements: list[XpsElement] = []
    fit_values: list[float] = []
    components: list[list[float]] = []
    bands: list[XpsComponent] = []
    r_squared = None
    name = None
    if request.mode == "survey":
        background, peaks, elements = survey(energy, intensity, smoothed, request, photon)
    else:
        result = region(energy, intensity, smoothed, request)
        background = result.background
        fit_values = result.fit.tolist()
        components = result.components.tolist()
        bands = result.bands
        r_squared = result.r_squared
        name = result.element
    return XpsResult(
        mode=request.mode,
        source=request.source,
        photon_energy=photon,
        energy=energy.tolist(),
        intensity=intensity.tolist(),
        smoothed=smoothed.tolist(),
        background=background.tolist(),
        charge_reference=request.charge_reference,
        c1s_position=None if c1s is None else round(c1s, 2),
        shift=round(shift, 2),
        peaks=peaks,
        elements=elements,
        ke_exponent=request.ke_exponent,
        fit=fit_values,
        components=components,
        bands=bands,
        r_squared=r_squared,
        lorentzian_percent=request.lorentzian_percent,
        region=name,
    )
