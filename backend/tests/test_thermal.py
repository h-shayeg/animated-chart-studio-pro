"""Thermal analysis: TGA steps, onsets, losses and the species they fit, on calcium oxalate
monohydrate (the textbook losses H2O 12.33 %, CO 19.17 %, CO2 30.12 %); DSC peaks, enthalpies,
the glass transition and crystallinity, on PET; and curves built so the answers are known."""

from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import ThermalRequest, ThermalResult
from chart_studio_api.services import thermal
from chart_studio_api.services.datasets import read_table
from conftest import sign_in

URL = "/api/v1/thermal/analyze"
SAMPLES = Path(__file__).resolve().parents[2] / "samples"
TGA_SAMPLE = SAMPLES / "tga-calcium-oxalate-synthetic.csv"
DSC_SAMPLE = SAMPLES / "dsc-pet-synthetic.txt"
OXALATE = 146.11


def logistic(t: np.ndarray, centre: float, width: float) -> np.ndarray:
    return 1 / (1 + np.exp(-(t - centre) / width))


def tga_run(**options: object) -> ThermalResult:
    table = read_table(TGA_SAMPLE.name, TGA_SAMPLE.read_bytes())
    settings: dict[str, object] = {"mass_unit": "mg", "molar_mass": OXALATE, **options}
    return thermal.analyze(
        ThermalRequest(
            temperature=table.iloc[:, 1].tolist(),
            signal=table.iloc[:, 2].tolist(),
            **settings,  # type: ignore[arg-type]
        )
    )


def dsc_run(**options: object) -> ThermalResult:
    table = read_table(DSC_SAMPLE.name, DSC_SAMPLE.read_bytes())
    settings: dict[str, object] = {"mode": "dsc", **options}
    return thermal.analyze(
        ThermalRequest(
            temperature=table.iloc[:, 0].tolist(),
            signal=table.iloc[:, 1].tolist(),
            **settings,  # type: ignore[arg-type]
        )
    )


# TGA ----------------------------------------------------------------------------------------------


def test_the_three_steps_of_calcium_oxalate_and_their_losses() -> None:
    result = tga_run().tga
    assert result is not None

    assert [step.loss for step in result.steps] == pytest.approx([12.33, 19.17, 30.12], abs=0.05)
    assert result.residue == pytest.approx(38.38, abs=0.02)
    assert result.initial_mass_mg == pytest.approx(10.0, abs=0.01)
    assert result.residue_mg == pytest.approx(3.838, abs=0.005)


def test_onsets_are_where_the_tangent_meets_the_plateau() -> None:
    result = tga_run().tga
    assert result is not None

    # A logistic step of width w has its tangent at the centre meet the plateaus 2w away.
    assert [step.onset for step in result.steps] == pytest.approx([151, 460, 684], abs=1.5)
    assert [step.peak for step in result.steps] == pytest.approx([175, 480, 720], abs=1.5)
    assert [step.endset for step in result.steps] == pytest.approx([199, 500, 756], abs=1.5)


def test_losses_in_g_per_mol_name_the_species() -> None:
    result = tga_run().tga
    assert result is not None

    assert [step.molar_loss for step in result.steps] == pytest.approx(
        [18.02, 28.01, 44.01], abs=0.1
    )
    assert [step.species[0] for step in result.steps] == ["H2O", "CO", "CO2"]
    assert result.residue_molar == pytest.approx(56.08, abs=0.05)


def test_temperatures_of_5_10_and_50_percent_loss() -> None:
    result = tga_run().tga
    assert result is not None

    # From the logistic curves: 5 % and 10 % within the water step, 50 % within the CO2 step.
    assert result.t5 == pytest.approx(175 + 12 * np.log(5 / 7.33), abs=0.5)
    assert result.t10 == pytest.approx(175 + 12 * np.log(10 / 2.33), abs=0.5)
    assert result.t50 == pytest.approx(720 + 18 * np.log(18.5 / 11.62), abs=0.5)


def test_percent_mass_and_kelvin_give_the_same_steps() -> None:
    t = np.arange(30.0, 900.0, 1.0)
    mass = 100 - 20 * logistic(t, 400, 10)
    result = thermal.analyze(
        ThermalRequest(
            temperature=(t + 273.15).tolist(), signal=mass.tolist(), temperature_unit="k"
        )
    ).tga
    assert result is not None

    assert [step.loss for step in result.steps] == pytest.approx([20.0], abs=0.02)
    assert result.steps[0].onset == pytest.approx(380, abs=0.5)
    assert result.initial_mass_mg is None
    assert result.steps[0].loss_mg is None
    assert result.steps[0].species == []


def test_a_gain_in_mass_is_a_step_of_negative_loss() -> None:
    t = np.arange(30.0, 900.0, 1.0)
    mass = 100 - 10 * logistic(t, 300, 8) + 4 * logistic(t, 600, 15)
    result = thermal.analyze(ThermalRequest(temperature=t.tolist(), signal=mass.tolist())).tga
    assert result is not None

    assert [step.loss for step in result.steps] == pytest.approx([10.0, -4.0], abs=0.03)
    assert result.steps[1].rate < 0


def test_steps_below_the_smallest_are_left_out() -> None:
    t = np.arange(30.0, 900.0, 1.0)
    mass = 100 - 0.3 * logistic(t, 100, 6) - 15 * logistic(t, 500, 10)

    def losses(smallest: float) -> list[float]:
        found = thermal.analyze(
            ThermalRequest(temperature=t.tolist(), signal=mass.tolist(), min_step=smallest)
        ).tga
        assert found is not None
        return [step.loss for step in found.steps]

    # The step is measured from the plateau just before it, after the small loss.
    assert losses(0.5) == pytest.approx([15.0], abs=0.02)
    assert losses(0.1) == pytest.approx([0.3, 15.0], abs=0.02)


def test_species_fit_whole_numbers_of_volatiles() -> None:
    assert thermal.species_for(18.0)[0] == "H2O"
    assert thermal.species_for(36.03)[:2] == ["2 H2O", "HCl"]
    assert thermal.species_for(44.01)[0] == "CO2"
    assert thermal.species_for(5.0) == []


# DSC ----------------------------------------------------------------------------------------------


def test_cold_crystallization_and_melting_of_pet() -> None:
    result = dsc_run().dsc
    assert result is not None

    exo, endo = result.peaks
    assert (exo.kind, endo.kind) == ("exo", "endo")
    assert exo.enthalpy == pytest.approx(-25.0, abs=0.5)
    assert endo.enthalpy == pytest.approx(40.0, abs=0.5)
    # Gaussian peaks: the tangent at the inflection meets the baseline two widths out.
    assert (exo.onset, exo.peak, exo.endset) == pytest.approx((124, 132, 140), abs=0.6)
    assert (endo.onset, endo.peak, endo.endset) == pytest.approx((240, 250, 260), abs=0.6)
    # Exo up: the melting peak points down on the plot, its baseline below zero.
    assert endo.baseline_start < 0


def test_the_glass_transition_and_crystallinity() -> None:
    result = dsc_run(tg_start=60, tg_end=95, reference_enthalpy=140).dsc
    assert result is not None
    transition = result.glass_transition
    assert transition is not None

    assert (transition.onset, transition.midpoint, transition.endset) == pytest.approx(
        (75, 78, 81), abs=0.3
    )
    assert transition.delta_cp == pytest.approx(0.30, abs=0.02)
    assert result.melting_enthalpy == pytest.approx(40, abs=0.5)
    assert result.cold_crystallization_enthalpy == pytest.approx(-25, abs=0.5)
    assert result.crystallinity == pytest.approx(100 * 15 / 140, abs=0.5)


def test_a_glass_transition_alone_is_not_a_peak() -> None:
    result = dsc_run().dsc

    assert result is not None
    assert len(result.peaks) == 2


def indium(*, beta: float = 10 / 60, endo_up: bool = False) -> tuple[list[float], list[float]]:
    """A melting peak with a straight leading edge from 156.6 C and an exponential return: 28.6
    J/g at this heating rate, on a flat baseline."""
    t = np.arange(140.0, 175.0, 0.05)
    rise = np.clip((t - 156.6) / 0.8, 0, None)
    shape = np.where(t < 157.4, rise, np.exp(-(t - 157.4) / 0.6))
    area = float(np.trapezoid(shape, t))
    endo = 28.6 * beta / area * shape + 0.05
    return t.tolist(), (endo if endo_up else -endo).tolist()


def test_a_sharp_melting_peak_has_its_onset_and_enthalpy() -> None:
    t, flow = indium()
    result = thermal.analyze(ThermalRequest(temperature=t, signal=flow, mode="dsc")).dsc
    assert result is not None

    (peak,) = result.peaks
    assert peak.onset == pytest.approx(156.6, abs=0.05)
    assert peak.enthalpy == pytest.approx(28.6, rel=0.01)


def test_conventions_units_and_heating_rate() -> None:
    t, up = indium(endo_up=True)
    flipped = thermal.analyze(ThermalRequest(temperature=t, signal=up, mode="dsc", endo="up")).dsc
    milliwatts = thermal.analyze(
        ThermalRequest(
            temperature=t,
            signal=[value * 5.0 for value in indium()[1]],
            mode="dsc",
            heat_flow_unit="mw",
            sample_mass=5.0,
        )
    ).dsc
    slower = thermal.analyze(
        ThermalRequest(temperature=t, signal=indium()[1], mode="dsc", heating_rate=5)
    ).dsc
    assert flipped is not None
    assert milliwatts is not None
    assert slower is not None

    assert flipped.peaks[0].enthalpy == pytest.approx(28.6, rel=0.01)
    assert milliwatts.peaks[0].enthalpy == pytest.approx(28.6, rel=0.01)
    # The same curve read at half the rate holds twice the heat.
    assert slower.peaks[0].enthalpy == pytest.approx(57.2, rel=0.01)


def test_small_peaks_are_left_out() -> None:
    t, flow = indium()

    result = thermal.analyze(
        ThermalRequest(temperature=t, signal=flow, mode="dsc", min_enthalpy=30)
    ).dsc
    assert result is not None
    assert result.peaks == []
    assert result.melting_enthalpy is None


# What cannot be analysed --------------------------------------------------------------------------


def test_repeated_temperatures_are_averaged() -> None:
    t = [float(value // 2) for value in range(200)]
    result = thermal.analyze(ThermalRequest(temperature=t, signal=[100.0] * 200))

    assert len(result.temperature) == 100


@pytest.mark.parametrize(
    ("options", "message"),
    [
        ({"temperature": [1.0] * 30, "signal": [1.0] * 30}, "at least 20 different"),
        ({"temperature": list(range(30)), "signal": [1.0] * 29}, "same length"),
        ({"temperature": [5000.0 + i for i in range(30)], "signal": [1.0] * 30}, "choose K"),
        ({"temperature": list(range(30)), "signal": [float("nan")] * 30}, "not finite"),
        (
            {
                "temperature": list(range(30)),
                "signal": [1.0] * 30,
                "mode": "dsc",
                "heat_flow_unit": "mw",
            },
            "needs the sample's mass",
        ),
        (
            {"temperature": list(range(30)), "signal": [1.0] * 30, "mode": "dsc", "tg_start": 5},
            "needs both its ends",
        ),
        (
            {
                "temperature": list(range(100)),
                "signal": [1.0] * 100,
                "mode": "dsc",
                "tg_start": 10,
                "tg_end": 14,
            },
            "too few points",
        ),
        (
            {
                "temperature": list(range(100)),
                "signal": [1.0] * 100,
                "mode": "dsc",
                "tg_start": 10,
                "tg_end": 80,
            },
            "No step in heat flow",
        ),
        (
            {"temperature": list(range(30)), "signal": [0.0] * 30, "mass_unit": "mg"},
            "above zero",
        ),
    ],
)
def test_curves_that_cannot_be_analysed_are_explained(
    options: dict[str, object], message: str
) -> None:
    with pytest.raises(thermal.ThermalError, match=message):
        thermal.analyze(ThermalRequest(**options))  # type: ignore[arg-type]


# The endpoint -------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    table = read_table(TGA_SAMPLE.name, TGA_SAMPLE.read_bytes())
    return {
        "temperature": table.iloc[:, 1].tolist(),
        "signal": table.iloc[:, 2].tolist(),
        "mass_unit": "mg",
    }


def test_thermal_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_thermal_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(ThermalResult.model_fields)
    assert len(result["tga"]["steps"]) == 3


@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "mode": "dsc", "heat_flow_unit": "mw"})

    assert response.status_code == 422
    assert "needs the sample's mass" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "mode": "xrd"})

    assert response.status_code == 422
