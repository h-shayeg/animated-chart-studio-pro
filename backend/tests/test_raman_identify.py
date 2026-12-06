"""Tests for naming the material of a Raman spectrum."""

import pytest
from fastapi.testclient import TestClient

from chart_studio_api.schemas import RamanIdentifyPeak, RamanIdentifyRequest
from chart_studio_api.services.raman_identify import identify, load_library

URL = "/api/v1/raman/identify"


def request(peaks, low=80.0, high=1200.0, tolerance=10.0):
    return RamanIdentifyRequest(
        peaks=[RamanIdentifyPeak(position=p, relative_intensity=i) for p, i in peaks],
        shift_min=low,
        shift_max=high,
        tolerance=tolerance,
    )


ANATASE = [(144.5, 100), (197.5, 8), (399.8, 24), (515.2, 22), (639.4, 30)]
RUTILE = [(447.6, 100), (611.0, 85), (236.0, 30)]


def test_library_is_well_formed():
    library = load_library()

    assert len(library) >= 25
    names = [material.name for material in library]
    assert len(names) == len(set(names))
    for material in library:
        shifts = [band.shift for band in material.bands]
        assert shifts == sorted(shifts)
        assert max(band.intensity for band in material.bands) == 100


def test_names_anatase():
    result = identify(request(ANATASE))

    assert result.materials[0].name == "Anatase"
    assert result.materials[0].formula == "TiO2"
    assert result.materials[0].score > 0.9
    assert result.materials[0].missing == 0
    assert [item.peak_index for item in result.assignments] == [0, 1, 2, 3, 4]


def test_names_a_material_with_a_single_band():
    result = identify(request([(520.5, 100)], low=200, high=900))

    assert result.materials[0].name == "Silicon"
    assert result.assignments[0].material_index == 0


def test_names_both_materials_of_a_mixture():
    peaks = sorted(ANATASE + RUTILE)
    result = identify(request(peaks))

    names = {result.materials[item.material_index].name for item in result.assignments}
    assert {"Anatase", "Rutile"} <= names


def test_names_disordered_carbon_from_its_d_and_g_bands():
    result = identify(request([(1348.0, 85), (1592.0, 100)], low=900, high=2000))

    assert result.materials[0].name.startswith("Disordered carbon")


def test_nothing_is_named_for_unknown_peaks():
    result = identify(request([(1234.0, 100), (1777.0, 60)], low=1000, high=2000))

    assert result.materials == []
    assert result.assignments == []


def test_peaks_outside_the_tolerance_do_not_match():
    shifted = [(position + 15, intensity) for position, intensity in ANATASE]

    assert identify(request(shifted, tolerance=5)).materials == []


@pytest.mark.db
def test_endpoint_matches_and_checks_the_range(pro_client: TestClient) -> None:
    payload = {
        "peaks": [{"position": p, "relative_intensity": i} for p, i in ANATASE],
        "shift_min": 80,
        "shift_max": 1200,
    }
    assert pro_client.post(URL, json=payload).json()["materials"][0]["name"] == "Anatase"

    response = pro_client.post(URL, json={**payload, "shift_min": 1200, "shift_max": 80})
    assert response.status_code == 422
    assert "smaller" in response.json()["detail"]


@pytest.mark.parametrize("tolerance", [0, 60])
@pytest.mark.db
def test_endpoint_checks_the_tolerance(pro_client: TestClient, tolerance):
    payload = {
        "peaks": [{"position": 520, "relative_intensity": 100}],
        "shift_min": 100,
        "shift_max": 1000,
        "tolerance": tolerance,
    }
    assert pro_client.post(URL, json=payload).status_code == 422
