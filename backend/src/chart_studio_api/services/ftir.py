"""Infrared (FTIR) spectrum analysis: absorbance, baseline, peaks and functional groups.

The steps are those of `spectrum`. What belongs to FTIR is here: transmittance is turned into
absorbance, so peaks point up and their heights follow the amount of what absorbs (Beer-Lambert),
and each peak is offered the functional groups whose bands it falls in, from a table of group
frequencies (`data/ftir_groups.json`).
"""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np

from chart_studio_api.schemas import FtirGroup, FtirPeak, FtirRequest, FtirResult
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array

LIBRARY_PATH = Path(__file__).resolve().parent.parent / "data" / "ftir_groups.json"
# A transmittance of zero or less has no absorbance; it is read as this much: 0.01 % of the
# light through.
MAX_ABSORBANCE = 4.0
# At most this many groups are offered for one peak.
MAX_GROUPS_PER_PEAK = 4


class FtirError(spectrum.SpectrumError):
    """Raised when a spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="wavenumber",
    data="spectrum",
    low=0,
    high=15_000,
    out_of_range="The wavenumbers must lie between 0 and 15000 cm-1.",
    error=FtirError,
)


@lru_cache(maxsize=1)
def load_library() -> tuple[FtirGroup, ...]:
    raw = json.loads(LIBRARY_PATH.read_text(encoding="utf-8"))
    return tuple(FtirGroup.model_validate(entry) for entry in raw["groups"])


@dataclass(frozen=True)
class Absorbance:
    values: Array
    # Points whose transmittance was zero or less.
    clipped: int


def to_absorbance(y: Array, kind: str) -> Absorbance:
    """The data as absorbance, A = -log10(T), with T as a fraction."""
    if kind == "absorbance":
        return Absorbance(y.copy(), 0)
    fraction = y / 100 if kind == "transmittance_percent" else y.copy()
    dark = fraction <= 10**-MAX_ABSORBANCE
    safe = np.where(dark, 10**-MAX_ABSORBANCE, fraction)
    return Absorbance(np.asarray(-np.log10(safe), dtype=np.float64), int(dark.sum()))


# The usual shapes of bands, and the widest band (FWHM, cm-1) of each in the mid-infrared.
SHAPES = ("sharp", "medium", "broad", "very broad")
SHAPE_LIMITS = (40.0, 120.0, 300.0)


def shape_of(fwhm: float) -> int:
    """Which of SHAPES a band of this width is, as its place in the list."""
    return sum(fwhm >= limit for limit in SHAPE_LIMITS)


def groups_for(
    position: float, fwhm: float, tolerance: float, library: tuple[FtirGroup, ...]
) -> list[str]:
    """The groups whose band could hold a peak at `position`, most likely first.

    A group is offered when the peak lies in its range, or no further than `tolerance` from it.
    Groups whose bands have the peak's shape come first (a sharp C-H stretch before the very
    broad O-H of acids), then those whose range holds the peak, then the narrower, more telling
    ranges."""
    observed = shape_of(fwhm)
    candidates = []
    for group in library:
        outside = max(group.low - position, position - group.high, 0.0)
        if outside <= tolerance:
            mismatch = abs(SHAPES.index(group.shape) - observed)
            candidates.append((mismatch, outside, group.high - group.low, group.id))
    candidates.sort()
    return [candidate[-1] for candidate in candidates[:MAX_GROUPS_PER_PEAK]]


def analyze(request: FtirRequest, library: tuple[FtirGroup, ...] | None = None) -> FtirResult:
    groups = load_library() if library is None else library
    wavenumber, intensity = spectrum.prepare(AXIS, request.wavenumber, request.intensity)
    absorbance = to_absorbance(intensity, request.y_kind)
    smoothed = spectrum.smooth(absorbance.values, request.smoothing_window)
    if request.baseline_method == "none":
        baseline = np.zeros_like(smoothed)
    elif request.baseline_method == "arpls":
        baseline = spectrum.arpls_baseline(wavenumber, smoothed, request.baseline_smoothness)
    else:
        baseline = spectrum.rubberband_baseline(wavenumber, smoothed)
    corrected = smoothed - baseline
    found = spectrum.find_peaks(
        wavenumber,
        corrected,
        floor=spectrum.detection_floor(absorbance.values),
        min_prominence=request.min_prominence,
        min_distance=request.min_distance,
    )
    tallest = max((peak.height for peak in found), default=0.0)
    peaks = [
        FtirPeak(
            position=peak.position,
            height=peak.height,
            relative_intensity=peak.height / tallest * 100 if tallest > 0 else 0.0,
            fwhm=peak.fwhm,
            transmittance=_transmittance(intensity[peak.index], request.y_kind),
            groups=groups_for(peak.position, peak.fwhm, request.tolerance, groups),
        )
        for peak in found
    ]
    named = {group_id for peak in peaks for group_id in peak.groups}
    return FtirResult(
        y_kind=request.y_kind,
        wavenumber=wavenumber.tolist(),
        absorbance=absorbance.values.tolist(),
        smoothed=smoothed.tolist(),
        baseline=baseline.tolist(),
        corrected=corrected.tolist(),
        clipped=absorbance.clipped,
        peaks=peaks,
        groups=[group for group in groups if group.id in named],
    )


def _transmittance(value: float, kind: str) -> float | None:
    if kind == "transmittance_percent":
        return float(value)
    if kind == "transmittance":
        return float(value) * 100
    return None
