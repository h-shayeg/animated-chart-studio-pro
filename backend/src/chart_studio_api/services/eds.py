"""Energy-dispersive X-ray spectroscopy (EDS): the elements of a spectrum and their
semi-quantitative weight and atomic percent, without standards.

Each X-ray line is a Gaussian whose width grows with energy as the counting statistics of a silicon
detector say. The spectrum and every line template go through Schamber's top-hat filter, which
takes away the bremsstrahlung background whatever its shape, and all fitting is done on the
filtered spectrum, weighted by its counting variance. Peaks are read from the highest energy down;
an element is taken when the pattern of the family a peak belongs to (K-alpha and K-beta, L-alpha,
L-beta and L-gamma ...) fits there and its families at higher energy are not missing, and elements
hidden under others are added where the joint fit leaves a clear hump. All elements are fitted
together, so overlapping lines are shared out, and each is quantified on one family: K when the
beam excites it well, else L, else M. The intensity a family should give per atom is the
thick-target Bethe generation z (U ln U - U + 1) times the photons per ionization, corrected for
absorption on the way out (Philibert, with Heinrich's coefficient), iterated with the composition.
The line data come from `data/eds_lines.json`, built from xraylib.
"""

import json
import math
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import nnls

from chart_studio_api.schemas import EdsElement, EdsPeak, EdsRequest, EdsResult
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array, Peak

Mask = NDArray[np.bool_]

DATA = Path(__file__).resolve().parent.parent / "data"
# The detector: FWHM^2 = R^2 + FANO_SLOPE (E - E_Mn), in eV, where FANO_SLOPE is
# 2.3548^2 x the Fano factor of silicon (0.115) x the energy per electron-hole pair (3.64 eV).
MN_KALPHA = 5.8987
FANO_SLOPE = 2.3548**2 * 0.115 * 3.64
SIGMA_PER_FWHM = 1 / (2 * math.sqrt(2 * math.log(2)))
# Below this (keV) the detector's zero peak and noise hide the lines.
MIN_ENERGY = 0.15
# A family is excited when the beam is above its edge by this ratio (the overvoltage), and is
# preferred for quantifying when the ratio reaches PREFERRED_OVERVOLTAGE.
MIN_OVERVOLTAGE = 1.05
PREFERRED_OVERVOLTAGE = 1.5
FAMILY_ORDER = ("K", "L", "M")
# The background drawn is what the fitted lines leave, smoothed over this width (keV).
BACKGROUND_SMOOTHING = 0.3
MIN_DISTANCE = 0.03
# Peaks are looked for where the filtered spectrum stands this many counting deviations high.
PEAK_SIGMAS = 5.0
# Detector artifacts: a photon that leaves a Si K-alpha photon behind (1.740 keV), when its
# energy is above the Si K edge, and two photons counted as one.
SI_KALPHA = 1.740
SI_K_EDGE = 1.839
ESCAPE_SHARE = 0.1
SUM_SHARE = 0.1
# Finding elements: lines weaker than LINE_SHARE of their family are not looked at; the fit is
# judged within WINDOW_FWHM of each line; a family fits when it leaves less than MAX_UNFITTED of
# the signal there; another family of the element, at higher energy, is missing when it should
# stand more than
# MISSING_NOISE noise levels high and shows less than 1/MISSING_FACTOR of it. A peak is explained
# once fitted lines leave less than EXPLAINED of its height.
LINE_SHARE = 0.02
WINDOW_FWHM = 1.2
MAX_UNFITTED = 0.6
MISSING_NOISE = 10.0
MISSING_FACTOR = 5.0
EXPLAINED = 0.3
MAX_ELEMENTS = 20
# Elements hidden under others: a hump the joint fit leaves is clear when it stands MISFIT_SIGMAS
# counting deviations high and is at least MISFIT_SHARE of the largest fitted signal within 1.5
# FWHM (smaller humps beside big peaks come from their shape); an element is added when its lines
# take away MIN_GAIN of the misfit around it, at most MAX_HIDDEN times.
MISFIT_SIGMAS = 8.0
MISFIT_SHARE = 0.1
MIN_GAIN = 0.5
MAX_HIDDEN = 5
# Calibration: the offset is searched within MAX_OFFSET (keV) in steps of OFFSET_STEP, then the
# gain within MAX_GAIN in steps of GAIN_STEP when the lines span CALIBRATION_SPAN (keV), and the
# resolution within RESOLUTION_SEARCH (eV) of the one given.
MAX_OFFSET = 0.08
OFFSET_STEP = 0.004
FINE_OFFSET_STEP = 0.001
CALIBRATION_SPAN = 3.0
MAX_GAIN = 0.004
GAIN_STEP = 0.0005
RESOLUTION_SEARCH = 50.0
RESOLUTION_STEP = 5.0
# The composition and its absorption correction are worked out together, until they settle.
ITERATIONS = 50
SETTLED = 1e-7
# Philibert's absorption correction: Heinrich's Lenard coefficient 4.5e5 / (E0^1.65 - Ec^1.65)
# (keV), and h = 1.2 A / Z^2.
LENARD = 4.5e5
LENARD_POWER = 1.65
DETECTION_SIGMAS = 3.0


class EdsError(spectrum.SpectrumError):
    """Raised when a spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="energy",
    data="spectrum",
    low=-1,
    high=100_000,
    out_of_range="The energies must lie between -1 and 100 keV.",
    error=EdsError,
)


@dataclass(frozen=True)
class Line:
    name: str
    energy: float
    # Its share of the photons of its family.
    share: float


@dataclass(frozen=True)
class Family:
    family: str
    # The absorption edge of the primary subshell (keV) and its electrons.
    edge: float
    electrons: int
    # Photons of the family per ionization of the primary subshell.
    photons: float
    main: str
    energy: float
    lines: tuple[Line, ...]
    # Where the family's energy is in the absorption table.
    column: int

    def generation(self, beam: float) -> float:
        """Photons per atom per electron, up to a constant common to all: the thick-target Bethe
        integral, z (U ln U - U + 1), times the photons per ionization."""
        overvoltage = beam / self.edge
        if overvoltage <= 1:
            return 0.0
        return (
            self.electrons * (overvoltage * math.log(overvoltage) - overvoltage + 1) * self.photons
        )


@dataclass(frozen=True)
class Element:
    symbol: str
    z: int
    weight: float
    families: tuple[Family, ...]
    # Mass attenuation coefficients (cm2/g) at the energies of the library.
    absorption: tuple[float, ...]

    def family(self, name: str) -> Family | None:
        return next((family for family in self.families if family.family == name), None)


@lru_cache(maxsize=1)
def load_library() -> dict[str, Element]:
    raw = json.loads((DATA / "eds_lines.json").read_text(encoding="utf-8"))
    columns = {energy: index for index, energy in enumerate(raw["energies"])}
    library = {}
    for entry in raw["elements"]:
        families = tuple(
            Family(
                family=family["family"],
                edge=family["edge"],
                electrons=family["electrons"],
                photons=family["yield"],
                main=family["main"],
                energy=family["energy"],
                lines=tuple(
                    Line(line["name"], line["energy"], line["share"]) for line in family["lines"]
                ),
                column=columns[family["energy"]],
            )
            for family in entry["families"]
        )
        library[entry["symbol"]] = Element(
            entry["symbol"], entry["z"], entry["weight"], families, tuple(entry["absorption"])
        )
    return library


# Line shapes and the top-hat filter -------------------------------------------------------------


def fwhm(energy: float | Array, resolution: float) -> float | Array:
    """The detector's FWHM (keV) at `energy` (keV), from its FWHM at Mn K-alpha (eV)."""
    squared = resolution**2 + FANO_SLOPE * (np.asarray(energy) * 1000 - MN_KALPHA * 1000)
    return np.sqrt(np.maximum(squared, (resolution / 3) ** 2)) / 1000


def top_hat(step: float, resolution: float) -> Array:
    """Schamber's top-hat filter: a centre as wide as the FWHM at Mn K-alpha between two
    negative sides half as wide, summing to zero. It takes away any background that is straight
    over its width and keeps the peaks."""
    centre = max(3, round(resolution / 1000 / step) // 2 * 2 + 1)
    side = (centre + 1) // 2
    return np.concatenate(
        [np.full(side, -0.5 / side), np.full(centre, 1 / centre), np.full(side, -0.5 / side)]
    )


def apply(kernel: Array, values: Array) -> Array:
    half = len(kernel) // 2
    return np.convolve(np.pad(values, half, mode="edge"), kernel, mode="valid")


class Context:
    """One spectrum and its settings: the filtered spectrum with its variance, and each family's
    line template, raw and filtered, worked out once."""

    def __init__(
        self, energy: Array, counts: Array, request: EdsRequest, resolution: float | None = None
    ) -> None:
        self.energy = energy
        self.counts = counts
        self.request = request
        self.beam = request.beam_energy
        # The lines take `resolution`; the filter keeps the one given, so fits with different
        # resolutions are judged on the same filtered spectrum.
        self.resolution = request.resolution if resolution is None else resolution
        self.kernel = top_hat(spectrum.step(energy), request.resolution)
        self.filtered = apply(self.kernel, counts)
        self.variance = np.maximum(apply(self.kernel**2, np.maximum(counts, 1.0)), 1e-12)
        self.sigma = np.sqrt(self.variance)
        self._templates: dict[int, tuple[Array, Array]] = {}

    def excited(self, family: Family) -> bool:
        """Whether the beam excites the family and its main line lies in the spectrum."""
        return (
            self.beam / family.edge >= MIN_OVERVOLTAGE
            and self.energy[0] <= family.energy <= self.energy[-1]
        )

    def template(self, family: Family) -> tuple[Array, Array]:
        """The counts per channel of one photon of the family, raw and filtered."""
        key = id(family)
        if key not in self._templates:
            step = spectrum.step(self.energy)
            raw = np.zeros_like(self.energy)
            for line in family.lines:
                sigma = float(fwhm(line.energy, self.resolution)) * SIGMA_PER_FWHM
                raw += (
                    line.share
                    * step
                    / (sigma * math.sqrt(2 * math.pi))
                    * np.exp(-0.5 * ((self.energy - line.energy) / sigma) ** 2)
                )
            self._templates[key] = (raw, apply(self.kernel, raw))
        return self._templates[key]

    def mask(self, family: Family) -> Mask:
        """The channels within WINDOW_FWHM of the family's lines that count."""
        inside = np.zeros(self.energy.shape, dtype=bool)
        for line in family.lines:
            if line.share >= LINE_SHARE:
                width = WINDOW_FWHM * float(fwhm(line.energy, self.resolution))
                inside |= np.abs(self.energy - line.energy) <= width
        return inside

    def families(self, element: Element) -> list[Family]:
        return [family for family in element.families if self.excited(family)]

    def near(self, energy: float, share: float = 0.5) -> Mask:
        return np.abs(self.energy - energy) <= share * float(fwhm(energy, self.resolution))

    def fit(
        self, elements: list[Element], target: Array, mask: Mask | None = None
    ) -> tuple[Array, list[tuple[Element, Family, float]]]:
        """The elements' families fitted together to `target` (filtered), weighted by the
        variance: their filtered sum and each family's photons."""
        columns = [(element, family) for element in elements for family in self.families(element)]
        if not columns:
            return np.zeros_like(self.energy), []
        rows = np.ones(self.energy.shape, dtype=bool) if mask is None else mask
        weights = 1 / self.sigma[rows]
        matrix = np.column_stack([self.template(family)[1] for _, family in columns])
        amplitudes, _ = nnls(matrix[rows] * weights[:, None], target[rows] * weights)
        fitted = np.asarray(matrix @ amplitudes, dtype=np.float64)
        return fitted, [
            (element, family, float(amplitude))
            for (element, family), amplitude in zip(columns, amplitudes, strict=True)
        ]


# Finding the elements ----------------------------------------------------------------------------


def artifact_of(peak: Peak, parents: list[Peak], tolerance: float) -> tuple[str, Peak] | None:
    """Whether `peak` is an escape peak of a much taller one (looked for first), or a sum peak."""
    for parent in parents:
        if (
            parent.position > SI_K_EDGE
            and abs(parent.position - SI_KALPHA - peak.position) <= tolerance
            and peak.height <= ESCAPE_SHARE * parent.height
        ):
            return ("escape", parent)
    for parent in parents:
        if (
            abs(2 * parent.position - peak.position) <= 2 * tolerance
            and peak.height <= SUM_SHARE * parent.height
        ):
            return ("sum", parent)
    return None


def artifacts(peaks: list[Peak], tolerance: float) -> dict[int, tuple[str, Peak]]:
    """The escape and sum peaks, by index, with the peak each comes from."""
    found = {}
    for index, peak in enumerate(peaks):
        artifact = artifact_of(peak, peaks, tolerance)
        if artifact is not None:
            found[index] = artifact
    return found


def fit_score(context: Context, element: Element, family: Family, residual: Array) -> float | None:
    """How much of the signal around the family's lines its pattern leaves unexplained, 0 to 1,
    or None when a family of the element at higher energy should show and does not.

    Only families at higher energy are asked for: below, the specimen absorbs so much more that
    a weak family proves nothing (Zn L under Zn K), while a missing family above is strong
    evidence (no Pb L at 10.55 keV for a peak at Pb M)."""
    _, shape = context.template(family)
    mask = context.mask(family)
    weights = 1 / context.sigma[mask]
    signal_values = residual[mask] * weights
    shape_values = shape[mask] * weights
    signal = float((signal_values**2).sum())
    norm = float((shape_values**2).sum())
    if signal <= 0 or norm <= 0:
        return None
    amplitude = float((signal_values * shape_values).sum()) / norm
    if amplitude <= 0:
        return None
    produced = family.generation(context.beam)
    for other in context.families(element):
        if other.energy <= family.energy:
            continue
        near = context.near(other.energy)
        if not near.any():
            continue
        expected = amplitude * other.generation(context.beam) / produced
        height = expected * float(context.template(other)[1][near].max())
        if height < MISSING_NOISE * float(context.sigma[near].max()):
            continue
        if float(residual[near].max()) < height / MISSING_FACTOR:
            return None
    return float(((signal_values - amplitude * shape_values) ** 2).sum()) / signal


def take_out(context: Context, element: Element, residual: Array) -> Array:
    """The residual less the element's lines, fitted on their own around them."""
    mask = np.zeros(context.energy.shape, dtype=bool)
    for family in context.families(element):
        mask |= context.mask(family)
    if not mask.any():
        return residual
    fitted, _ = context.fit([element], residual, mask)
    return residual - fitted


def identify(
    context: Context, peaks: list[Peak], skip: set[int], widen: float = 1.0
) -> list[Element]:
    """The elements, from the peak of highest energy down: high-energy K lines are seldom in
    doubt, and once their element is taken, its L lines and the lines hiding under them are
    explained before the crowded low energies are read. For a peak no element explains yet,
    every element with an excited line near it is tried: the one whose family pattern fits best
    is taken if it fits well enough, and its lines are taken out of the spectrum."""
    library = load_library()
    tolerance = widen * context.request.tolerance / 1000
    chosen: list[Element] = []
    residual = context.filtered.copy()
    order = sorted(
        (index for index in range(len(peaks)) if index not in skip),
        key=lambda index: -peaks[index].position,
    )
    for index in order:
        if len(chosen) >= MAX_ELEMENTS:
            break
        peak = peaks[index]
        if float(np.interp(peak.position, context.energy, residual)) < EXPLAINED * peak.height:
            continue
        best: tuple[float, Element] | None = None
        for element in library.values():
            if element in chosen:
                continue
            for family in context.families(element):
                if not any(
                    line.share >= LINE_SHARE and abs(line.energy - peak.position) <= tolerance
                    for line in family.lines
                ):
                    continue
                score = fit_score(context, element, family, residual)
                if score is not None and (best is None or score < best[0]):
                    best = (score, element)
        if best is not None and best[0] <= MAX_UNFITTED:
            chosen.append(best[1])
            residual = take_out(context, best[1], residual)
    return chosen


def refine(context: Context, chosen: list[Element], peaks: list[Peak]) -> list[Element]:
    """Elements hidden under the lines of others. Where the joint fit of the elements found
    leaves a clear hump, the element whose lines take away most of it there is added, if they
    take away at least half (S under Pb M, Mo L under S K). Humps at the escape or sum position
    of a peak are the detector's, not an element's."""
    tolerance = context.request.tolerance / 1000
    library = load_library()
    chosen = list(chosen)
    for _ in range(MAX_HIDDEN):
        if len(chosen) >= MAX_ELEMENTS:
            break
        fitted, _ = context.fit(chosen, context.filtered)
        left = context.filtered - fitted
        bumps = [
            bump
            for bump in spectrum.find_peaks(
                context.energy,
                left,
                floor=MISFIT_SIGMAS * float(np.median(context.sigma)),
                min_prominence=1,
                min_distance=MIN_DISTANCE,
            )
            if bump.height
            >= MISFIT_SIGMAS * float(np.interp(bump.position, context.energy, context.sigma))
            and bump.height
            >= MISFIT_SHARE * float(np.abs(fitted[context.near(bump.position, 1.5)]).max(initial=0))
            and artifact_of(bump, peaks, tolerance) is None
        ]
        added = False
        for bump in sorted(bumps, key=lambda bump: -bump.height):
            near = context.near(bump.position, 1.0)
            misfit = float((left[near] ** 2 / context.variance[near]).sum())
            reach = max(
                context.request.tolerance / 1000,
                0.5 * float(fwhm(bump.position, context.resolution)),
            )
            best: tuple[float, Element] | None = None
            for element in library.values():
                if element in chosen:
                    continue
                families = [
                    family
                    for family in context.families(element)
                    if any(
                        line.share >= LINE_SHARE and abs(line.energy - bump.position) <= reach
                        for line in family.lines
                    )
                ]
                if not families or any(
                    fit_score(context, element, family, left) is None for family in families
                ):
                    continue
                after, _ = context.fit([*chosen, element], context.filtered)
                remaining = context.filtered - after
                gain = 1 - float((remaining[near] ** 2 / context.variance[near]).sum()) / misfit
                if best is None or gain > best[0]:
                    best = (gain, element)
            if best is not None and best[0] >= MIN_GAIN:
                chosen.append(best[1])
                added = True
                break
        if not added:
            break
    return chosen


# Calibration -------------------------------------------------------------------------------------


def misfit(
    energy: Array, counts: Array, request: EdsRequest, elements: list[Element], resolution: float
) -> float:
    """How badly the elements' lines fit the filtered spectrum on this energy axis and with this
    resolution: the chi-square of their joint fit."""
    context = Context(energy, counts, request, resolution)
    fitted, _ = context.fit(elements, context.filtered)
    return float(((context.filtered - fitted) ** 2 / context.variance).sum())


def search(trials: NDArray[np.floating], judge: Callable[[float], float]) -> float:
    """The trial value judged best, finished with a parabola through the best three."""
    scores = [judge(float(value)) for value in trials]
    best = int(np.argmin(scores))
    if 0 < best < len(trials) - 1:
        a, b, c = scores[best - 1], scores[best], scores[best + 1]
        bend = a - 2 * b + c
        if bend > 0:
            step = float(trials[1] - trials[0])
            return float(trials[best] + step * (a - c) / (2 * bend))
    return float(trials[best])


def axis_correction(
    energy: Array, counts: Array, request: EdsRequest, elements: list[Element]
) -> tuple[float, float, float]:
    """The offset (keV), gain and resolution (eV) with which the lines of the elements found fit
    the spectrum best. The axis becomes offset + gain x energy, the gain turning about the middle
    of the lines; a gain is looked for only when the lines span CALIBRATION_SPAN."""
    resolution = request.resolution
    if not elements:
        return 0.0, 1.0, resolution
    energies = [
        family.energy
        for element in elements
        for family in element.families
        if request.beam_energy / family.edge >= MIN_OVERVOLTAGE
        and energy[0] <= family.energy <= energy[-1]
    ]
    pivot = (min(energies) + max(energies)) / 2 if energies else 0.0
    span = max(energies) - min(energies) if energies else 0.0

    def axis(shift: float, gain: float) -> Array:
        return pivot + shift + gain * (energy - pivot)

    offsets = np.arange(-MAX_OFFSET, MAX_OFFSET + OFFSET_STEP / 2, OFFSET_STEP)
    shift = search(
        offsets, lambda value: misfit(axis(value, 1.0), counts, request, elements, resolution)
    )
    gain = 1.0
    if span >= CALIBRATION_SPAN:
        gains = 1 + np.arange(-MAX_GAIN, MAX_GAIN + GAIN_STEP / 2, GAIN_STEP)
        gain = search(
            gains, lambda value: misfit(axis(shift, value), counts, request, elements, resolution)
        )
        fine = shift + np.arange(-3, 4) * FINE_OFFSET_STEP
        shift = search(
            fine, lambda value: misfit(axis(value, gain), counts, request, elements, resolution)
        )
    corrected = axis(shift, gain)
    low = max(40.0, request.resolution - RESOLUTION_SEARCH)
    high = min(300.0, request.resolution + RESOLUTION_SEARCH)
    resolutions = np.arange(low, high + RESOLUTION_STEP / 2, RESOLUTION_STEP)
    resolution = search(
        resolutions, lambda value: misfit(corrected, counts, request, elements, value)
    )
    # As offset + gain x energy.
    return pivot + shift - gain * pivot, gain, min(max(resolution, 40.0), 300.0)


# Quantification ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Measured:
    element: Element
    family: Family
    counts: float
    error: float
    # All the element's fitted lines, raw.
    curve: Array


def analytical_family(context: Context, element: Element) -> Family | None:
    """K when the beam excites it well, else L, else M; else the best excited family."""
    usable = context.families(element)
    for name in FAMILY_ORDER:
        family = next((family for family in usable if family.family == name), None)
        if family is not None and context.beam / family.edge >= PREFERRED_OVERVOLTAGE:
            return family
    return max(usable, key=lambda family: context.beam / family.edge, default=None)


def absorption_factor(
    family: Family, mass: dict[Element, float], beam: float, takeoff: float
) -> float:
    """Philibert's f(chi): the share of the photons made in the specimen that leave it towards
    the detector."""
    mu = sum(fraction * element.absorption[family.column] for element, fraction in mass.items())
    chi = mu / math.sin(math.radians(takeoff))
    sigma = LENARD / float(beam**LENARD_POWER - family.edge**LENARD_POWER)
    h = sum(fraction * 1.2 * element.weight / element.z**2 for element, fraction in mass.items())
    ratio = chi / sigma
    return float(1 / ((1 + ratio) * (1 + h / (1 + h) * ratio)))


def composition(
    measured: list[Measured], request: EdsRequest
) -> tuple[dict[Element, float], dict[Element, float]]:
    """Atom fractions and absorption factors, worked out together."""
    beam = request.beam_energy
    factors = {item.element: 1.0 for item in measured}
    atoms: dict[Element, float] = {}
    for _ in range(ITERATIONS):
        raw = {
            item.element: max(item.counts, 0.0)
            / (item.family.generation(beam) * factors[item.element])
            for item in measured
        }
        total = sum(raw.values())
        if total <= 0:
            return {item.element: 0.0 for item in measured}, factors
        updated = {element: value / total for element, value in raw.items()}
        masses = {element: fraction * element.weight for element, fraction in updated.items()}
        mass_total = sum(masses.values())
        mass = {element: value / mass_total for element, value in masses.items()}
        factors = {
            item.element: absorption_factor(item.family, mass, beam, request.takeoff_angle)
            for item in measured
        }
        moved = max(abs(updated[element] - atoms.get(element, 0.0)) for element in updated)
        atoms = updated
        if moved < SETTLED:
            break
    return atoms, factors


def measure(context: Context, elements: list[Element]) -> tuple[list[Measured], Array, Array]:
    """All elements' families fitted together; each element's family of choice with its photons
    and their standard deviation from the fit's covariance, and the filtered and raw fits."""
    fitted, amounts = context.fit(elements, context.filtered)
    raw_total = np.zeros_like(context.energy)
    active = [(element, family) for element, family, amount in amounts if amount > 0]
    errors: dict[int, float] = {}
    if active:
        weights = 1 / context.sigma
        matrix = np.column_stack([context.template(family)[1] * weights for _, family in active])
        covariance = np.linalg.pinv(matrix.T @ matrix)
        errors = {
            id(family): math.sqrt(max(float(covariance[i, i]), 0.0))
            for i, (_, family) in enumerate(active)
        }
    measured = []
    for element in elements:
        own = [(family, amount) for owner, family, amount in amounts if owner is element]
        curve = sum(
            (amount * context.template(family)[0] for family, amount in own),
            np.zeros_like(context.energy),
        )
        raw_total += curve
        family = analytical_family(context, element)
        if family is None:
            continue
        counts = next(amount for fam, amount in own if fam is family)
        measured.append(Measured(element, family, counts, errors.get(id(family), 0.0), curve))
    return measured, fitted, raw_total


def line_name(context: Context, position: float, elements: list[Element]) -> str | None:
    """The strongest excited line of the elements within reach of `position`."""
    reach = max(context.request.tolerance / 1000, 0.5 * float(fwhm(position, context.resolution)))
    best: tuple[float, str] | None = None
    for element in elements:
        for family in context.families(element):
            strength = family.generation(context.beam)
            for line in family.lines:
                if abs(line.energy - position) <= reach:
                    weight = strength * line.share
                    if best is None or weight > best[0]:
                        best = (weight, f"{element.symbol} {line.name}")
    return None if best is None else best[1]


def uniform(energy: Array, counts: Array) -> tuple[Array, Array]:
    """The channels on an even grid, as the filter needs: they nearly always are."""
    steps = np.diff(energy)
    step = float(np.median(steps))
    if np.allclose(steps, step, rtol=0.01):
        return energy, counts
    grid = np.arange(energy[0], energy[-1] + step / 2, step)
    return grid, np.interp(grid, energy, counts)


def peaks_of(context: Context) -> list[Peak]:
    """The peaks of the filtered spectrum that stand PEAK_SIGMAS counting deviations high."""
    found = spectrum.find_peaks(
        context.energy,
        context.filtered,
        floor=PEAK_SIGMAS * float(np.median(context.sigma)),
        min_prominence=context.request.min_prominence,
        min_distance=MIN_DISTANCE,
    )
    return [
        peak
        for peak in found
        if peak.height
        >= PEAK_SIGMAS * float(np.interp(peak.position, context.energy, context.sigma))
    ]


def analyze(request: EdsRequest) -> EdsResult:
    energy, counts = spectrum.prepare(AXIS, request.energy, request.counts)
    if request.energy_unit == "ev":
        energy = energy / 1000
    keep = (energy >= MIN_ENERGY) & (energy <= request.beam_energy * 1.05)
    if keep.sum() < 50:
        raise EdsError(
            "The spectrum needs at least 50 channels between 0.15 keV and the beam energy."
        )
    energy, counts = uniform(energy[keep], counts[keep])
    offset, gain, resolution = 0.0, 1.0, request.resolution
    if request.calibrate:
        first = Context(energy, counts, request)
        first_peaks = peaks_of(first)
        elements = identify(
            first, first_peaks, set(artifacts(first_peaks, request.tolerance / 1000)), 2.0
        )
        offset, gain, resolution = axis_correction(energy, counts, request, elements)
        energy = offset + gain * energy
    context = Context(energy, counts, request, resolution)
    smoothed = spectrum.smooth(counts, request.smoothing_window)
    peaks = peaks_of(context)
    escapes = artifacts(peaks, request.tolerance / 1000)
    found = refine(context, identify(context, peaks, set(escapes)), peaks)
    library = load_library()
    if request.elements is not None:
        unknown = [symbol for symbol in request.elements if symbol not in library]
        if unknown:
            raise EdsError(f"Unknown element: {', '.join(unknown)}.")
        elements = [library[symbol] for symbol in dict.fromkeys(request.elements)]
    else:
        elements = found
    measured, fitted, lines = measure(context, elements)
    if request.elements is None:
        # An element found but not above three deviations of its own counts is not there.
        kept = [item.element for item in measured if item.counts > DETECTION_SIGMAS * item.error]
        if len(kept) < len(elements):
            found = [element for element in found if element in kept]
            elements = kept
            measured, fitted, lines = measure(context, elements)
    window = max(5, round(BACKGROUND_SMOOTHING / spectrum.step(energy)))
    background = np.clip(spectrum.smooth(counts - lines, window), 0, None)
    atoms, factors = composition(measured, request)
    mass_total = sum(fraction * element.weight for element, fraction in atoms.items())
    results = [
        EdsElement(
            symbol=item.element.symbol,
            family=item.family.family,
            line=item.family.main,
            energy=item.family.energy,
            counts=item.counts,
            error=item.error,
            overvoltage=round(request.beam_energy / item.family.edge, 3),
            absorption=round(factors[item.element], 4),
            weight_percent=100 * atoms[item.element] * item.element.weight / mass_total
            if mass_total > 0
            else 0.0,
            atomic_percent=100 * atoms[item.element],
            atomic_error=100 * atoms[item.element] * item.error / item.counts
            if item.counts > 0
            else 0.0,
            detected=item.counts > DETECTION_SIGMAS * item.error,
            found=item.element in found,
            curve=(background + item.curve).tolist(),
        )
        for item in measured
    ]
    labelled = []
    for index, peak in enumerate(peaks):
        artifact = escapes.get(index)
        if artifact is not None:
            kind, parent = artifact
            name = line_name(context, parent.position, elements)
            label = f"{'Escape' if kind == 'escape' else 'Sum'} of {name}" if name else None
        else:
            label = line_name(context, peak.position, elements)
        labelled.append(
            EdsPeak(
                energy=round(peak.position, 4),
                height=float(np.interp(peak.position, energy, smoothed - background)),
                fwhm=round(float(fwhm(peak.position, resolution)), 4),
                label=label,
                artifact=artifact is not None,
            )
        )
    spread = float(((context.filtered - context.filtered.mean()) ** 2).sum())
    r_squared = (
        1 - float(((context.filtered - fitted) ** 2).sum()) / spread
        if spread > 0 and measured
        else None
    )
    return EdsResult(
        energy=energy.tolist(),
        counts=counts.tolist(),
        smoothed=smoothed.tolist(),
        background=background.tolist(),
        fit=(background + lines).tolist(),
        r_squared=r_squared,
        peaks=labelled,
        elements=results,
        beam_energy=request.beam_energy,
        resolution=round(resolution, 1),
        takeoff_angle=request.takeoff_angle,
        energy_offset=round(offset * 1000, 1),
        energy_gain=round(gain, 5),
        calibrated=request.calibrate,
    )
