"""EDS: the line library, the detector's line shape and filter, finding elements (overlaps,
escape peaks, a drifted calibration) and their semi-quantitative composition, checked on
spectra built with the same model from compositions that are known."""

import math
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import EdsRequest, EdsResult
from chart_studio_api.services import eds
from chart_studio_api.services.emsa import read_emsa
from conftest import sign_in

URL = "/api/v1/eds/analyze"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "eds-cuznal-catalyst-synthetic.msa"
CATALYST = {"Cu": 22.0, "Zn": 11.0, "Al": 12.0, "O": 55.0}
CHANNELS = np.round(np.arange(2048) * 0.01, 5)
# Line names as the library writes them, with Greek letters.
ALPHA = "\N{GREEK SMALL LETTER ALPHA}"


def build(
    atoms: dict[str, float],
    beam: float,
    *,
    resolution: float = 130.0,
    shift: float = 0.0,
    scale: float = 2e6,
    seed: int = 1,
) -> tuple[list[float], list[float]]:
    """A spectrum of this composition: lines from the app's model, 1.2% Si escape peaks, a
    Kramers background cut by the detector window, and Poisson noise."""
    library = eds.load_library()
    request = EdsRequest(
        energy=[0.0] * 50, counts=[0.0] * 50, beam_energy=beam, resolution=resolution
    )
    context = eds.Context(CHANNELS, np.zeros_like(CHANNELS), request)
    elements = {library[symbol]: share / 100 for symbol, share in atoms.items()}
    mass_total = sum(share * element.weight for element, share in elements.items())
    mass = {element: share * element.weight / mass_total for element, share in elements.items()}
    expected = np.zeros_like(CHANNELS)
    for element, share in elements.items():
        for family in element.families:
            if beam / family.edge < eds.MIN_OVERVOLTAGE:
                continue
            photons = (
                scale
                * share
                * family.generation(beam)
                * eds.absorption_factor(family, mass, beam, 35)
            )
            expected += photons * context.template(family)[0]
            for line in family.lines:
                if line.energy > eds.SI_K_EDGE:
                    width = (
                        float(eds.fwhm(line.energy - eds.SI_KALPHA, resolution))
                        * eds.SIGMA_PER_FWHM
                    )
                    expected += (
                        0.012
                        * photons
                        * line.share
                        * 0.01
                        / (width * math.sqrt(2 * math.pi))
                        * np.exp(-0.5 * ((CHANNELS - line.energy + eds.SI_KALPHA) / width) ** 2)
                    )
    safe = np.maximum(CHANNELS, 0.05)
    expected += np.where(beam > CHANNELS, 200 * (beam - safe) / safe, 0) * (
        1 - np.exp(-((safe / 0.9) ** 3))
    )
    counts = np.random.default_rng(seed).poisson(expected).astype(float)
    return (CHANNELS + shift).tolist(), counts.tolist()


def run(
    atoms: dict[str, float],
    beam: float,
    *,
    build_with: dict[str, float] | None = None,
    **options: object,
) -> EdsResult:
    energy, counts = build(atoms, beam, **(build_with or {}))
    return eds.analyze(EdsRequest(energy=energy, counts=counts, beam_energy=beam, **options))  # type: ignore[arg-type]


def atomic(result: EdsResult) -> dict[str, float]:
    return {element.symbol: element.atomic_percent for element in result.elements}


def sample() -> EdsResult:
    table = read_emsa(SAMPLE.read_text())
    return eds.analyze(
        EdsRequest(
            energy=table.iloc[:, 0].tolist(), counts=table.iloc[:, 1].tolist(), beam_energy=20
        )
    )


# The library and the detector ---------------------------------------------------------------------


def test_line_energies_come_from_xraylib() -> None:
    library = eds.load_library()

    copper = library["Cu"].family("K")
    assert copper is not None
    assert copper.main == f"K{ALPHA}1"
    assert copper.energy == pytest.approx(8.0478, abs=1e-3)
    molybdenum = library["Mo"].family("L")
    assert molybdenum is not None
    assert molybdenum.energy == pytest.approx(2.2932, abs=1e-3)
    for element in library.values():
        for family in element.families:
            assert sum(line.share for line in family.lines) == pytest.approx(1, abs=1e-3)
            assert 0 < family.photons <= 1


def test_iron_absorbs_copper_k_alpha_more_than_nickel_does() -> None:
    library = eds.load_library()
    column = library["Cu"].families[0].column

    # The Fe K edge (7.11 keV) lies below Cu K-alpha (8.05 keV); the Ni K edge (8.33) above.
    assert library["Fe"].absorption[column] > 2 * library["Ni"].absorption[column]


def test_detector_width_follows_counting_statistics() -> None:
    assert eds.fwhm(eds.MN_KALPHA, 130) == pytest.approx(0.130)
    assert pytest.approx(2.32, abs=0.01) == eds.FANO_SLOPE
    assert eds.fwhm(0.525, 130) < eds.fwhm(8.04, 130) < eds.fwhm(17.48, 130)


def test_top_hat_filter_takes_away_a_straight_background() -> None:
    kernel = eds.top_hat(0.01, 130)
    line = 500 + 30 * CHANNELS

    filtered = eds.apply(kernel, line)

    assert kernel.sum() == pytest.approx(0, abs=1e-12)
    assert np.abs(filtered[20:-20]).max() < 1e-9


def test_generation_rises_with_overvoltage_and_is_zero_below_the_edge() -> None:
    copper = eds.load_library()["Cu"].family("K")
    assert copper is not None

    assert copper.generation(8.0) == 0
    assert 0 < copper.generation(15) < copper.generation(20) < copper.generation(30)


# Finding and quantifying --------------------------------------------------------------------------


def test_the_sample_gives_its_composition() -> None:
    result = sample()

    found = atomic(result)
    assert set(found) == {"O", "Al", "Cu", "Zn"}
    for symbol, share in CATALYST.items():
        assert found[symbol] == pytest.approx(share, abs=1)
    assert sum(element.weight_percent for element in result.elements) == pytest.approx(100)
    assert all(
        element.family == "K" and element.detected and element.found for element in result.elements
    )
    assert result.r_squared is not None
    assert result.r_squared > 0.99


def test_the_sample_names_its_lines_and_the_escape_peak() -> None:
    labels = {peak.label: peak for peak in sample().peaks}

    assert labels[f"Cu K{ALPHA}1"].energy == pytest.approx(8.04, abs=0.01)
    assert labels[f"Escape of Cu K{ALPHA}1"].artifact
    assert labels[f"Escape of Cu K{ALPHA}1"].energy == pytest.approx(8.04 - 1.74, abs=0.02)
    assert f"O K{ALPHA}1" in labels


def test_absorption_weighs_on_light_elements() -> None:
    factors = {element.symbol: element.absorption for element in sample().elements}

    assert factors["O"] < 0.5 < factors["Cu"] <= 1


def test_mos2_shares_the_overlap_of_s_k_and_mo_l() -> None:
    found = atomic(run({"Mo": 33.3, "S": 66.7}, 15))

    assert found == pytest.approx({"Mo": 33.3, "S": 66.7}, abs=2)


def test_sulfur_hidden_under_lead_m_is_found() -> None:
    result = run({"Pb": 50, "S": 50}, 20)

    assert atomic(result) == pytest.approx({"Pb": 50, "S": 50}, abs=2)
    lead = next(element for element in result.elements if element.symbol == "Pb")
    assert lead.family == "L"


def test_oxygen_is_not_taken_for_vanadium() -> None:
    # V L-alpha lies under O K-alpha and V K-alpha under Ti K-beta.
    assert atomic(run({"Ti": 33.3, "O": 66.7}, 10)) == pytest.approx({"Ti": 33.3, "O": 66.7}, abs=1)


@pytest.mark.parametrize(
    "atoms",
    [
        {"Fe": 70.0, "Cr": 19.0, "Ni": 9.0, "Mn": 2.0},
        {"Fe": 33.3, "S": 66.7},
        {"Si": 33.3, "O": 66.7},
    ],
)
def test_no_element_is_made_up(atoms: dict[str, float]) -> None:
    beam = 15 if "Si" in atoms else 20

    assert atomic(run(atoms, beam)) == pytest.approx(atoms, abs=1)


@pytest.mark.parametrize("shift", [0.02, -0.025, 0.045])
def test_a_drifted_calibration_is_corrected(shift: float) -> None:
    result = run(CATALYST, 20, build_with={"shift": shift})

    assert result.calibrated
    assert result.energy_offset == pytest.approx(-shift * 1000, abs=2.5)
    assert atomic(result) == pytest.approx(CATALYST, abs=1)


def test_the_resolution_is_fitted_from_the_lines() -> None:
    result = run(CATALYST, 20, build_with={"resolution": 145.0}, resolution=130.0)

    assert result.resolution == pytest.approx(145, abs=3)
    assert atomic(result) == pytest.approx(CATALYST, abs=1)


def test_without_calibration_the_axis_and_resolution_stay() -> None:
    result = run(CATALYST, 20, calibrate=False, resolution=128.0)

    assert not result.calibrated
    assert result.energy_offset == 0
    assert result.energy_gain == 1
    assert result.resolution == 128


def test_energies_in_ev_give_the_same_answer() -> None:
    energy, counts = build(CATALYST, 20)

    result = eds.analyze(
        EdsRequest(
            energy=[value * 1000 for value in energy],
            counts=counts,
            beam_energy=20,
            energy_unit="ev",
        )
    )

    assert atomic(result) == pytest.approx(atomic(run(CATALYST, 20)), abs=0.05)


def test_the_elements_asked_for_are_quantified_and_marked() -> None:
    result = run(CATALYST, 20, elements=["Cu", "Zn", "O", "Al", "Fe"])

    iron = next(element for element in result.elements if element.symbol == "Fe")
    assert not iron.found
    assert not iron.detected
    assert iron.atomic_percent < 0.5


def test_unknown_elements_are_refused() -> None:
    with pytest.raises(eds.EdsError, match="Unknown element: Qq"):
        run(CATALYST, 20, elements=["Cu", "Qq"])


@pytest.mark.parametrize(("beam", "family"), [(20, "L"), (10, "M")])
def test_the_beam_decides_the_family(beam: float, family: str) -> None:
    result = run({"Pt": 5, "C": 95}, beam)

    platinum = next(element for element in result.elements if element.symbol == "Pt")
    assert platinum.family == family
    assert atomic(result)["Pt"] == pytest.approx(5, abs=1)


def test_fewer_counts_mean_larger_errors() -> None:
    rich = {element.symbol: element for element in run(CATALYST, 20).elements}
    poor = {
        element.symbol: element for element in run(CATALYST, 20, build_with={"scale": 2e4}).elements
    }

    for symbol in ("Cu", "O"):
        assert poor[symbol].atomic_error / poor[symbol].atomic_percent > (
            5 * rich[symbol].atomic_error / rich[symbol].atomic_percent
        )


def test_a_background_alone_has_no_elements() -> None:
    rng = np.random.default_rng(3)
    safe = np.maximum(CHANNELS, 0.05)
    expected = np.where(CHANNELS < 20, 200 * (20 - safe) / safe, 0) * (
        1 - np.exp(-((safe / 0.9) ** 3))
    )
    counts = rng.poisson(expected).astype(float)

    result = eds.analyze(
        EdsRequest(energy=CHANNELS.tolist(), counts=counts.tolist(), beam_energy=20)
    )

    assert result.elements == []
    assert result.r_squared is None


def test_a_spectrum_below_the_lines_is_refused() -> None:
    with pytest.raises(eds.EdsError, match="at least 50 channels"):
        eds.analyze(EdsRequest(energy=[i * 0.001 for i in range(100)], counts=[1.0] * 100))


# Endpoint -----------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    energy, counts = build(CATALYST, 20)
    return {"energy": energy, "counts": counts, "beam_energy": 20}


def test_eds_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_eds_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(EdsResult.model_fields)
    assert {element["symbol"] for element in result["elements"]} == set(CATALYST)


@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "elements": ["Qq"]})

    assert response.status_code == 422
    assert "Unknown element" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "resolution": 10})

    assert response.status_code == 422
