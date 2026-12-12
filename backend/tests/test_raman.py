"""Tests for the Raman analysis service and endpoint."""

import math

import numpy as np
import pytest
from fastapi.testclient import TestClient

from chart_studio_api.schemas import RamanRequest
from chart_studio_api.services.raman import CANCADO, analyze
from chart_studio_api.services.spectrum import MAX_FIT_BANDS

URL = "/api/v1/raman/analyze"
# Bands of a disordered carbon: position, height, full width at half maximum.
CARBON = [(1350.0, 900.0, 60.0), (1590.0, 1000.0, 45.0), (2690.0, 300.0, 80.0)]


def lorentzian(shift, centre, height, width):
    return height / (1 + ((shift - centre) / (width / 2)) ** 2)


def carbon_spectrum(step=1.0, noise=12.0, seed=3):
    shift = np.arange(800.0, 3200.0, step)
    background = 2000 + 1500 * np.exp(-(((shift - 1800) / 900) ** 2)) + 0.3 * (shift - 800)
    counts = background + sum(lorentzian(shift, *band) for band in CARBON)
    counts = counts + np.random.default_rng(seed).normal(0, noise, shift.size)
    return shift, counts


def silicon_spectrum(seed=5):
    shift = np.arange(100.0, 1100.0, 1.0)
    counts = 300 + lorentzian(shift, 520.7, 5000, 3.5) + lorentzian(shift, 960, 200, 40)
    return shift, counts + np.random.default_rng(seed).normal(0, 5, shift.size)


def run(shift, counts, **options):
    return analyze(RamanRequest(shift=shift.tolist(), intensity=counts.tolist(), **options))


def true_area_ratio():
    (_, d_height, d_width), (_, g_height, g_width), _ = CARBON
    return (d_height * d_width) / (g_height * g_width)


def test_finds_the_carbon_bands_at_the_right_positions():
    result = run(*carbon_spectrum())

    positions = [peak.position for peak in result.peaks]
    assert len(positions) == 3
    for (centre, _, _), found in zip(CARBON, positions, strict=True):
        assert found == pytest.approx(centre, abs=2)
    assert all(peak.fitted for peak in result.peaks)
    assert result.fit is not None
    assert len(result.fit) == len(result.shift)


def test_carbon_ratios_and_crystallite_size():
    carbon = run(*carbon_spectrum(), laser_wavelength=532).carbon

    assert carbon is not None
    assert carbon.d_position == pytest.approx(1350, abs=2)
    assert carbon.g_position == pytest.approx(1590, abs=2)
    assert carbon.two_d_position == pytest.approx(2690, abs=3)
    assert carbon.ad_ag == pytest.approx(true_area_ratio(), rel=0.15)
    assert carbon.id_ig == pytest.approx(0.9, rel=0.15)
    assert carbon.la == pytest.approx(CANCADO * 532**4 / carbon.ad_ag)
    assert carbon.la == pytest.approx(16.0, rel=0.15)


def test_crystallite_size_grows_with_the_fourth_power_of_the_laser_wavelength():
    shift, counts = carbon_spectrum()
    green = run(shift, counts, laser_wavelength=532).carbon
    red = run(shift, counts, laser_wavelength=633).carbon

    assert green is not None
    assert red is not None
    assert green.la is not None
    assert red.la is not None
    assert red.la / green.la == pytest.approx((633 / 532) ** 4)


@pytest.mark.parametrize("step", [0.5, 2.0, 4.0])
def test_baseline_means_the_same_whatever_the_point_spacing(step):
    carbon = run(*carbon_spectrum(step=step)).carbon

    assert carbon is not None
    assert carbon.ad_ag == pytest.approx(true_area_ratio(), rel=0.15)


def test_removes_cosmic_ray_spikes_only_when_asked():
    shift, counts = carbon_spectrum()
    counts[600] += 4000
    counts[1501] += 3000
    counts[1502] += 2500

    kept = run(shift, counts)
    cleaned = run(shift, counts, despike=True)

    assert kept.spikes == 0
    assert len(kept.peaks) > 3
    assert cleaned.spikes == 2
    assert len(cleaned.peaks) == 3
    assert cleaned.despiked[600] == pytest.approx(counts[599], abs=100)


def test_despiking_keeps_a_narrow_real_band():
    result = run(*silicon_spectrum(), despike=True)

    assert result.spikes == 0
    assert result.peaks[0].position == pytest.approx(520.7, abs=0.3)
    assert result.peaks[0].relative_intensity == pytest.approx(100)


@pytest.mark.parametrize("method", ["none", "arpls", "snip"])
def test_corrected_is_smoothed_minus_baseline(method):
    result = run(*silicon_spectrum(), baseline_method=method)

    corrected = np.asarray(result.smoothed) - np.asarray(result.baseline)
    assert np.allclose(result.corrected, corrected)
    if method == "none":
        assert not any(result.baseline)


def test_without_fitting_the_measured_values_are_kept():
    result = run(*carbon_spectrum(), peak_shape="none")

    assert result.fit is None
    assert not any(peak.fitted for peak in result.peaks)
    for peak in result.peaks:
        assert peak.area == pytest.approx(math.pi / 2 * peak.height * peak.fwhm)


def test_too_many_peaks_are_not_fitted():
    shift = np.arange(100.0, 3000.0, 1.0)
    counts = 100 + sum(
        lorentzian(shift, 150 + 60 * index, 500, 6) for index in range(MAX_FIT_BANDS + 5)
    )
    result = run(shift, counts, baseline_method="none")

    assert len(result.peaks) == MAX_FIT_BANDS + 5
    assert result.fit is None
    assert not any(peak.fitted for peak in result.peaks)


def test_a_spectrum_without_carbon_bands_has_no_carbon_result():
    assert run(*silicon_spectrum()).carbon is None


def test_flat_spectrum_has_no_peaks():
    shift = np.arange(100.0, 1000.0, 1.0)
    result = run(shift, np.full(shift.size, 50.0))

    assert result.peaks == []
    assert result.fit is None
    assert result.carbon is None


def test_unsorted_points_are_sorted():
    shift, counts = silicon_spectrum()
    order = np.random.default_rng(1).permutation(shift.size)
    result = run(shift[order], counts[order])

    assert result.shift == sorted(result.shift)
    assert result.peaks[0].position == pytest.approx(520.7, abs=0.3)


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    shift, counts = carbon_spectrum()
    response = pro_client.post(URL, json={"shift": shift.tolist(), "intensity": counts.tolist()})

    assert response.status_code == 200
    body = response.json()
    assert len(body["peaks"]) == 3
    assert body["carbon"]["la"] > 0
    assert set(body) == {
        "shift",
        "despiked",
        "spikes",
        "smoothed",
        "baseline",
        "corrected",
        "fit",
        "peaks",
        "carbon",
    }


@pytest.mark.parametrize(
    ("shift", "intensity", "message"),
    [
        (list(range(100, 130)), list(range(29)), "same length"),
        ([100.0] * 2 + list(range(102, 130)), [1.0] * 30, "repeated"),
        (list(range(-2100, -2070)), [1.0] * 30, "between"),
        (list(range(9990, 10020)), [1.0] * 30, "between"),
    ],
)
@pytest.mark.db
def test_endpoint_refuses_spectra_it_cannot_analyse(
    pro_client: TestClient, shift, intensity, message
):
    response = pro_client.post(URL, json={"shift": shift, "intensity": intensity})

    assert response.status_code == 422
    assert message in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    shift, counts = silicon_spectrum()
    response = pro_client.post(
        URL,
        json={"shift": shift.tolist(), "intensity": counts.tolist(), "laser_wavelength": 50},
    )

    assert response.status_code == 422
