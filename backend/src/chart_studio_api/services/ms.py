"""Mass spectrometry: peaks, isotope clusters with their charge, the isotope pattern of a formula
and its adducts compared with the spectrum, and neutral masses from pairs of adducts.

Profile spectra (evenly sampled) have their peaks found and measured (resolution m/z / FWHM);
centroided ones are a list of peaks already. Isotope peaks of one ion stand 1.00335/z apart (the
mass difference of 13C and 12C), which gives the charge.

The isotope pattern of a formula is the convolution of its elements' isotopes (NIST abundances
and masses), grouped by the number of extra neutrons, as an instrument that does not resolve the
fine structure sees it. Each adduct of the chosen polarity is looked for: the largest peak of its
pattern must lie within the tolerance, and the relative heights of its isotope peaks are compared
with the spectrum's.
"""

import json
import math
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from importlib import resources

import numpy as np

from chart_studio_api.schemas import (
    MsAdduct,
    MsCluster,
    MsFormula,
    MsIon,
    MsIsotopePeak,
    MsNeutral,
    MsPeak,
    MsRequest,
    MsResult,
)
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array


class MsError(spectrum.SpectrumError):
    """Raised when a mass spectrum or a formula cannot be used."""


AXIS = spectrum.Axis(
    name="m/z",
    data="spectrum",
    low=0,
    high=1_000_000,
    out_of_range="The m/z values must lie between 0 and 1 000 000.",
    error=MsError,
)

# The mass difference of 13C and 12C, which spaces the isotope peaks of an ion.
ISOTOPE_SPACING = 1.0033548378
# An isotope peak s spacings from the anchor may stray this far (Da) per spacing, beyond the
# tolerance: 37Cl, 81Br and 34S stand about 0.01 Da short of two spacings. Isotope peaks are looked
# for this many spacings below and above the anchor, and one may be missing in a row.
ISOTOPE_DRIFT = 0.006
ISOTOPE_BELOW = 4
ISOTOPE_ABOVE = 10
# One more 13C makes a peak at most this share of the one before per Da of the ion's mass (all
# carbon, 1.07 % each, with room for nitrogen and noise), and never less than MIN_RISE.
RISE_PER_DA = 0.0107 / 12 * 1.3
MIN_RISE = 0.15
# Data whose tolerance at m/z 500 exceeds this (Da) has unit resolution: isotope spacings cannot
# be told from the 1 Da steps between fragments, so no clusters are formed.
CLUSTER_RESOLUTION = 0.05
# Profile data: the points are evenly spaced at least this often; and a peak stands above this
# share of the base peak as well as above the noise.
PROFILE_SHARE = 0.5
PROFILE_FLOOR = 0.0005
# Isotopologues rarer than this are dropped while patterns are built; theoretical peaks below
# this share of the largest are not compared.
PRUNE = 1e-12
PATTERN_SHARE = 0.01
MAX_ATOMS = 100_000
# At most this many peaks are listed; neutral masses are looked for among the most intense.
MAX_PEAKS = 500
MAX_PAIRS = 40
MAX_NEUTRALS = 10
# A cluster whose M+2 peak is at least this share of M is checked for Cl and Br; the pattern must
# match within this (absolute, of relative heights).
HALOGEN_SHARE = 0.25
HALOGEN_MATCH = 0.15
MAX_HALOGENS = 4


@dataclass(frozen=True)
class Adduct:
    name: str
    # Molecules in the ion, atoms added (or taken away, negative), and the charge.
    molecules: int
    change: tuple[tuple[str, int], ...]
    charge: int


ADDUCTS = {
    "positive": (
        Adduct("[M+H]+", 1, (("H", 1),), 1),
        Adduct("[M+Na]+", 1, (("Na", 1),), 1),
        Adduct("[M+K]+", 1, (("K", 1),), 1),
        Adduct("[M+NH4]+", 1, (("N", 1), ("H", 4)), 1),
        Adduct("[M]+.", 1, (), 1),
        Adduct("[M+2H]2+", 1, (("H", 2),), 2),
        Adduct("[2M+H]+", 2, (("H", 1),), 1),
        Adduct("[2M+Na]+", 2, (("Na", 1),), 1),
    ),
    "negative": (
        Adduct("[M-H]-", 1, (("H", -1),), -1),
        Adduct("[M+Cl]-", 1, (("Cl", 1),), -1),
        Adduct("[M+HCOO]-", 1, (("C", 1), ("H", 1), ("O", 2)), -1),
        Adduct("[M]-.", 1, (), -1),
        Adduct("[M-2H]2-", 1, (("H", -2),), -2),
        Adduct("[2M-H]-", 2, (("H", -1),), -1),
    ),
}
# Singly charged adducts whose pairs reveal a neutral mass.
PAIRED = {
    "positive": ("[M+H]+", "[M+Na]+", "[M+K]+", "[M+NH4]+", "[2M+H]+", "[2M+Na]+"),
    "negative": ("[M-H]-", "[M+Cl]-", "[M+HCOO]-", "[2M-H]-"),
}


# Isotopes -----------------------------------------------------------------------------------------


@lru_cache(maxsize=1)
def isotope_table() -> tuple[dict[str, list[tuple[float, float]]], float]:
    """Every element's stable isotopes (mass, abundance), with D for deuterium, and the electron's
    mass."""
    text = resources.files("chart_studio_api.data").joinpath("ms_isotopes.json").read_text()
    data = json.loads(text)
    elements = {symbol: [(m, a) for m, a in pairs] for symbol, pairs in data["elements"].items()}
    elements["D"] = [(max(m for m, _ in elements["H"]), 1.0)]
    return elements, float(data["electron"])


def electron() -> float:
    return isotope_table()[1]


def monoisotopic(symbol: str) -> float:
    """The mass of an element's most abundant isotope."""
    return max(isotope_table()[0][symbol], key=lambda pair: pair[1])[0]


def average(symbol: str) -> float:
    return sum(mass * share for mass, share in isotope_table()[0][symbol])


ELEMENT = re.compile(r"[A-Z][a-z]?")
TOKEN = re.compile(r"([A-Z][a-z]?)(\d*)|([(\[])|([)\]])(\d*)|(\s+)")


def parse_part(text: str) -> Counter[str]:
    known = isotope_table()[0]
    stack: list[Counter[str]] = [Counter()]
    position = 0
    while position < len(text):
        match = TOKEN.match(text, position)
        if match is None:
            raise MsError(f"The formula has a character it cannot read: {text[position]!r}.")
        symbol, count, opening, closing, multiplier, _ = match.groups()
        if symbol:
            if symbol not in known:
                raise MsError(f"{symbol} is not an element with stable isotopes.")
            stack[-1][symbol] += int(count) if count else 1
        elif opening:
            stack.append(Counter())
        elif closing:
            if len(stack) == 1:
                raise MsError("The formula closes a bracket it never opened.")
            group = stack.pop()
            times = int(multiplier) if multiplier else 1
            for key, value in group.items():
                stack[-1][key] += value * times
        position = match.end()
    if len(stack) != 1:
        raise MsError("The formula leaves a bracket open.")
    return stack[0]


def parse_formula(text: str) -> Counter[str]:
    """The atoms of a formula such as C8H10N4O2, Cu(NO3)2 or CuSO4.5H2O (parts joined by ".", "*"
    or "·", each with its own leading number)."""
    total: Counter[str] = Counter()
    for part in re.split(r"[.*·]", text.strip()):
        part = part.strip()
        if not part:
            continue
        lead = re.match(r"\d+", part)
        times = int(lead.group()) if lead else 1
        for key, value in parse_part(part[lead.end() :] if lead else part).items():
            total[key] += value * times
    total = Counter({key: value for key, value in total.items() if value})
    if not total:
        raise MsError("The formula has no atoms.")
    if any(value < 0 for value in total.values()):
        raise MsError("The formula cannot have a negative number of atoms.")
    if sum(total.values()) > MAX_ATOMS:
        raise MsError(f"The formula has more than {MAX_ATOMS} atoms.")
    return total


def hill(atoms: Counter[str]) -> str:
    """The formula in Hill order: C, then H and D, then the rest by symbol; without carbon, all
    by symbol."""
    order = sorted(atoms)
    if "C" in atoms:
        order = ["C", *[s for s in ("H", "D") if s in atoms]] + [
            s for s in order if s not in ("C", "H", "D")
        ]
    return "".join(f"{s}{atoms[s] if atoms[s] > 1 else ''}" for s in order)


Distribution = dict[int, tuple[float, float]]


def combine(first: Distribution, second: Distribution) -> Distribution:
    """The distribution of the sum: by extra neutrons, the probability and the mean mass."""
    found: dict[int, list[float]] = {}
    for shift_a, (share_a, mass_a) in first.items():
        for shift_b, (share_b, mass_b) in second.items():
            share = share_a * share_b
            if share < PRUNE:
                continue
            slot = found.setdefault(shift_a + shift_b, [0.0, 0.0])
            slot[0] += share
            slot[1] += share * (mass_a + mass_b)
    return {shift: (share, weighted / share) for shift, (share, weighted) in found.items()}


def power(single: Distribution, count: int) -> Distribution:
    result: Distribution = {0: (1.0, 0.0)}
    base = single
    while count:
        if count & 1:
            result = combine(result, base)
        count >>= 1
        if count:
            base = combine(base, base)
    return result


def pattern(atoms: Counter[str]) -> list[tuple[int, float, float]]:
    """The isotope pattern of a neutral composition: (extra neutrons, abundance, mean mass) from
    the lightest, abundances summing to 1."""
    elements = isotope_table()[0]
    total: Distribution = {0: (1.0, 0.0)}
    for symbol, count in atoms.items():
        light = monoisotopic(symbol)
        single = {round(mass - light): (share, mass) for mass, share in elements[symbol]}
        total = combine(total, power(single, count))
    whole = sum(share for share, _ in total.values())
    return sorted((shift, share / whole, mass) for shift, (share, mass) in total.items())


def ion_atoms(atoms: Counter[str], adduct: Adduct) -> Counter[str] | None:
    """The atoms of the ion, or None when the molecule lacks what the adduct takes away."""
    ion = Counter({key: value * adduct.molecules for key, value in atoms.items()})
    for symbol, change in adduct.change:
        ion[symbol] += change
    if any(value < 0 for value in ion.values()):
        return None
    return Counter({key: value for key, value in ion.items() if value})


def ion_pattern(atoms: Counter[str], charge: int) -> list[tuple[int, float, float]]:
    """(extra neutrons, m/z, abundance relative to the largest) of an ion with these atoms and
    charge; 0 extra neutrons is the monoisotopic peak."""
    lines = pattern(atoms)
    top = max(share for _, share, _ in lines)
    return [
        (shift, (mass - charge * electron()) / abs(charge), share / top)
        for shift, share, mass in lines
        if share / top >= PATTERN_SHARE
    ]


def ion_mz(atoms: Counter[str], charge: int) -> float:
    mass = sum(monoisotopic(symbol) * count for symbol, count in atoms.items())
    return (mass - charge * electron()) / abs(charge)


# Peaks --------------------------------------------------------------------------------------------


@dataclass
class Peak:
    mz: float
    intensity: float
    width: float | None
    charge: int | None = None
    cluster: int | None = None


def looks_profile(x: Array) -> bool:
    """Profile data is sampled evenly, or with a spacing that changes slowly along m/z; centroids
    stand where the ions are."""
    if len(x) < 50:
        return False
    gaps = np.diff(x)
    ratios = gaps[1:] / gaps[:-1]
    return float(np.mean((ratios > 0.8) & (ratios < 1.25))) >= PROFILE_SHARE


def find(x: Array, y: Array, mode: str) -> tuple[list[Peak], float]:
    """The peaks, and the floor they had to clear."""
    if mode == "centroid":
        return [Peak(float(m), float(i), None) for m, i in zip(x, y, strict=True) if i > 0], 0.0
    floor = max(spectrum.detection_floor(y), PROFILE_FLOOR * float(y.max()))
    found = spectrum.find_peaks(
        x, y, floor=floor, min_prominence=0.0, min_distance=2 * spectrum.step(x)
    )
    return [Peak(p.position, p.height, p.fwhm) for p in found if p.height >= floor], floor


def tolerance_at(request: MsRequest, mz: float) -> float:
    if request.tolerance_unit == "da":
        return request.tolerance
    return request.tolerance * 1e-6 * mz


def nearest(peaks: list[Peak], positions: Array, target: float, within: float) -> int | None:
    index = int(np.searchsorted(positions, target))
    best: int | None = None
    for candidate in (index - 1, index):
        if not 0 <= candidate < len(peaks):
            continue
        distance = abs(positions[candidate] - target)
        if distance <= within and (best is None or distance < abs(positions[best] - target)):
            best = candidate
    return best


def halogens(shares: list[float]) -> str | None:
    """The chlorine and bromine whose pattern fits the M+2, M+4 ... heights relative to M."""
    best: tuple[float, str] | None = None
    for total in range(1, MAX_HALOGENS + 1):
        for bromine in range(total + 1):
            atoms = Counter({"Br": bromine, "Cl": total - bromine})
            atoms = Counter({k: v for k, v in atoms.items() if v})
            lines = pattern(atoms)
            light = next(share for shift, share, _ in lines if shift == 0)
            expected = {shift // 2: share / light for shift, share, _ in lines if shift > 0}
            error = max(
                abs((shares[k - 1] if k - 1 < len(shares) else 0.0) - expected.get(k, 0.0))
                for k in range(1, max(len(shares), max(expected)) + 1)
            )
            if error <= HALOGEN_MATCH * max(1.0, shares[0]) and (best is None or error < best[0]):
                best = (error, hill(atoms))
    return best[1] if best else None


def chain(
    peaks: list[Peak],
    positions: Array,
    taken: list[bool],
    start: int,
    charge: int,
    request: MsRequest,
) -> dict[int, int]:
    """The isotope peaks around `start` for one charge: shift (in spacings, from the lowest) to
    peak index."""
    spacing = ISOTOPE_SPACING / charge
    anchor = peaks[start].mz
    found: dict[int, int] = {0: start}
    for direction, reach in ((1, ISOTOPE_ABOVE), (-1, ISOTOPE_BELOW)):
        missing = 0
        for step in range(1, reach + 1):
            shift = direction * step
            target = anchor + shift * spacing
            within = tolerance_at(request, target) + ISOTOPE_DRIFT * step / charge
            index = nearest(peaks, positions, target, within)
            if index is None or taken[index]:
                missing += 1
                if missing == 2:
                    break
                continue
            missing = 0
            found[shift] = index
    # One more 13C cannot make a peak much taller than the one before it: drop what breaks that.
    rise = max(MIN_RISE, RISE_PER_DA * anchor * charge)
    while True:
        lowest = min(found)
        broken = next(
            (
                shift
                for shift in sorted(found)
                if (shift - lowest) % 2 == 1
                and shift - 1 in found
                and peaks[found[shift]].intensity > rise * peaks[found[shift - 1]].intensity
            ),
            None,
        )
        if broken is None:
            break
        if broken <= 0:
            found = {k: v for k, v in found.items() if k >= broken}
        else:
            found = {k: v for k, v in found.items() if k < broken}
    lowest = min(found)
    return {shift - lowest: index for shift, index in sorted(found.items())}


def cluster(peaks: list[Peak], request: MsRequest) -> list[MsCluster]:
    """Groups the isotope peaks of each ion and gives them its charge: for each peak, the most
    intense first, the charge whose spacing gathers the most peaks around it."""
    if tolerance_at(request, 500.0) > CLUSTER_RESOLUTION:
        return []
    positions = np.array([peak.mz for peak in peaks])
    taken = [False] * len(peaks)
    clusters: list[MsCluster] = []
    for start in sorted(range(len(peaks)), key=lambda i: -peaks[i].intensity):
        if taken[start]:
            continue
        best: tuple[dict[int, int], int] | None = None
        for charge in range(1, request.max_charge + 1):
            members = chain(peaks, positions, taken, start, charge, request)
            if len(members) > 1 and (best is None or len(members) > len(best[0])):
                best = (members, charge)
        if best is None:
            continue
        members, charge = best
        index = len(clusters)
        for member in members.values():
            taken[member] = True
            peaks[member].charge = charge
            peaks[member].cluster = index
        mono = peaks[members[0]]
        even = [
            peaks[members[shift]].intensity / mono.intensity if shift in members else 0.0
            for shift in range(2, max(members) + 1, 2)
        ]
        clusters.append(
            MsCluster(
                mz=mono.mz,
                charge=charge,
                peaks=len(members),
                intensity=float(sum(peaks[member].intensity for member in members.values())),
                halogens=halogens(even) if even and even[0] >= HALOGEN_SHARE else None,
            )
        )
    return clusters


# Formulas and adducts -----------------------------------------------------------------------------


def compare(
    expected: list[tuple[int, float, float]],
    peaks: list[Peak],
    positions: Array,
    request: MsRequest,
) -> tuple[list[MsIsotopePeak], bool, float | None, float | None, float | None]:
    """Each expected isotope peak with the observed one; whether the largest was found; the error
    of the monoisotopic peak (or of the largest); how well the relative heights match (0 to 1);
    and the observed intensity of the largest."""
    top = max(range(len(expected)), key=lambda i: expected[i][2])
    matched = [nearest(peaks, positions, mz, tolerance_at(request, mz)) for _, mz, _ in expected]
    anchor = matched[top]
    base = peaks[anchor].intensity if anchor is not None else 0.0
    rows: list[MsIsotopePeak] = []
    observed: list[float] = []
    for (_, mz, share), index in zip(expected, matched, strict=True):
        peak = peaks[index] if index is not None and anchor is not None else None
        observed.append(peak.intensity / base if peak else 0.0)
        rows.append(
            MsIsotopePeak(
                mz=mz,
                relative=share,
                observed_mz=peak.mz if peak else None,
                observed_relative=peak.intensity / base if peak else None,
                error_ppm=(peak.mz - mz) / mz * 1e6 if peak else None,
            )
        )
    if anchor is None:
        return rows, False, None, None, None
    theory = np.array([share for _, _, share in expected])
    seen = np.array(observed)
    scale = float(seen @ theory / (theory @ theory))
    score = 1 - float(np.abs(seen - scale * theory).sum() / (seen.sum() + scale * theory.sum()))
    mono = next((i for i, (shift, _, _) in enumerate(expected) if shift == 0), top)
    error = rows[mono].error_ppm if rows[mono].error_ppm is not None else rows[top].error_ppm
    return rows, True, error, max(0.0, score), base


def formula_result(text: str, peaks: list[Peak], positions: Array, request: MsRequest) -> MsFormula:
    atoms = parse_formula(text)
    adducts: list[MsAdduct] = []
    for adduct in ADDUCTS[request.polarity]:
        ion = ion_atoms(atoms, adduct)
        if ion is None:
            continue
        expected = ion_pattern(ion, adduct.charge)
        rows, found, error, score, intensity = compare(expected, peaks, positions, request)
        adducts.append(
            MsAdduct(
                name=adduct.name,
                charge=adduct.charge,
                mz=ion_mz(ion, adduct.charge),
                pattern=rows,
                found=found,
                error_ppm=error,
                score=score,
                intensity=intensity,
            )
        )
    seen = [i for i, adduct in enumerate(adducts) if adduct.found]
    best = max(
        seen, key=lambda i: (adducts[i].score or 0.0, adducts[i].intensity or 0.0), default=None
    )
    return MsFormula(
        formula=hill(atoms),
        monoisotopic_mass=sum(monoisotopic(s) * n for s, n in atoms.items()),
        average_mass=sum(average(s) * n for s, n in atoms.items()),
        adducts=adducts,
        best=best,
    )


def adduct_offset(adduct: Adduct) -> float:
    """What the adduct adds to M (or 2M) in m/z, for a singly charged ion."""
    change = sum(monoisotopic(symbol) * count for symbol, count in adduct.change)
    return change - adduct.charge * electron()


def neutral_masses(peaks: list[Peak], request: MsRequest) -> list[MsNeutral]:
    """Neutral masses on which two or more singly charged peaks agree as different adducts."""
    adducts = [a for a in ADDUCTS[request.polarity] if a.name in PAIRED[request.polarity]]
    singles = [p for p in peaks if p.charge in (None, 1)]
    # Only the monoisotopic peak of a cluster speaks for its ion.
    firsts: dict[int, Peak] = {}
    for peak in singles:
        if peak.cluster is not None and (
            peak.cluster not in firsts or peak.mz < firsts[peak.cluster].mz
        ):
            firsts[peak.cluster] = peak
    ions = [p for p in singles if p.cluster is None] + list(firsts.values())
    ions = sorted(ions, key=lambda p: -p.intensity)[:MAX_PAIRS]
    candidates: list[tuple[float, tuple[str, Peak], tuple[str, Peak]]] = []
    for a in ions:
        for b in ions:
            if b.mz <= a.mz:
                continue
            for first in adducts:
                for second in adducts:
                    if first is second:
                        continue
                    mass_a = (a.mz - adduct_offset(first)) / first.molecules
                    mass_b = (b.mz - adduct_offset(second)) / second.molecules
                    if abs(mass_a - mass_b) <= tolerance_at(request, b.mz):
                        candidates.append(
                            ((mass_a + mass_b) / 2, (first.name, a), (second.name, b))
                        )
    candidates.sort(key=lambda item: item[0])
    groups: list[list[tuple[float, tuple[str, Peak], tuple[str, Peak]]]] = []
    for candidate in candidates:
        if groups and candidate[0] - groups[-1][-1][0] <= tolerance_at(request, candidate[0]):
            groups[-1].append(candidate)
        else:
            groups.append([candidate])
    monomers = {a.name for a in adducts if a.molecules == 1}
    found: list[MsNeutral] = []
    for group in groups:
        # A dimer is believed only beside an ion of the molecule itself: the pair [M+H]+ and
        # [M+Na]+ also fits [2M+H]+ and [2M+Na]+ of half the mass.
        if not any(name in monomers for _, *pairs in group for name, _ in pairs):
            continue
        named: dict[float, MsIon] = {}
        for _, *pairs in group:
            for name, peak in pairs:
                named.setdefault(peak.mz, MsIon(name=name, mz=peak.mz, intensity=peak.intensity))
        mass = float(np.mean([item[0] for item in group]))
        found.append(MsNeutral(mass=mass, ions=sorted(named.values(), key=lambda ion: ion.mz)))
    found.sort(key=lambda n: (-len(n.ions), -sum(ion.intensity for ion in n.ions)))
    return found[:MAX_NEUTRALS]


# The analysis -------------------------------------------------------------------------------------


def significant(values: Array, figures: int = 6) -> list[float]:
    """The values to this many figures of the largest, so a saved spectrum stays small."""
    largest = float(np.abs(values).max()) if len(values) else 0.0
    decimals = max(0, figures - 1 - math.floor(math.log10(largest))) if largest else 0
    return [float(value) for value in np.round(values, decimals)]


def analyze(request: MsRequest) -> MsResult:
    if len(request.mz) != len(request.intensity):
        raise MsError("The m/z and intensity columns must have the same length.")
    x, y = spectrum.prepare(AXIS, request.mz, request.intensity)
    if float(y.max()) <= 0:
        raise MsError("The spectrum has no positive intensity.")
    mode = request.mode
    if mode == "auto":
        mode = "profile" if looks_profile(x) else "centroid"
    peaks, floor = find(x, y, mode)
    if not peaks:
        raise MsError("No peak stands out of the noise.")
    positions = np.array([peak.mz for peak in peaks])
    clusters = cluster(peaks, request)
    base = max(peaks, key=lambda peak: peak.intensity)
    shown = [p for p in peaks if p.intensity >= request.min_intensity / 100 * base.intensity]
    shown = sorted(sorted(shown, key=lambda p: -p.intensity)[:MAX_PEAKS], key=lambda p: p.mz)
    formula = (
        formula_result(request.formula, peaks, positions, request)
        if request.formula and request.formula.strip()
        else None
    )
    return MsResult(
        mz=np.round(x, 6).tolist(),
        intensity=significant(y),
        mode=mode,
        polarity=request.polarity,
        floor=floor,
        base_mz=base.mz,
        base_intensity=base.intensity,
        peaks=[
            MsPeak(
                mz=p.mz,
                intensity=p.intensity,
                relative=100 * p.intensity / base.intensity,
                width=p.width,
                resolution=p.mz / p.width if p.width else None,
                charge=p.charge,
                cluster=p.cluster,
            )
            for p in shown
        ],
        found=len(peaks),
        clusters=clusters,
        neutral_masses=neutral_masses(peaks, request),
        formula=formula,
        tolerance=request.tolerance,
        tolerance_unit=request.tolerance_unit,
        min_intensity=request.min_intensity,
        max_charge=request.max_charge,
    )
