"""Photoluminescence analysis: the emission bands, fitted on the photon-energy axis, with their
positions and widths in nm and in eV, and the light that is not emission named.

Emission bands have their shape on the energy axis, not on the wavelength axis. A spectrum
measured per nanometre becomes one per electronvolt by the Jacobian conversion,
I(E) = I(lambda) lambda^2 / hc (Mooney and Kambhampati, J. Phys. Chem. Lett. 2013, 4, 3316), and
the bands are fitted there. The steps every spectrum shares come from `spectrum.py`.
"""

from dataclasses import dataclass
from typing import Literal

import numpy as np

from chart_studio_api.schemas import PlBand, PlRequest, PlResult
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array, BandShape

HC = spectrum.HC
# The dark level of a detector is read as this percentile of the smoothed spectrum.
OFFSET_PERCENTILE = 5
# Light within this many nm of the excitation wavelength, or of twice it, is not emission.
ARTIFACT_HALF_WIDTH = 10.0


class PlError(spectrum.SpectrumError):
    """Raised when a spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="wavelength",
    data="spectrum",
    low=100,
    high=3500,
    out_of_range="The wavelengths must lie between 100 and 3500 nm.",
    error=PlError,
)


def energy_width(position: float, fwhm: float) -> float:
    """The width in eV of a band `fwhm` nm wide at `position` nm."""
    low = max(position - fwhm / 2, 1e-9)
    return HC / low - HC / (position + fwhm / 2)


def wavelength_width(energy: float, width: float) -> float:
    """The width in nm of a band `width` eV wide at `energy` eV."""
    low = max(energy - width / 2, 1e-9)
    return HC / low - HC / (energy + width / 2)


def excluded_ranges(wavelength: Array, excitation: float | None) -> list[tuple[float, float]]:
    """The ranges of the scattered excitation light and of its second order that the spectrum
    reaches."""
    if excitation is None:
        return []
    ranges = []
    for centre in (excitation, 2 * excitation):
        low, high = centre - ARTIFACT_HALF_WIDTH, centre + ARTIFACT_HALF_WIDTH
        if high >= wavelength[0] and low <= wavelength[-1]:
            ranges.append((low, high))
    return ranges


Artifact = Literal["excitation", "second_order"]


def artifact_of(position: float, excitation: float | None) -> Artifact | None:
    if excitation is None:
        return None
    if abs(position - excitation) <= ARTIFACT_HALF_WIDTH:
        return "excitation"
    if abs(position - 2 * excitation) <= ARTIFACT_HALF_WIDTH:
        return "second_order"
    return None


def baseline_of(wavelength: Array, values: Array, request: PlRequest) -> Array:
    if request.baseline_method == "none":
        return np.zeros_like(values)
    if request.baseline_method == "offset":
        return np.full_like(values, float(np.percentile(values, OFFSET_PERCENTILE)))
    return spectrum.arpls_baseline(wavelength, values, request.baseline_smoothness)


@dataclass(frozen=True)
class Fit:
    """Fitted bands, each as (height, centre, width) on the fit axis, and the curves of each band
    on the wavelength axis (per nm) and on the energy axis (per eV)."""

    bands: list[spectrum.Band]
    components: Array
    components_energy: Array
    r_squared: float


def fit_emission(
    wavelength: Array,
    corrected: Array,
    energy: Array,
    energy_intensity: Array,
    jacobian: Array,
    peaks: list[spectrum.Peak],
    outside: Array,
    request: PlRequest,
) -> Fit | None:
    """Fits a band of the chosen shape at each emission peak, on the chosen axis, leaving out
    the excitation light; None when nothing could be fitted."""
    shape: BandShape = "lorentzian" if request.band_shape == "lorentzian" else "gaussian"
    if request.fit_axis == "energy":
        x, y = energy, energy_intensity
        kept = outside[::-1]
        starts = [
            spectrum.Peak(
                index=peak.index,
                position=HC / peak.position,
                height=peak.height * float(np.interp(peak.position, wavelength, jacobian)),
                fwhm=energy_width(peak.position, peak.fwhm),
            )
            for peak in peaks
        ]
    else:
        x, y, kept, starts = wavelength, corrected, outside, peaks
    result = spectrum.fit_bands(x[kept], y[kept], starts, shape)
    if result is None:
        return None
    bands, curve = result
    total = float(np.sum((y[kept] - y[kept].mean()) ** 2))
    residual = float(np.sum((y[kept] - curve) ** 2))
    curves = np.array(
        [spectrum.band_curves(shape, x, np.array([b.height, b.position, b.fwhm])) for b in bands]
    )
    if request.fit_axis == "energy":
        # Back to per nanometre, on the wavelength axis.
        on_wavelength = curves[:, ::-1] / jacobian
        on_energy = curves
    else:
        on_wavelength = curves
        on_energy = (curves * jacobian)[:, ::-1]
    return Fit(
        bands=bands,
        components=on_wavelength,
        components_energy=on_energy,
        r_squared=1 - residual / total if total > 0 else 1.0,
    )


def measured_area(wavelength: Array, corrected: Array, peak: spectrum.Peak) -> float:
    """The area of a peak that was not fitted: under the corrected spectrum within one width of
    its top, which holds nearly all of a Gaussian band."""
    inside = np.abs(wavelength - peak.position) <= peak.fwhm
    return float(np.trapezoid(np.clip(corrected[inside], 0, None), wavelength[inside]))


def analyze(request: PlRequest) -> PlResult:
    wavelength, intensity = spectrum.prepare(AXIS, request.wavelength, request.intensity)
    despiked, spikes = (
        spectrum.despike(intensity, request.despike_threshold)
        if request.despike
        else (intensity, 0)
    )
    smoothed = spectrum.smooth(despiked, request.smoothing_window)
    baseline = baseline_of(wavelength, smoothed, request)
    corrected = smoothed - baseline
    excluded = excluded_ranges(wavelength, request.excitation_wavelength)
    outside = np.ones(wavelength.size, dtype=bool)
    for low, high in excluded:
        outside &= (wavelength < low) | (wavelength > high)

    # The Jacobian, scaled to 1 at the top of the emission so heights keep their size there.
    emission = np.where(outside, corrected, -np.inf)
    top = float(wavelength[int(np.argmax(emission))]) if outside.any() else float(wavelength[0])
    jacobian = (wavelength / top) ** 2
    energy = HC / wavelength[::-1]
    energy_intensity = (corrected * jacobian)[::-1]

    found = spectrum.find_peaks(
        wavelength,
        corrected,
        floor=spectrum.detection_floor(despiked),
        min_prominence=request.min_prominence,
        min_distance=request.min_distance,
    )
    light = [peak for peak in found if artifact_of(peak.position, request.excitation_wavelength)]
    peaks = [peak for peak in found if peak not in light]
    fit = None
    if peaks and request.band_shape != "none":
        fit = fit_emission(
            wavelength, corrected, energy, energy_intensity, jacobian, peaks, outside, request
        )
    shape: BandShape = "lorentzian" if request.band_shape == "lorentzian" else "gaussian"

    bands: list[PlBand] = []
    if fit is not None:
        for found_band in fit.bands:
            if request.fit_axis == "energy":
                position = HC / found_band.position
                width_nm = wavelength_width(found_band.position, found_band.fwhm)
                width_ev = found_band.fwhm
                height = found_band.height / float((position / top) ** 2)
            else:
                position = found_band.position
                width_nm = found_band.fwhm
                width_ev = energy_width(found_band.position, found_band.fwhm)
                height = found_band.height
            bands.append(
                PlBand(
                    position=position,
                    energy=HC / position,
                    height=height,
                    relative_intensity=0.0,
                    fwhm=width_nm,
                    fwhm_energy=width_ev,
                    area=spectrum.band_area(shape, found_band.height, found_band.fwhm),
                    area_percent=0.0,
                    fitted=True,
                    artifact=None,
                )
            )
    else:
        bands = [
            PlBand(
                position=peak.position,
                energy=HC / peak.position,
                height=peak.height,
                relative_intensity=0.0,
                fwhm=peak.fwhm,
                fwhm_energy=energy_width(peak.position, peak.fwhm),
                area=measured_area(wavelength, corrected, peak),
                area_percent=0.0,
                fitted=False,
                artifact=None,
            )
            for peak in peaks
        ]
    tallest = max((item.height for item in bands), default=0.0)
    total_area = sum(item.area for item in bands)
    for item in bands:
        item.relative_intensity = item.height / tallest * 100 if tallest > 0 else 0.0
        item.area_percent = item.area / total_area * 100 if total_area > 0 else 0.0
    for peak in light:
        bands.append(
            PlBand(
                position=peak.position,
                energy=HC / peak.position,
                height=peak.height,
                relative_intensity=peak.height / tallest * 100 if tallest > 0 else 0.0,
                fwhm=peak.fwhm,
                fwhm_energy=energy_width(peak.position, peak.fwhm),
                area=measured_area(wavelength, corrected, peak),
                area_percent=0.0,
                fitted=False,
                artifact=artifact_of(peak.position, request.excitation_wavelength),
            )
        )
    bands.sort(key=lambda item: item.position)

    return PlResult(
        wavelength=wavelength.tolist(),
        despiked=despiked.tolist(),
        spikes=spikes,
        smoothed=smoothed.tolist(),
        baseline=baseline.tolist(),
        corrected=corrected.tolist(),
        energy=energy.tolist(),
        energy_intensity=energy_intensity.tolist(),
        fit_axis=request.fit_axis,
        band_shape=request.band_shape,
        fit=[] if fit is None else fit.components.sum(axis=0).tolist(),
        components=[] if fit is None else fit.components.tolist(),
        fit_energy=[] if fit is None else fit.components_energy.sum(axis=0).tolist(),
        components_energy=[] if fit is None else fit.components_energy.tolist(),
        r_squared=None if fit is None else fit.r_squared,
        bands=bands,
        integrated=float(np.trapezoid(np.where(outside, corrected, 0.0), wavelength)),
        excluded=[[low, high] for low, high in excluded],
    )
