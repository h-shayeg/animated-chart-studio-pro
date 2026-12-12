"""Names the material of a Raman spectrum by matching its peaks with reference bands."""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from chart_studio_api.schemas import (
    RamanAssignment,
    RamanBandMatch,
    RamanIdentifyRequest,
    RamanIdentifyResult,
    RamanMaterialMatch,
)
from chart_studio_api.services import spectrum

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


def _match(material: Material, request: RamanIdentifyRequest) -> RamanMaterialMatch | None:
    bands = _bands_in_range(material, request)
    match = spectrum.match_lines(
        [spectrum.ObservedPeak(peak.position, peak.relative_intensity) for peak in request.peaks],
        [spectrum.Line(band.shift, band.intensity) for band in bands],
        request.tolerance,
        strong=STRONG_REFERENCE_INTENSITY,
        # Two pairs, or fewer when there are fewer peaks or strong bands.
        min_pairs=lambda peaks, strong: min(2, peaks, strong),
    )
    if match is None or match.score < MIN_SCORE:
        return None
    return RamanMaterialMatch(
        name=material.name,
        formula=material.formula,
        score=round(match.score, 3),
        matches=[
            RamanBandMatch(
                peak_index=peak_index,
                reference_shift=bands[band_index].shift,
                difference=request.peaks[peak_index].position - bands[band_index].shift,
            )
            for peak_index, band_index in sorted(match.pairs.items())
        ],
        missing=match.missing,
    )


def _assign(materials: list[RamanMaterialMatch]) -> list[RamanAssignment]:
    """Gives each peak the first material that explains it."""
    ranks = spectrum.assign(
        [[match.peak_index for match in material.matches] for material in materials],
        MIN_NEW_PEAKS,
    )
    return [
        RamanAssignment(peak_index=index, material_index=rank)
        for index, rank in sorted(ranks.items())
    ]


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
