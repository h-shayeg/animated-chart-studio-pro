"""Names the material of a Raman spectrum by matching its peaks with reference bands."""

import json
import math
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from chart_studio_api.schemas import (
    RamanAssignment,
    RamanBandMatch,
    RamanIdentifyPeak,
    RamanIdentifyRequest,
    RamanIdentifyResult,
    RamanMaterialMatch,
)

LIBRARY_PATH = Path(__file__).resolve().parent.parent / "data" / "raman_references.json"

# Bands weaker than this (percent of the strongest) are left out of the matching.
MIN_REFERENCE_INTENSITY = 5.0
# The bands a material must show to count as present.
STRONG_REFERENCE_INTENSITY = 30.0
MIN_SCORE = 0.4
MAX_MATERIALS = 5
# A further material is only named when it explains at least this many peaks the first ones did not.
MIN_NEW_PEAKS = 1


class IdentifyError(ValueError):
    """Raised when a spectrum cannot be matched."""


@dataclass(frozen=True)
class Band:
    shift: float
    intensity: float


@dataclass(frozen=True)
class Material:
    name: str
    formula: str
    bands: tuple[Band, ...]


def _material(entry: dict[str, Any]) -> Material:
    return Material(
        name=str(entry["name"]),
        formula=str(entry["formula"]),
        bands=tuple(
            Band(shift=float(band["shift"]), intensity=float(band["i"])) for band in entry["bands"]
        ),
    )


@lru_cache(maxsize=1)
def load_library() -> tuple[Material, ...]:
    raw = json.loads(LIBRARY_PATH.read_text(encoding="utf-8"))
    return tuple(_material(entry) for entry in raw["materials"])


def _bands_in_range(material: Material, request: RamanIdentifyRequest) -> list[Band]:
    low = request.shift_min - request.tolerance
    high = request.shift_max + request.tolerance
    return [
        band
        for band in material.bands
        if band.intensity >= MIN_REFERENCE_INTENSITY and low <= band.shift <= high
    ]


def _pair_up(peaks: list[RamanIdentifyPeak], bands: list[Band], tolerance: float) -> dict[int, int]:
    """Pairs peaks with reference bands, closest first, each used at most once."""
    candidates = [
        (abs(peak.position - band.shift), peak_index, band_index)
        for peak_index, peak in enumerate(peaks)
        for band_index, band in enumerate(bands)
        if abs(peak.position - band.shift) <= tolerance
    ]
    candidates.sort()
    taken_peaks: set[int] = set()
    taken_bands: set[int] = set()
    pairs: dict[int, int] = {}
    for _, peak_index, band_index in candidates:
        if peak_index in taken_peaks or band_index in taken_bands:
            continue
        taken_peaks.add(peak_index)
        taken_bands.add(band_index)
        pairs[peak_index] = band_index
    return pairs


def _match(material: Material, request: RamanIdentifyRequest) -> RamanMaterialMatch | None:
    bands = _bands_in_range(material, request)
    strong = {
        index for index, band in enumerate(bands) if band.intensity >= STRONG_REFERENCE_INTENSITY
    }
    pairs = _pair_up(request.peaks, bands, request.tolerance)
    if not strong or len(pairs) < min(2, len(request.peaks), len(strong)):
        return None

    # A peak counts in proportion to how close it is to its reference band.
    closeness = {
        peak_index: max(
            0.0,
            1
            - (
                abs(request.peaks[peak_index].position - bands[band_index].shift)
                / request.tolerance
            )
            ** 2,
        )
        for peak_index, band_index in pairs.items()
    }
    strong_total = sum(bands[index].intensity for index in strong)
    strong_found = sum(
        bands[band_index].intensity * closeness[peak_index]
        for peak_index, band_index in pairs.items()
        if band_index in strong
    )
    observed_total = sum(peak.relative_intensity for peak in request.peaks)
    observed_found = sum(
        request.peaks[peak_index].relative_intensity * closeness[peak_index] for peak_index in pairs
    )
    score = math.sqrt(strong_found / strong_total * observed_found / max(observed_total, 1e-9))
    if score < MIN_SCORE:
        return None

    matched_strong = strong.intersection(pairs.values())
    return RamanMaterialMatch(
        name=material.name,
        formula=material.formula,
        score=round(score, 3),
        matches=[
            RamanBandMatch(
                peak_index=peak_index,
                reference_shift=bands[band_index].shift,
                difference=request.peaks[peak_index].position - bands[band_index].shift,
            )
            for peak_index, band_index in sorted(pairs.items())
        ],
        missing=len(strong) - len(matched_strong),
    )


def _assign(materials: list[RamanMaterialMatch]) -> list[RamanAssignment]:
    """Gives each peak the first material that explains it."""
    assigned: dict[int, RamanAssignment] = {}
    for rank, material in enumerate(materials):
        fresh = [match for match in material.matches if match.peak_index not in assigned]
        if rank > 0 and len(fresh) < MIN_NEW_PEAKS:
            continue
        for match in fresh:
            assigned[match.peak_index] = RamanAssignment(
                peak_index=match.peak_index, material_index=rank
            )
    return [assigned[index] for index in sorted(assigned)]


def identify(
    request: RamanIdentifyRequest, library: tuple[Material, ...] | None = None
) -> RamanIdentifyResult:
    if request.shift_min >= request.shift_max:
        raise IdentifyError("The smallest Raman shift must be smaller than the largest one.")
    materials = load_library() if library is None else library
    found = [match for material in materials if (match := _match(material, request)) is not None]
    found.sort(key=lambda match: match.score, reverse=True)
    top = found[:MAX_MATERIALS]
    return RamanIdentifyResult(materials=top, assignments=_assign(top))
