"""The shared steps of every spectrum tool, on synthetic spectra whose answers are known."""

import math
from collections.abc import Callable

import numpy as np
import pytest

from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import (
    Array,
    Axis,
    Band,
    BandShape,
    Line,
    ObservedPeak,
    Peak,
)

Curve = Callable[[Array, float, float, float], Array]

RNG_SEED = 7


class ToolError(spectrum.SpectrumError):
    pass


AXIS = Axis(
    name="wavenumber",
    data="spectrum",
    low=0,
    high=5000,
    out_of_range="The wavenumbers must lie between 0 and 5000 cm-1.",
    error=ToolError,
)


def gaussian(x: Array, centre: float, height: float, fwhm: float) -> Array:
    return height * np.exp(-4 * math.log(2) * ((x - centre) / fwhm) ** 2)


def lorentzian(x: Array, centre: float, height: float, fwhm: float) -> Array:
    return height / (1 + ((x - centre) / (fwhm / 2)) ** 2)


# prepare ----------------------------------------------------------------------------------------


def test_prepare_sorts_the_points_by_x() -> None:
    x, y = spectrum.prepare(AXIS, [300.0, 100.0, 200.0], [3.0, 1.0, 2.0])

    assert x.tolist() == [100.0, 200.0, 300.0]
    assert y.tolist() == [1.0, 2.0, 3.0]


@pytest.mark.parametrize(
    ("xs", "ys", "message"),
    [
        ([1.0, 2.0], [1.0], "The wavenumber and intensity columns must have the same length."),
        ([1.0, math.nan], [1.0, 2.0], "The spectrum contains values that are not finite numbers."),
        ([1.0, 2.0], [1.0, math.inf], "The spectrum contains values that are not finite numbers."),
        ([0.0, 2.0], [1.0, 2.0], "The wavenumbers must lie between 0 and 5000 cm-1."),
        ([1.0, 5000.0], [1.0, 2.0], "The wavenumbers must lie between 0 and 5000 cm-1."),
        (
            [1.0, 2.0, 2.0],
            [1.0, 2.0, 3.0],
            "The wavenumber column must not contain repeated values.",
        ),
    ],
)
def test_prepare_refuses_data_it_cannot_analyse_in_the_tools_words(
    xs: list[float], ys: list[float], message: str
) -> None:
    with pytest.raises(ToolError, match=f"^{message}$"):
        spectrum.prepare(AXIS, xs, ys)


# noise, smoothing ---------------------------------------------------------------------------------


def test_the_noise_is_measured_without_being_fooled_by_peaks() -> None:
    rng = np.random.default_rng(RNG_SEED)
    x = np.arange(4000, dtype=np.float64)
    y = 2.0 * rng.standard_normal(len(x)) + gaussian(x, 2000, 5000, 20)

    assert spectrum.noise(y) == pytest.approx(2.0, rel=0.1)
    assert spectrum.detection_floor(y) == pytest.approx(10.0, rel=0.1)


def test_a_noiseless_spectrum_still_has_a_floor() -> None:
    assert spectrum.detection_floor(np.zeros(50)) == pytest.approx(1e-6)


def test_smoothing_keeps_a_cubic_and_quiets_noise() -> None:
    x = np.linspace(-1, 1, 201)
    cubic = 3 * x**3 - x**2 + 2
    rng = np.random.default_rng(RNG_SEED)
    noisy = cubic + 0.1 * rng.standard_normal(len(x))

    assert np.allclose(spectrum.smooth(cubic, 11), cubic)
    assert np.std(spectrum.smooth(noisy, 21) - cubic) < np.std(noisy - cubic) / 2


@pytest.mark.parametrize("window", [0, 1, 2])
def test_a_window_under_three_points_leaves_the_data_as_it_is(window: int) -> None:
    y = np.array([1.0, 5.0, 2.0, 8.0])

    smoothed = spectrum.smooth(y, window)

    assert smoothed.tolist() == y.tolist()
    assert smoothed is not y


def test_an_even_or_too_wide_window_is_made_to_fit() -> None:
    y = np.arange(9, dtype=np.float64) ** 2

    assert np.allclose(spectrum.smooth(y, 4), spectrum.smooth(y, 5))
    assert np.allclose(spectrum.smooth(y, 99), y)


# spikes -----------------------------------------------------------------------------------------


def test_cosmic_ray_spikes_are_replaced_but_a_band_is_kept() -> None:
    x = np.arange(600, dtype=np.float64)
    rng = np.random.default_rng(RNG_SEED)
    clean = 100 + gaussian(x, 300, 400, 12) + rng.standard_normal(len(x))
    spiked = clean.copy()
    spiked[100] += 900
    spiked[450:452] += 700

    cleaned, count = spectrum.despike(spiked, threshold=8)

    assert count == 2
    assert abs(cleaned[100] - clean[100]) < 10
    assert np.all(np.abs(cleaned[450:452] - clean[450:452]) < 10)
    # The band is untouched.
    assert np.allclose(cleaned[280:320], spiked[280:320])


def test_a_flat_spectrum_has_no_spikes() -> None:
    cleaned, count = spectrum.despike(np.full(50, 3.0), threshold=8)

    assert count == 0
    assert cleaned.tolist() == [3.0] * 50


# baselines --------------------------------------------------------------------------------------


def test_snip_removes_a_sloping_background_under_narrow_peaks() -> None:
    x = np.linspace(10, 80, 3501)
    background = 200 + 3 * x
    y = background + gaussian(x, 30, 1000, 0.3) + gaussian(x, 55, 600, 0.4)

    baseline = spectrum.snip_baseline(x, y, width=5)

    away = (np.abs(x - 30) > 3) & (np.abs(x - 55) > 3)
    assert np.max(np.abs(baseline[away] - background[away])) < 5
    assert (y - baseline)[np.argmin(np.abs(x - 30))] == pytest.approx(1000, rel=0.02)


def test_arpls_follows_a_curved_background_whatever_the_spacing() -> None:
    def error_at(points: int, smoothness: float) -> tuple[Array, Array]:
        x = np.linspace(200, 2000, points)
        background = 500 + 0.0001 * (x - 1100) ** 2
        y = background + lorentzian(x, 800, 2000, 15) + lorentzian(x, 1500, 1200, 20)
        return x, spectrum.arpls_baseline(x, y, smoothness) - background

    x_coarse, error_coarse = error_at(1801, 4)
    x_fine, error_fine = error_at(3601, 4)
    _, error_stiff = error_at(1801, 6)

    assert np.max(np.abs(error_coarse)) < 5
    # The same smoothness gives the same baseline at twice the points.
    assert np.max(np.abs(np.interp(x_coarse, x_fine, error_fine) - error_coarse)) < 0.5
    # A stiffer baseline follows the curve less closely.
    assert np.max(np.abs(error_stiff)) > 10 * np.max(np.abs(error_coarse))


def test_rubberband_lies_under_the_spectrum_and_follows_a_straight_background() -> None:
    x = np.linspace(400, 4000, 1801)
    background = 0.05 + 0.00002 * (x - 400)
    y = background + gaussian(x, 1740, 1.0, 20) + gaussian(x, 3400, 0.3, 250)

    baseline = spectrum.rubberband_baseline(x, y)

    # Under the spectrum, but for rounding.
    assert np.all(baseline <= y + 1e-7 * np.max(y))
    assert np.max(np.abs(baseline - background)) < 0.01


@pytest.mark.parametrize("y", [np.full(50, 3.0), np.linspace(1, 2, 50)])
def test_rubberband_under_points_on_one_line_is_the_line(y: Array) -> None:
    x = np.linspace(400, 4000, 50)

    assert np.allclose(spectrum.rubberband_baseline(x, y), y)


# peaks ------------------------------------------------------------------------------------------


def test_peaks_are_found_where_they_are_with_their_heights_and_widths() -> None:
    x = np.linspace(100, 1100, 2001)
    y = gaussian(x, 300.2, 1000, 8) + gaussian(x, 700.7, 400, 12)

    peaks = spectrum.find_peaks(x, y, floor=1.0, min_prominence=3, min_distance=5)

    assert [peak.position for peak in peaks] == pytest.approx([300.2, 700.7], abs=0.05)
    assert [peak.height for peak in peaks] == pytest.approx([1000, 400], rel=0.01)
    assert [peak.fwhm for peak in peaks] == pytest.approx([8, 12], rel=0.02)
    assert all(x[peak.index] == pytest.approx(peak.position, abs=0.5) for peak in peaks)


def test_small_peaks_noise_and_peaks_too_close_are_left_out() -> None:
    x = np.linspace(0, 100, 1001)
    y = gaussian(x, 30, 1000, 2) + gaussian(x, 34, 900, 2) + gaussian(x, 70, 20, 2)

    apart = spectrum.find_peaks(x, y, floor=50, min_prominence=0, min_distance=0.5)
    tall_only = spectrum.find_peaks(x, y, floor=1.0, min_prominence=5, min_distance=0.5)
    one_of_close = spectrum.find_peaks(x, y, floor=50, min_prominence=0, min_distance=5)

    # Above the floor: the two tall peaks, not the small one at 70.
    assert [round(peak.position) for peak in apart] == [30, 34]
    # The small peak is under 5 % of the tallest.
    assert [round(peak.position) for peak in tall_only] == [30, 34]
    # Closer than the distance asked: the taller one stays.
    assert [round(peak.position) for peak in one_of_close] == [30]
    assert spectrum.find_peaks(x, np.zeros_like(x), floor=1, min_prominence=1, min_distance=1) == []


def test_a_peak_top_is_found_between_the_points() -> None:
    x = np.arange(5, dtype=np.float64)
    y = -((x - 2.3) ** 2)

    assert spectrum.refine(x, y, 2) == pytest.approx(2.3)
    assert spectrum.refine(x, y, 0) == 0.0
    assert spectrum.refine(x, y, 4) == 4.0
    assert spectrum.refine(x, np.ones(5), 2) == 2.0


# band fits --------------------------------------------------------------------------------------


@pytest.mark.parametrize(("shape", "curve"), [("lorentzian", lorentzian), ("gaussian", gaussian)])
def test_overlapping_bands_are_fitted_back_to_what_made_them(
    shape: BandShape, curve: Curve
) -> None:
    x = np.linspace(1200, 1700, 1001)
    y = curve(x, 1350, 800, 60) + curve(x, 1590, 1000, 40)
    peaks = spectrum.find_peaks(x, y, floor=1.0, min_prominence=3, min_distance=20)

    result = spectrum.fit_bands(x, y, peaks, shape)

    assert result is not None
    bands, fitted = result
    assert [band.position for band in bands] == pytest.approx([1350, 1590], abs=0.1)
    assert [band.height for band in bands] == pytest.approx([800, 1000], rel=0.01)
    assert [band.fwhm for band in bands] == pytest.approx([60, 40], rel=0.01)
    assert np.max(np.abs(fitted - y)) < 2


@pytest.mark.parametrize(("shape", "curve"), [("lorentzian", lorentzian), ("gaussian", gaussian)])
def test_the_area_of_a_band_is_its_integral(shape: BandShape, curve: Curve) -> None:
    x = np.linspace(-5000, 5000, 2_000_001)

    integral = float(np.trapezoid(curve(x, 0, 3.0, 10.0), x))

    assert spectrum.band_area(shape, 3.0, 10.0) == pytest.approx(integral, rel=1e-3)


def test_no_fit_without_peaks_or_with_too_many() -> None:
    x = np.linspace(0, 100, 101)
    too_many = [Peak(index=i, position=float(i), height=1.0, fwhm=1.0) for i in range(41)]

    assert spectrum.fit_bands(x, np.zeros_like(x), [], "lorentzian") is None
    assert spectrum.fit_bands(x, np.zeros_like(x), too_many, "lorentzian") is None


def test_bands_come_back_sorted_by_position() -> None:
    x = np.linspace(0, 100, 501)
    y = lorentzian(x, 30, 10, 4) + lorentzian(x, 70, 5, 4)
    peaks = [
        Peak(index=350, position=70.0, height=5.0, fwhm=4.0),
        Peak(index=150, position=30.0, height=10.0, fwhm=4.0),
    ]

    result = spectrum.fit_bands(x, y, peaks, "lorentzian")

    assert result is not None
    assert [round(band.position) for band in result[0]] == [30, 70]
    assert isinstance(result[0][0], Band)


# matching against a library ---------------------------------------------------------------------


def test_peaks_and_lines_are_paired_closest_first_and_once_each() -> None:
    pairs = spectrum.pair_up([10.0, 10.4, 20.0], [10.3, 25.0], tolerance=0.5)

    assert pairs == {1: 0}


def test_a_reference_found_whole_scores_one() -> None:
    peaks = [ObservedPeak(28.4, 100), ObservedPeak(47.3, 55), ObservedPeak(56.1, 30)]
    lines = [Line(28.44, 100), Line(47.30, 55), Line(56.12, 30), Line(69.1, 6)]

    match = spectrum.match_lines(peaks, lines, 0.3, strong=15, min_pairs=lambda p, s: min(2, p))

    assert match is not None
    assert match.score == pytest.approx(1.0, abs=0.02)
    assert match.pairs == {0: 0, 1: 1, 2: 2}
    assert match.missing == 0


def test_missing_strong_lines_and_far_peaks_lower_the_score() -> None:
    peaks = [ObservedPeak(28.6, 100), ObservedPeak(47.3, 55)]
    lines = [Line(28.44, 100), Line(47.30, 55), Line(56.12, 30)]

    match = spectrum.match_lines(peaks, lines, 0.3, strong=15, min_pairs=lambda p, s: min(2, p))

    assert match is not None
    assert 0.4 < match.score < 0.9
    assert match.missing == 1


def test_no_match_without_strong_lines_or_enough_pairs() -> None:
    peaks = [ObservedPeak(10.0, 100), ObservedPeak(20.0, 50)]

    weak_only = spectrum.match_lines(
        peaks, [Line(10.0, 10), Line(20.0, 10)], 0.3, strong=15, min_pairs=lambda p, s: 2
    )
    one_pair = spectrum.match_lines(
        peaks, [Line(10.0, 100), Line(30.0, 50)], 0.3, strong=15, min_pairs=lambda p, s: 2
    )

    assert weak_only is None
    assert one_pair is None


def test_each_peak_goes_to_the_first_reference_that_explains_it() -> None:
    # The second reference adds one new peak, the third two.
    matched = [[0, 1], [1, 2], [0, 3, 4]]

    assert spectrum.assign(matched, min_new=2) == {0: 0, 1: 0, 3: 2, 4: 2}
    assert spectrum.assign(matched, min_new=1) == {0: 0, 1: 0, 2: 1, 3: 2, 4: 2}
