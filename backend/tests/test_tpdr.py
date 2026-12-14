"""TPR and TPD: the baseline, the components and their areas, amounts and Redhead energies, on
the synthetic H2-TPR of CuO/ZnO/Al2O3 and NH3-TPD of H-ZSM-5 and on curves built so the answers
are known."""

import math
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import TpdrRequest, TpdrResult
from chart_studio_api.services import tpdr
from chart_studio_api.services.datasets import read_table
from conftest import sign_in

URL = "/api/v1/tpdr/analyze"
SAMPLES = Path(__file__).resolve().parents[2] / "samples"
TPR_SAMPLE = SAMPLES / "h2-tpr-cuo-zno-synthetic.csv"
TPD_SAMPLE = SAMPLES / "nh3-tpd-zsm5-synthetic.csv"
EXPONENT = 4 * math.log(2)


def gauss(t: np.ndarray, centre: float, fwhm: float, area: float) -> np.ndarray:
    height = area / (fwhm * math.sqrt(math.pi / EXPONENT))
    return height * np.exp(-EXPONENT * ((t - centre) / fwhm) ** 2)


def sample_run(path: Path, **options: object) -> TpdrResult:
    table = read_table(path.name, path.read_bytes())
    return tpdr.analyze(
        TpdrRequest(
            temperature=table.iloc[:, 1].tolist(),
            signal=table.iloc[:, 2].tolist(),
            **options,  # type: ignore[arg-type]
        )
    )


def run(t: np.ndarray, y: np.ndarray, **options: object) -> TpdrResult:
    return tpdr.analyze(
        TpdrRequest(temperature=t.tolist(), signal=y.tolist(), **options)  # type: ignore[arg-type]
    )


T = np.arange(50.0, 800.0 + 1e-9, 0.5)
# The TPR sample without its noise: a drifting baseline and three Gaussians of known areas.
CLEAN = (
    2.0 + 0.0008 * (T - 50) + gauss(T, 210, 30, 15) + gauss(T, 255, 40, 25) + gauss(T, 520, 60, 2)
)


# TPR ----------------------------------------------------------------------------------------------


def test_the_components_of_a_clean_curve_are_found_exactly() -> None:
    result = run(T, CLEAN)

    assert [p.position for p in result.peaks] == pytest.approx([210, 255, 520], abs=0.01)
    assert [p.fwhm for p in result.peaks] == pytest.approx([30, 40, 60], abs=0.01)
    assert [p.area for p in result.peaks] == pytest.approx([15, 25, 2], abs=0.001)
    assert [p.share for p in result.peaks] == pytest.approx(
        [100 * 15 / 42, 100 * 25 / 42, 100 * 2 / 42]
    )
    assert result.total_area == pytest.approx(42, abs=0.001)
    assert result.r_squared == pytest.approx(1)


def test_areas_over_time_and_amounts_follow_the_heating_rate_and_calibration() -> None:
    result = run(T, CLEAN, heating_rate=5, calibration=2, sample_mass=50)

    # 5 K/min: 12 seconds a degree.
    assert result.total_area_time == pytest.approx(42 * 12, abs=0.01)
    assert result.total_amount == pytest.approx(42 * 12 * 2, abs=0.05)
    assert result.total_per_gram == pytest.approx(42 * 12 * 2 / 0.05, abs=1)
    first = result.peaks[0]
    assert first.area_time == pytest.approx(15 * 12, abs=0.01)
    assert first.amount == pytest.approx(15 * 12 * 2, abs=0.05)
    assert first.amount_per_gram == pytest.approx(15 * 12 * 2 / 0.05, abs=1)
    assert first.activation_energy is None


def test_no_amounts_without_a_calibration_and_none_per_gram_without_a_mass() -> None:
    plain = run(T, CLEAN)
    no_mass = run(T, CLEAN, calibration=1)

    assert plain.total_amount is None
    assert plain.peaks[0].amount is None
    assert no_mass.total_amount == pytest.approx(42 * 6, abs=0.01)
    assert no_mass.total_per_gram is None
    assert no_mass.peaks[0].amount_per_gram is None


def test_the_sample_gives_the_copper_oxide_it_was_built_with() -> None:
    result = sample_run(TPR_SAMPLE, calibration=1, sample_mass=50)

    assert [p.position for p in result.peaks] == pytest.approx([210, 255, 520], abs=1)
    assert [p.area for p in result.peaks] == pytest.approx([15, 25, 2], abs=0.2)
    # 40 % CuO takes up 0.40 / 79.545 g/mol = 5.03 mmol H2 per gram.
    assert result.total_per_gram == pytest.approx(5030, rel=0.03)
    assert result.r_squared is not None
    assert result.r_squared > 0.99


def test_a_range_its_baseline_and_kelvin() -> None:
    result = run(T, CLEAN, range_start=150, range_end=350)
    kelvin = run(T + 273.15, CLEAN, temperature_unit="k", range_start=423.15, range_end=623.15)

    assert result.range_start == pytest.approx(150)
    assert result.range_end == pytest.approx(350)
    assert len(result.peaks) == 2
    assert [p.area for p in result.peaks] == pytest.approx([15, 25], abs=0.05)
    assert len(result.corrected) == len(result.range_temperature) == 401
    assert len(result.baseline) == len(result.temperature)
    assert [p.position for p in kelvin.peaks] == pytest.approx([210, 255], abs=0.01)
    assert kelvin.temperature[0] == pytest.approx(50)


def test_no_baseline_keeps_the_signal_as_it_is() -> None:
    result = run(T, CLEAN - 2.0 - 0.0008 * (T - 50), baseline="none")

    assert result.baseline == [0.0] * len(result.temperature)
    assert result.total_area == pytest.approx(42, abs=0.001)


def test_peaks_drawn_downwards_are_turned_over() -> None:
    result = run(T, -CLEAN, invert=True)

    assert result.signal[0] == pytest.approx(2.0)
    assert [p.area for p in result.peaks] == pytest.approx([15, 25, 2], abs=0.001)


def test_a_shoulder_is_its_own_component() -> None:
    t = np.arange(50.0, 500.0 + 1e-9, 0.5)
    noise = np.random.default_rng(3).normal(0, 0.01, t.size)
    y = gauss(t, 200, 40, 42.6) + gauss(t, 245, 40, 21.3) + noise

    found = run(t, y)
    alone = run(t, y, shoulders=False)

    assert [p.position for p in found.peaks] == pytest.approx([200, 245], abs=1)
    assert [p.area for p in found.peaks] == pytest.approx([42.6, 21.3], rel=0.03)
    assert len(alone.peaks) == 1


def test_typed_positions_start_the_components() -> None:
    t = np.arange(50.0, 500.0 + 1e-9, 0.5)
    y = gauss(t, 200, 40, 42.6) + gauss(t, 245, 40, 21.3)

    result = run(t, y, shoulders=False, positions=[195, 250])
    kelvin = run(t + 273.15, y, temperature_unit="k", positions=[468.15, 523.15])

    assert [p.position for p in result.peaks] == pytest.approx([200, 245], abs=0.01)
    assert [p.position for p in kelvin.peaks] == pytest.approx([200, 245], abs=0.01)


def test_lorentzian_components() -> None:
    t = np.arange(50.0, 800.0 + 1e-9, 0.5)
    y = 1 / (1 + ((t - 300) / 20) ** 2)

    result = run(t, y, shape="lorentzian", baseline="none")

    assert result.shape == "lorentzian"
    assert result.peaks[0].position == pytest.approx(300, abs=0.01)
    assert result.peaks[0].fwhm == pytest.approx(40, abs=0.01)
    assert result.peaks[0].area == pytest.approx(math.pi / 2 * 40, abs=0.01)


def test_small_peaks_are_left_out_and_a_flat_curve_has_none() -> None:
    flat = 0.2 + np.random.default_rng(5).normal(0, 0.004, T.size)

    assert len(run(T, CLEAN, min_prominence=10).peaks) == 2
    result = run(T, flat)
    assert result.peaks == []
    assert result.fit is None
    assert result.r_squared is None


def test_repeated_temperatures_are_averaged() -> None:
    t = np.repeat(T, 2)
    y = np.repeat(CLEAN, 2) + np.tile([0.1, -0.1], T.size)

    result = run(t, y)

    assert [p.area for p in result.peaks] == pytest.approx([15, 25, 2], abs=0.001)


# TPD ----------------------------------------------------------------------------------------------


def test_redhead_solves_its_equation_exactly() -> None:
    rate = 10 / 60
    for peak in (400.0, 500.0, 800.0):
        energy = tpdr.redhead(peak, rate, 1e13)
        left = energy / (tpdr.GAS_CONSTANT * peak**2)
        right = 1e13 / rate * math.exp(-energy / (tpdr.GAS_CONSTANT * peak))
        assert left == pytest.approx(right, rel=1e-9)
        # The usual approximation agrees within 0.5 % for these values.
        approximate = tpdr.GAS_CONSTANT * peak * (math.log(1e13 * peak / rate) - 3.64)
        assert energy == pytest.approx(approximate, rel=0.005)


def test_the_acid_sites_of_the_zeolite() -> None:
    result = sample_run(TPD_SAMPLE, mode="tpd", calibration=1, sample_mass=100)

    assert [p.position for p in result.peaks] == pytest.approx([230, 450], abs=1)
    assert [p.area for p in result.peaks] == pytest.approx([30, 25], abs=0.3)
    energies = [p.activation_energy for p in result.peaks]
    expected = [tpdr.redhead(t + 273.15, 10 / 60, 1e13) / 1000 for t in (230, 450)]
    assert energies == pytest.approx(expected, abs=0.5)
    assert result.total_amount == pytest.approx(55 * 6, rel=0.01)


def test_redhead_follows_the_prefactor_and_the_heating_rate() -> None:
    t = np.arange(100.0, 700.0 + 1e-9, 0.5)
    y = gauss(t, 300, 60, 20)

    base = run(t, y, mode="tpd").peaks[0].activation_energy
    slower = run(t, y, mode="tpd", heating_rate=5).peaks[0].activation_energy
    smaller = run(t, y, mode="tpd", prefactor=1e10).peaks[0].activation_energy

    assert base is not None
    assert slower is not None
    assert smaller is not None
    assert slower > base > smaller
    assert base == pytest.approx(tpdr.redhead(573.15, 10 / 60, 1e13) / 1000, abs=0.01)


# What cannot be analysed --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("options", "message"),
    [
        ({"temperature": list(range(30)), "signal": [1.0] * 29}, "same length"),
        ({"temperature": [*range(29), float("nan")], "signal": [1.0] * 30}, "not finite"),
        ({"temperature": list(range(3000, 3030)), "signal": [1.0] * 30}, "choose K"),
        ({"temperature": [1.0] * 30, "signal": [1.0] * 30}, "at least 20 different"),
        (
            {
                "temperature": list(range(100)),
                "signal": [1.0] * 100,
                "range_start": 50,
                "range_end": 40,
            },
            "start below",
        ),
        (
            {
                "temperature": list(range(100)),
                "signal": [1.0] * 100,
                "range_start": 10,
                "range_end": 20,
            },
            "at least 20 points",
        ),
        (
            {"temperature": list(range(100)), "signal": [1.0] * 100, "positions": [150]},
            "outside the range",
        ),
    ],
)
def test_curves_that_cannot_be_analysed_are_explained(
    options: dict[str, object], message: str
) -> None:
    with pytest.raises(tpdr.TpdrError, match=message):
        tpdr.analyze(TpdrRequest(**options))  # type: ignore[arg-type]


# The endpoint -------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    table = read_table(TPR_SAMPLE.name, TPR_SAMPLE.read_bytes())
    return {"temperature": table.iloc[:, 1].tolist(), "signal": table.iloc[:, 2].tolist()}


def test_tpdr_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_tpdr_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(TpdrResult.model_fields)
    assert len(result["peaks"]) == 3


@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "range_start": 900})

    assert response.status_code == 422
    assert "start below" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "shape": "voigt"})

    assert response.status_code == 422
