"""XPS: the charge correction, the Shirley background, the elements of a survey with their atomic
percent, and the components of a region with their chemical states, checked on synthetic spectra
whose answers are known."""

import math
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import XpsRequest, XpsResult
from chart_studio_api.services import xps
from conftest import sign_in

URL = "/api/v1/xps/analyze"
SAMPLES = Path(__file__).resolve().parents[2] / "samples"
SURVEY = SAMPLES / "xps-tio2-survey-synthetic.csv"
REGION = SAMPLES / "xps-c1s-region-synthetic.csv"
# The library writes bonds with an en dash: "C\N{EN DASH}O".
DASH = "\N{EN DASH}"


def read(path: Path) -> tuple[list[float], list[float]]:
    data = pd.read_csv(path, comment="#")
    return data.iloc[:, 0].tolist(), data.iloc[:, 1].tolist()


def run(path: Path, **options: object) -> XpsResult:
    energy, intensity = read(path)
    return xps.analyze(XpsRequest(energy=energy, intensity=intensity, **options))  # type: ignore[arg-type]


def percents(result: XpsResult) -> dict[str, float]:
    return {element.symbol: element.atomic_percent for element in result.elements}


# The library --------------------------------------------------------------------------------------


def test_sensitivities_are_scofields_cross_sections_relative_to_carbon() -> None:
    lines = xps.load_lines()

    assert lines["C"].lines[0].rsf_al == 1.0
    assert lines["O"].lines[0].rsf_al == pytest.approx(2.93, abs=0.01)
    assert lines["F"].lines[0].rsf_al == pytest.approx(4.43, abs=0.01)
    assert lines["Fe"].lines[0].rsf_al == pytest.approx(16.42, abs=0.05)


def test_every_line_lies_in_its_own_range() -> None:
    for element in xps.load_lines().values():
        for line in element.lines:
            assert line.low <= line.be <= line.high
            assert line.rsf_al > 0
            # Mg K-alpha photons (1253.6 eV) cannot reach levels deeper than themselves.
            assert (line.rsf_mg > 0) == (line.be < 1253.6)


def test_the_quantified_line_comes_first_as_in_practice() -> None:
    lines = xps.load_lines()

    assert lines["Pt"].lines[0].main == "4f7/2"
    assert lines["Si"].lines[0].main == "2p3/2"
    assert lines["Ti"].lines[0].main == "2p3/2"
    assert lines["Ti"].lines[0].splitting == pytest.approx(5.9, abs=0.3)


def test_doublet_states_have_their_other_component() -> None:
    states = [state for state in xps.load_states() if state.label == "TiO2"]

    main = next(state for state in states if state.line == "2p3/2")
    other = next(state for state in states if state.line == "2p1/2")
    assert main.be == pytest.approx(458.6, abs=0.3)
    assert other.be - main.be == pytest.approx(xps.load_lines()["Ti"].lines[0].splitting, abs=0.1)


# Line shape and background ------------------------------------------------------------------------


def test_gl_shape_ends_are_the_pure_gaussian_and_lorentzian() -> None:
    gaussian_width, gaussian_area = xps.gl_factors(0.0)
    lorentzian_width, lorentzian_area = xps.gl_factors(1.0)

    assert gaussian_width == pytest.approx(1.0)
    assert gaussian_area == pytest.approx(math.sqrt(math.pi / (4 * math.log(2))))
    assert lorentzian_width == pytest.approx(1.0)
    assert lorentzian_area == pytest.approx(math.pi / 2, rel=1e-4)
    # Between them the width parameter is a little wider than the half-height width.
    assert xps.gl_factors(0.3)[0] < 1.0


def test_shirley_rises_with_the_area_below_each_energy() -> None:
    x = np.linspace(520.0, 540.0, 401)
    peak = 1000 * xps.gl_shape((x - 530) / 1.5, 0.3)
    step = 200 * np.cumsum(peak) / peak.sum()
    y = 100 + peak + step

    background = xps.shirley(x, y)

    assert background[0] == pytest.approx(100, abs=1)
    assert background[-1] == pytest.approx(300, abs=1)
    assert np.all(np.diff(background) >= -1e-9)
    area = np.trapezoid(y - background, x)
    assert area == pytest.approx(np.trapezoid(peak, x), rel=0.02)


def test_a_linear_background_joins_the_ends() -> None:
    x = np.linspace(0.0, 10.0, 11)
    y = np.array([1.0, 1, 1, 5, 9, 5, 3, 3, 3, 3, 3])

    background = xps.background_of("linear", x, y)

    assert background[0] == pytest.approx(1.0)
    assert background[-1] == pytest.approx(3.0)


# Survey -------------------------------------------------------------------------------------------


def test_survey_finds_the_elements_and_their_atomic_percent() -> None:
    result = run(SURVEY)

    found = percents(result)
    assert set(found) == {"C", "N", "O", "Ti"}
    assert found["O"] == pytest.approx(52, abs=2)
    assert found["Ti"] == pytest.approx(22, abs=2)
    assert found["C"] == pytest.approx(24, abs=2)
    assert found["N"] == pytest.approx(2, abs=0.7)
    assert sum(found.values()) == pytest.approx(100)


def test_survey_moves_adventitious_carbon_to_284_8() -> None:
    result = run(SURVEY)

    assert result.charge_reference == "auto"
    assert result.c1s_position == pytest.approx(287.1, abs=0.1)
    assert result.shift == pytest.approx(-2.3, abs=0.1)
    labels = {peak.label: peak.position for peak in result.peaks}
    assert labels["C 1s"] == pytest.approx(284.8, abs=0.1)
    assert labels["Ti 2p3/2"] == pytest.approx(458.7, abs=0.15)
    assert labels["Ti 2p1/2"] == pytest.approx(464.4, abs=0.15)


def test_survey_names_the_auger_peak_of_oxygen() -> None:
    labels = [peak.label for peak in run(SURVEY).peaks]

    assert "O KLL" in labels


def test_survey_reports_the_lines_seen_for_each_element() -> None:
    titanium = next(element for element in run(SURVEY).elements if element.symbol == "Ti")

    assert titanium.line == "2p"
    assert titanium.window[0] < 458.7 < 464.4 < titanium.window[1]
    assert titanium.lines[0].observed == pytest.approx(458.7, abs=0.15)
    assert titanium.found
    assert titanium.overlaps == []
    assert titanium.background[0][0] == pytest.approx(titanium.window[0], abs=0.5)


def test_without_charge_correction_the_energies_stay_as_measured() -> None:
    result = run(SURVEY, charge_reference="none")

    assert result.shift == 0
    assert result.c1s_position is None
    labels = {peak.label: peak.position for peak in result.peaks}
    assert labels["C 1s"] == pytest.approx(287.1, abs=0.1)
    # Ti 2p3/2 at 461 eV is out of its range then: it is left unnamed, not given to Ru 3p.
    assert not any(label and label.startswith("Ru") for label in labels)


def test_a_manual_charge_correction_uses_the_measured_c1s() -> None:
    result = run(SURVEY, charge_reference="manual", c1s_measured=287.6)

    assert result.shift == pytest.approx(-2.8)
    assert result.c1s_position == 287.6


def test_a_manual_charge_correction_needs_the_measured_c1s() -> None:
    with pytest.raises(xps.XpsError, match="measured position of C 1s"):
        run(SURVEY, charge_reference="manual")


def test_kinetic_energies_give_the_same_answer() -> None:
    energy, intensity = read(SURVEY)
    kinetic = [1486.6 - value for value in energy]

    result = xps.analyze(XpsRequest(energy=kinetic, intensity=intensity, energy_axis="kinetic"))

    assert percents(result) == pytest.approx(percents(run(SURVEY)), abs=1e-6)


def test_the_elements_asked_for_are_quantified_instead() -> None:
    result = run(SURVEY, elements=["Ti", "O"])

    found = percents(result)
    assert set(found) == {"Ti", "O"}
    assert sum(found.values()) == pytest.approx(100)
    assert found["Ti"] / found["O"] == pytest.approx(22 / 52, rel=0.08)


def test_an_element_asked_for_but_not_found_is_marked() -> None:
    result = run(SURVEY, elements=["Ti", "O", "Fe"])

    iron = next(element for element in result.elements if element.symbol == "Fe")
    assert not iron.found
    assert iron.atomic_percent < 3


def test_unknown_elements_are_refused() -> None:
    with pytest.raises(xps.XpsError, match="Unknown element: Xx"):
        run(SURVEY, elements=["Ti", "Xx"])


def test_the_kinetic_energy_exponent_sets_the_sensitivity() -> None:
    plain = run(SURVEY, ke_exponent=0)

    titanium = next(element for element in plain.elements if element.symbol == "Ti")
    assert titanium.sensitivity == pytest.approx(titanium.rsf, abs=1e-4)
    # Slow electrons (high binding energy) come from a thinner layer: the correction counts the
    # lines there for more.
    assert percents(plain)["O"] < percents(run(SURVEY))["O"]


def test_magnesium_uses_its_own_cross_sections() -> None:
    result = run(SURVEY, source="mg")

    assert result.photon_energy == 1253.6
    oxygen = next(element for element in result.elements if element.symbol == "O")
    assert oxygen.rsf == xps.load_lines()["O"].lines[0].rsf_mg


def test_oxygen_is_not_taken_for_antimony() -> None:
    # Sb 3d5/2 lies under O 1s, but antimony would also show 3d3/2 and its other lines.
    assert "Sb" not in percents(run(SURVEY))


def test_overlapping_windows_are_reported() -> None:
    result = run(SURVEY, elements=["Ti", "O", "Sb"])

    antimony = next(element for element in result.elements if element.symbol == "Sb")
    assert "O" in antimony.overlaps


# Region -------------------------------------------------------------------------------------------


def test_region_fits_the_carbon_groups() -> None:
    result = run(REGION, mode="region")

    assert result.region == "C 1s"
    assert result.shift == pytest.approx(-2.3, abs=0.1)
    centres = [band.center for band in result.bands]
    assert centres == pytest.approx([284.8, 286.3, 287.8, 288.9], abs=0.15)
    shares = [band.area_percent for band in result.bands]
    assert shares == pytest.approx([60, 22, 8, 10], abs=4)
    assert result.r_squared is not None
    assert result.r_squared > 0.99
    assert len(result.components) == 4
    assert len(result.fit) == len(result.energy)


def test_region_offers_the_chemical_states_of_its_element_first() -> None:
    bands = run(REGION, mode="region").bands

    assert bands[0].states[0].label == f"C{DASH}C, C{DASH}H"
    assert bands[1].states[0].label == f"C{DASH}O, C{DASH}N"
    assert all(state.element == "C" for state in bands[0].states[:2])


def test_region_starts_the_components_where_asked() -> None:
    result = run(REGION, mode="region", positions=[284.8, 286.3, 288.9])

    assert len(result.bands) == 3


def test_region_positions_must_lie_inside_it() -> None:
    with pytest.raises(xps.XpsError, match="inside the region"):
        run(REGION, mode="region", positions=[284.8, 320.0])


def test_region_widths_and_areas_follow_the_line_shape() -> None:
    x = np.arange(450.0, 475.0, 0.05)
    y = (
        50
        + 1000 * xps.gl_shape((x - 458.7) / 1.2, 0.3)
        + 500 * xps.gl_shape((x - 464.4) / 1.6, 0.3)
    )

    result = xps.analyze(
        XpsRequest(
            energy=x.tolist(),
            intensity=y.tolist(),
            mode="region",
            charge_reference="none",
            background="linear",
            smoothing_window=0,
        )
    )

    assert result.region == "Ti 2p"
    width, area = xps.gl_factors(0.3)
    first, second = result.bands
    assert first.fwhm == pytest.approx(1.2 * width, abs=0.02)
    assert first.area == pytest.approx(1000 * 1.2 * area, rel=0.02)
    assert first.area_percent == pytest.approx(100 * 1.2 / (1.2 + 0.8), abs=1)
    assert first.states[0].element == "Ti"
    assert second.states[0].line == "2p1/2"


def test_a_region_without_carbon_keeps_its_energies() -> None:
    x = np.arange(450.0, 475.0, 0.1)
    y = 100 + 1000 * xps.gl_shape((x - 458.7) / 1.2, 0.3)

    result = xps.analyze(XpsRequest(energy=x.tolist(), intensity=y.tolist(), mode="region"))

    assert result.c1s_position is None
    assert result.shift == 0
    assert result.bands[0].center == pytest.approx(458.7, abs=0.05)


def test_a_flat_region_has_no_components() -> None:
    rng = np.random.default_rng(3)
    x = np.arange(450.0, 470.0, 0.1)

    result = xps.analyze(
        XpsRequest(
            energy=x.tolist(),
            intensity=(1000 + rng.normal(0, 5, x.size)).tolist(),
            mode="region",
            charge_reference="none",
        )
    )

    assert result.bands == []
    assert result.r_squared is None


def test_energies_out_of_range_are_refused() -> None:
    with pytest.raises(xps.XpsError, match="between -50 and 2000 eV"):
        xps.analyze(XpsRequest(energy=list(range(1990, 2020)), intensity=[1.0] * 30))


# Endpoint -----------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    energy, intensity = read(SURVEY)
    return {"energy": energy, "intensity": intensity}


def test_xps_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_xps_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(XpsResult.model_fields)
    assert {element["symbol"] for element in result["elements"]} == {"C", "N", "O", "Ti"}


@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "elements": ["Qq"]})

    assert response.status_code == 422
    assert "Unknown element" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "background": "tougaard"})

    assert response.status_code == 422
