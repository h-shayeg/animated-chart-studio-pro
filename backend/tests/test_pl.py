"""Photoluminescence: emission bands fitted on the energy axis, their widths in nm and eV, and the
excitation light named, checked on synthetic spectra whose answers are known."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import PlRequest, PlResult
from chart_studio_api.services import pl, spectrum
from conftest import sign_in

URL = "/api/v1/pl/analyze"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "pl-zno-synthetic.csv"
HC = spectrum.HC


def read() -> tuple[list[float], list[float]]:
    data = pd.read_csv(SAMPLE, comment="#")
    return data.iloc[:, 0].tolist(), data.iloc[:, 1].tolist()


def run(wavelength: list[float], intensity: list[float], **options: object) -> PlResult:
    return pl.analyze(PlRequest(wavelength=wavelength, intensity=intensity, **options))  # type: ignore[arg-type]


def emission(
    bands: list[tuple[float, float, float]], shape: str = "gaussian", start: float = 350.0
) -> tuple[list[float], list[float]]:
    """Bands given as (energy eV, height, FWHM eV) on the energy axis, measured per nm through the
    Jacobian, without noise."""
    wavelength = np.arange(start, 900.5, 0.5)
    energy = HC / wavelength
    per_ev = np.zeros_like(energy)
    for centre, height, width in bands:
        if shape == "lorentzian":
            per_ev += height / (1 + ((energy - centre) / (width / 2)) ** 2)
        else:
            per_ev += height * np.exp(-4 * np.log(2) * ((energy - centre) / width) ** 2)
    return wavelength.tolist(), (per_ev * (500 / wavelength) ** 2).tolist()


def emission_bands(result: PlResult) -> list[pl.PlBand]:
    return [band for band in result.bands if band.artifact is None]


# Units ------------------------------------------------------------------------------------------


def test_widths_turn_between_nanometres_and_electronvolts() -> None:
    width = pl.energy_width(500.0, 20.0)

    assert width == pytest.approx(HC / 490 - HC / 510)
    assert pl.wavelength_width(HC / 500, width) == pytest.approx(20.0, rel=1e-3)


def test_the_excitation_light_and_its_second_order() -> None:
    wavelength = np.arange(300.0, 700.0)

    assert pl.excluded_ranges(wavelength, 325) == [(315, 335), (640, 660)]
    assert pl.excluded_ranges(wavelength, 400) == [(390, 410)]
    assert pl.excluded_ranges(wavelength, None) == []
    assert pl.artifact_of(327, 325) == "excitation"
    assert pl.artifact_of(648, 325) == "second_order"
    assert pl.artifact_of(500, 325) is None
    assert pl.artifact_of(500, None) is None


def test_the_dark_level_is_taken_off() -> None:
    wavelength, intensity = emission([(2.5, 1000, 0.2)])
    raised = [value + 100 for value in intensity]

    kept = run(wavelength, raised, baseline_method="none")
    taken_off = run(wavelength, raised, baseline_method="offset")

    assert kept.baseline[0] == 0
    assert taken_off.baseline[0] == pytest.approx(100, abs=1)
    band = emission_bands(taken_off)[0]
    assert band.energy == pytest.approx(2.5, abs=0.002)
    # The height per nanometre at 496 nm of a band built 1000 high per eV, scaled at 500 nm.
    assert band.height == pytest.approx(1000 * (500 / (HC / 2.5)) ** 2, rel=0.01)


def test_a_sloping_background_is_taken_off_by_arpls() -> None:
    wavelength, intensity = emission([(2.5, 1000, 0.15)])
    sloping = [
        value + 300 - 0.3 * (x - 350) for x, value in zip(wavelength, intensity, strict=True)
    ]

    result = run(wavelength, sloping, baseline_method="arpls")

    assert emission_bands(result)[0].energy == pytest.approx(2.5, abs=0.01)


# Bands ------------------------------------------------------------------------------------------


def test_the_sample_has_its_bands_and_its_second_order_line() -> None:
    result = run(*read(), despike=True, excitation_wavelength=325)
    edge, visible = emission_bands(result)
    light = [band for band in result.bands if band.artifact is not None]

    # Built as 3.26 eV (0.12 eV wide) and 2.35 eV (0.50 eV wide).
    assert edge.energy == pytest.approx(3.26, abs=0.005)
    assert edge.fwhm_energy == pytest.approx(0.12, rel=0.05)
    assert visible.energy == pytest.approx(2.35, abs=0.01)
    assert visible.fwhm_energy == pytest.approx(0.50, rel=0.05)
    assert edge.position == pytest.approx(HC / edge.energy)
    assert edge.fwhm == pytest.approx(pl.wavelength_width(edge.energy, edge.fwhm_energy))
    assert edge.fitted
    assert visible.fitted
    assert edge.area_percent + visible.area_percent == pytest.approx(100)
    assert result.r_squared is not None
    assert result.r_squared > 0.99
    assert result.spikes == 2
    assert [(band.position, band.artifact) for band in light] == [
        (pytest.approx(650, abs=1), "second_order")
    ]
    assert light[0].area_percent == 0
    assert result.excluded == [[640, 660]]


def test_the_jacobian_matters_for_a_broad_band() -> None:
    data = emission([(2.0, 1000, 0.6)])

    on_energy = emission_bands(run(*data))[0]
    on_wavelength = emission_bands(run(*data, fit_axis="wavelength"))[0]

    # A Gaussian in energy is fitted exactly there; on the wavelength axis it is not a Gaussian,
    # and its centre comes out wrong.
    assert on_energy.energy == pytest.approx(2.0, abs=0.002)
    assert on_energy.fwhm_energy == pytest.approx(0.6, rel=0.01)
    assert abs(on_wavelength.energy - 2.0) > 0.01


def test_lorentzian_bands() -> None:
    result = run(*emission([(2.6, 800, 0.1)], shape="lorentzian"), band_shape="lorentzian")
    band = emission_bands(result)[0]

    assert result.band_shape == "lorentzian"
    assert band.energy == pytest.approx(2.6, abs=0.002)
    assert band.fwhm_energy == pytest.approx(0.1, rel=0.02)


def test_two_close_bands_are_told_apart() -> None:
    result = run(*emission([(2.45, 1000, 0.15), (2.70, 600, 0.15)]))

    found = sorted(band.energy for band in emission_bands(result))
    assert found == [pytest.approx(2.45, abs=0.01), pytest.approx(2.70, abs=0.01)]


def test_the_curves_on_both_axes() -> None:
    wavelength, intensity = emission([(2.45, 1000, 0.15), (2.70, 600, 0.15)])

    for axis in ("energy", "wavelength"):
        result = run(wavelength, intensity, fit_axis=axis)
        components = np.array(result.components)
        on_energy = np.array(result.components_energy)

        assert result.fit_axis == axis
        assert components.shape == (2, len(result.wavelength))
        assert on_energy.shape == (2, len(result.energy))
        assert np.array(result.fit) == pytest.approx(components.sum(axis=0))
        assert np.array(result.fit_energy) == pytest.approx(on_energy.sum(axis=0))
        # Each axis holds the same curve: on the energy axis it is the Jacobian times the other.
        top = result.wavelength[int(np.argmax(result.corrected))]
        jacobian = (np.array(result.wavelength) / top) ** 2
        assert on_energy[:, ::-1] == pytest.approx(components * jacobian, rel=1e-6, abs=1e-6)
    assert result.energy == sorted(result.energy)


def test_bands_can_be_measured_without_a_fit() -> None:
    result = run(*read(), despike=True, excitation_wavelength=325, band_shape="none")
    edge, visible = emission_bands(result)

    assert not edge.fitted
    assert result.fit == []
    assert result.components == []
    assert result.r_squared is None
    assert edge.position == pytest.approx(380, abs=1)
    assert edge.area_percent + visible.area_percent == pytest.approx(100)


def test_a_failed_fit_falls_back_to_the_measured_bands(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spectrum, "fit_bands", lambda *arguments: None)

    result = run(*emission([(2.5, 1000, 0.2)]))

    assert result.fit == []
    assert not emission_bands(result)[0].fitted


def test_without_the_excitation_wavelength_the_light_is_not_named() -> None:
    result = run(*read(), despike=True)

    assert result.excluded == []
    assert all(band.artifact is None for band in result.bands)


def test_the_excitation_line_itself_is_named_when_it_is_measured() -> None:
    wavelength, intensity = emission([(2.5, 1000, 0.2)], start=300.0)
    with_line = [
        value + 3000 * np.exp(-4 * np.log(2) * ((x - 320) / 2) ** 2)
        for x, value in zip(wavelength, intensity, strict=True)
    ]

    result = run(wavelength, with_line, excitation_wavelength=320)

    assert [band.artifact for band in result.bands] == ["excitation", None]
    assert emission_bands(result)[0].energy == pytest.approx(2.5, abs=0.005)
    assert result.integrated < float(np.trapezoid(with_line, wavelength))


def test_noise_has_no_bands() -> None:
    noise = np.random.default_rng(1).normal(100, 1, 400)

    result = run(list(np.arange(400.0, 800.0)), noise.tolist(), min_prominence=50)

    assert result.bands == []
    assert result.fit == []


def test_the_order_of_the_points_does_not_matter() -> None:
    wavelength, intensity = read()

    forward = run(wavelength, intensity, despike=True, excitation_wavelength=325)
    backward = run(wavelength[::-1], intensity[::-1], despike=True, excitation_wavelength=325)

    assert forward.model_dump() == backward.model_dump()


# Endpoint ---------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    wavelength, intensity = read()
    return {
        "wavelength": wavelength,
        "intensity": intensity,
        "despike": True,
        "excitation_wavelength": 325,
    }


def test_pl_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_pl_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(PlResult.model_fields)
    assert len(result["bands"]) == 3


@pytest.mark.db
def test_endpoint_refuses_wavelengths_out_of_range(pro_client: TestClient) -> None:
    response = pro_client.post(
        URL, json={"wavelength": list(range(20, 50)), "intensity": [1.0] * 30}
    )

    assert response.status_code == 422
    assert "between 100 and 3500 nm" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "band_shape": "voigt"})

    assert response.status_code == 422
