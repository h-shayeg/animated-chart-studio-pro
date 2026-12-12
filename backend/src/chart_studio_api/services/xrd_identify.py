"""Names the material of an XRD pattern by matching its peaks with reference patterns."""

import json
import math
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from chart_studio_api.schemas import (
    PeakAssignment,
    PeakMatch,
    PhaseMatch,
    XrdIdentifyRequest,
    XrdIdentifyResult,
)
from chart_studio_api.services import spectrum

LIBRARY_PATH = Path(__file__).resolve().parent.parent / "data" / "xrd_references.json"

# Reflections weaker than this (percent of the strongest) are left out of the matching.
MIN_REFERENCE_INTENSITY = 5.0
# The lines a material must show to count as present.
STRONG_REFERENCE_INTENSITY = 15.0
MIN_SCORE = 0.4
MAX_PHASES = 5
# A second material is only added when it explains at least this many peaks the first ones did not.
MIN_NEW_PEAKS = 2


class IdentifyError(ValueError):
    """Raised when a pattern cannot be matched."""


@dataclass(frozen=True)
class Reflection:
    d_spacing: float
    intensity: float
    hkl: tuple[tuple[int, ...], ...]


@dataclass(frozen=True)
class Phase:
    name: str
    formula: str
    space_group: str
    reflections: tuple[Reflection, ...]


def _phase(entry: dict[str, Any]) -> Phase:
    reflections = tuple(
        Reflection(
            d_spacing=float(line["d"]),
            intensity=float(line["i"]),
            hkl=tuple(tuple(int(index) for index in family) for family in line["hkl"]),
        )
        for line in entry["reflections"]
    )
    return Phase(
        name=str(entry["name"]),
        formula=str(entry["formula"]),
        space_group=str(entry["space_group"]),
        reflections=reflections,
    )


@lru_cache(maxsize=1)
def load_library() -> tuple[Phase, ...]:
    raw = json.loads(LIBRARY_PATH.read_text(encoding="utf-8"))
    return tuple(_phase(entry) for entry in raw["phases"])


def _two_theta(d_spacing: float, wavelength: float) -> float | None:
    ratio = wavelength / (2 * d_spacing)
    if ratio >= 1:
        return None
    return 2 * math.degrees(math.asin(ratio))


def _lines_in_range(phase: Phase, request: XrdIdentifyRequest) -> list[tuple[float, Reflection]]:
    low = request.two_theta_min - request.tolerance
    high = request.two_theta_max + request.tolerance
    lines: list[tuple[float, Reflection]] = []
    for reflection in phase.reflections:
        if reflection.intensity < MIN_REFERENCE_INTENSITY:
            continue
        angle = _two_theta(reflection.d_spacing, request.wavelength)
        if angle is not None and low <= angle <= high:
            lines.append((angle, reflection))
    return lines


def _match_phase(phase: Phase, request: XrdIdentifyRequest) -> PhaseMatch | None:
    lines = _lines_in_range(phase, request)
    match = spectrum.match_lines(
        [spectrum.ObservedPeak(peak.position, peak.relative_intensity) for peak in request.peaks],
        [spectrum.Line(angle, reflection.intensity) for angle, reflection in lines],
        request.tolerance,
        strong=STRONG_REFERENCE_INTENSITY,
        # Two pairs, or one when there is only one peak.
        min_pairs=lambda peaks, strong: min(2, peaks),
    )
    if match is None or match.score < MIN_SCORE:
        return None
    return PhaseMatch(
        name=phase.name,
        formula=phase.formula,
        space_group=phase.space_group,
        score=round(match.score, 3),
        matches=[
            PeakMatch(
                peak_index=peak_index,
                hkl=[list(hkl) for hkl in lines[line_index][1].hkl],
                reference_two_theta=lines[line_index][0],
                difference=request.peaks[peak_index].position - lines[line_index][0],
            )
            for peak_index, line_index in sorted(match.pairs.items())
        ],
        missing=match.missing,
    )


def _assign(phases: list[PhaseMatch]) -> list[PeakAssignment]:
    """Gives each peak the indices of the first material that explains it."""
    ranks = spectrum.assign(
        [[match.peak_index for match in phase.matches] for phase in phases], MIN_NEW_PEAKS
    )
    hkl = {
        (rank, match.peak_index): match.hkl
        for rank, phase in enumerate(phases)
        for match in phase.matches
    }
    return [
        PeakAssignment(peak_index=index, phase_index=rank, hkl=hkl[rank, index])
        for index, rank in sorted(ranks.items())
    ]


def identify(
    request: XrdIdentifyRequest, library: tuple[Phase, ...] | None = None
) -> XrdIdentifyResult:
    if request.two_theta_min >= request.two_theta_max:
        raise IdentifyError("The smallest angle must be smaller than the largest angle.")
    phases = load_library() if library is None else library
    found = [match for phase in phases if (match := _match_phase(phase, request)) is not None]
    found.sort(key=lambda match: match.score, reverse=True)
    top = found[:MAX_PHASES]
    return XrdIdentifyResult(phases=top, assignments=_assign(top))
