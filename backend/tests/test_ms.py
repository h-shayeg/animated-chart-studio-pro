"""Mass spectrometry: peaks, isotope clusters and charges, neutral masses from adducts, and a
formula's adducts compared with the spectrum, checked on a synthetic ESI(+) mzML file and on
spectra built from known ions. Exact masses are checked against published values."""

from collections import Counter
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import MsRequest, MsResult
from chart_studio_api.services import ms
from chart_studio_api.services.datasets import read_table
from conftest import sign_in

URL = "/api/v1/ms/analyze"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "ms-caffeine-esi-synthetic.mzML"
# The sample's ions are 1.5 ppm heavy.
ERROR_PPM = 1.5


def read() -> tuple[list[float], list[float]]:
    table = read_table(SAMPLE.name, SAMPLE.read_bytes())
    return table.iloc[:, 0].tolist(), table.iloc[:, 1].tolist()


def run(**options: object) -> MsResult:
    mz, intensity = read()
    return ms.analyze(MsRequest(mz=mz, intensity=intensity, **options))  # type: ignore[arg-type]


def adduct(result: MsResult, name: str) -> ms.MsAdduct:
    assert result.formula is not None
    return next(item for item in result.formula.adducts if item.name == name)


# Formulas and exact masses --------------------------------------------------------------------


def test_exact_masses_match_published_values() -> None:
    # Caffeine: monoisotopic 194.080376, average 194.19 (PubChem); [M+H]+ 195.087652.
    caffeine = ms.parse_formula("C8H10N4O2")
    assert sum(ms.monoisotopic(s) * n for s, n in caffeine.items()) == pytest.approx(
        194.080376, abs=1e-6
    )
    assert sum(ms.average(s) * n for s, n in caffeine.items()) == pytest.approx(194.19, abs=0.01)
    protonated = ms.ion_atoms(caffeine, ms.ADDUCTS["positive"][0])
    assert protonated is not None
    assert ms.ion_mz(protonated, 1) == pytest.approx(195.087652, abs=1e-6)
    # The radical cation of dichlorobenzene loses only an electron.
    assert ms.ion_mz(ms.parse_formula("C6H4Cl2"), 1) == pytest.approx(145.968457, abs=1e-6)


@pytest.mark.parametrize(
    ("text", "hill"),
    [
        ("C8H10N4O2", "C8H10N4O2"),
        ("Cu(NO3)2", "CuN2O6"),
        ("CuSO4.5H2O", "CuH10O9S"),
        ("[Fe(CN)6]3", "C18Fe3N18"),
        ("CH3CH2OH", "C2H6O"),
        ("C2D6O", "C2D6O"),
    ],
)
def test_formulas_are_read_and_written_in_hill_order(text: str, hill: str) -> None:
    assert ms.hill(ms.parse_formula(text)) == hill


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("C8Xx2", "Xx is not an element"),
        ("C2H(", "leaves a bracket open"),
        ("C2)H", "closes a bracket"),
        ("C2-H", "cannot read"),
        ("  ", "no atoms"),
        ("C100000H2", "more than"),
    ],
)
def test_formulas_that_cannot_be_read_are_explained(text: str, message: str) -> None:
    with pytest.raises(ms.MsError, match=message):
        ms.parse_formula(text)


def test_isotope_patterns_follow_the_abundances() -> None:
    def relative(formula: str) -> dict[int, float]:
        lines = ms.pattern(ms.parse_formula(formula))
        light = next(share for shift, share, _ in lines if shift == 0)
        return {shift: share / light for shift, share, _ in lines}

    # 1.07 % 13C: 100 carbons give M+1 at 108 % of M.
    assert relative("C100")[1] == pytest.approx(100 * 0.0107 / 0.9893, rel=1e-3)
    # Two chlorines: M+2 at 2 x 24.24 / 75.76; bromine: 49.31 / 50.69.
    assert relative("Cl2")[2] == pytest.approx(2 * 0.2424 / 0.7576, rel=1e-6)
    assert relative("Br")[2] == pytest.approx(0.4931 / 0.5069, rel=1e-6)
    # Iron's most abundant isotope is 56Fe: 54Fe stands two below the monoisotopic peak.
    assert ms.pattern(Counter({"Fe": 1}))[0][0] == -2


def test_chlorine_and_bromine_are_told_apart_by_their_pattern() -> None:
    assert ms.halogens([0.32]) == "Cl"
    assert ms.halogens([0.97]) == "Br"
    assert ms.halogens([0.96, 0.31, 0.03]) == "Cl3"
    assert ms.halogens([1.30, 0.31]) == "BrCl"
    assert ms.halogens([0.5, 0.5]) is None


# The sample ---------------------------------------------------------------------------------------


def test_the_sample_is_profile_data_with_its_peaks_and_resolution() -> None:
    result = run()

    assert result.mode == "profile"
    assert result.base_mz == pytest.approx(195.087652 * (1 + ERROR_PPM * 1e-6), abs=2e-4)
    base = next(peak for peak in result.peaks if peak.relative == 100)
    assert base.resolution == pytest.approx(30_000, rel=0.1)


def test_isotope_clusters_give_charges_and_halogens() -> None:
    clusters = {round(c.mz, 2): c for c in run().clusters}

    assert clusters[195.09].charge == 1
    assert clusters[530.79].charge == 2
    assert clusters[296.02].halogens == "Cl2"
    assert clusters[195.09].halogens is None


def test_pairs_of_adducts_give_the_neutral_mass() -> None:
    neutrals = run().neutral_masses

    assert len(neutrals) == 1
    assert neutrals[0].mass == pytest.approx(194.080376, abs=1e-3)
    assert [ion.name for ion in neutrals[0].ions] == ["[M+H]+", "[M+Na]+", "[M+K]+", "[2M+Na]+"]


def test_a_formula_finds_its_adducts_with_their_errors() -> None:
    result = run(formula="C8H10N4O2")

    assert result.formula is not None
    assert result.formula.formula == "C8H10N4O2"
    assert result.formula.adducts[result.formula.best or 0].name == "[M+H]+"
    for name in ("[M+H]+", "[M+Na]+", "[M+K]+", "[2M+Na]+"):
        found = adduct(result, name)
        assert found.found
        assert found.error_ppm == pytest.approx(ERROR_PPM, abs=0.5)
        assert (found.score or 0) > 0.85
    assert not adduct(result, "[M+NH4]+").found
    assert adduct(result, "[M+NH4]+").score is None


def test_the_pattern_of_a_chlorinated_ion_matches() -> None:
    found = adduct(run(formula="C14H11Cl2NO2"), "[M+H]+")

    assert found.mz == pytest.approx(296.023960, abs=1e-5)
    assert (found.score or 0) > 0.95
    shares = [row.relative for row in found.pattern]
    assert shares[2] == pytest.approx(0.64, abs=0.03)


def test_a_wrong_tolerance_misses_the_ions() -> None:
    found = adduct(run(formula="C8H10N4O2", tolerance=0.5), "[M+H]+")

    assert not found.found
    assert found.error_ppm is None


def test_small_peaks_are_left_out_of_the_list() -> None:
    assert len(run(min_intensity=10).peaks) < len(run().peaks)


# Built spectra ------------------------------------------------------------------------------------


def centroids(ions: list[tuple[float, float]]) -> MsRequest:
    return MsRequest(mz=[m for m, _ in ions], intensity=[i for _, i in ions], mode="auto")


def test_unit_mass_centroids_match_a_formula_in_da() -> None:
    # EI of 1,2-dichlorobenzene at unit resolution: M+. 146, 148, 150 and fragments.
    ions = [
        (75.0, 22),
        (111.0, 38),
        (113.0, 12),
        (146.0, 100),
        (147.0, 6.6),
        (148.0, 64),
        (149.0, 4.2),
        (150.0, 10.3),
    ]
    request = centroids(ions).model_copy(
        update={"formula": "C6H4Cl2", "tolerance": 0.4, "tolerance_unit": "da"}
    )

    result = ms.analyze(request)

    assert result.mode == "centroid"
    # Unit resolution cannot tell isotope spacings from fragment steps.
    assert result.clusters == []
    radical = adduct(result, "[M]+.")
    assert radical.found
    assert (radical.score or 0) > 0.95


def test_negative_ions_and_their_neutral_mass() -> None:
    # Benzoic acid: [M-H]- 121.0295 and [M+Cl]- 157.0062 (35Cl) with its 37Cl peak.
    ions = [(121.02950, 100), (122.03286, 7.6), (157.00618, 30), (158.00954, 2.3), (159.00323, 9.6)]
    request = centroids(ions).model_copy(update={"polarity": "negative", "formula": "C7H6O2"})

    result = ms.analyze(request)

    assert adduct(result, "[M-H]-").found
    assert adduct(result, "[M+Cl]-").found
    assert result.neutral_masses[0].mass == pytest.approx(122.03678, abs=1e-3)
    assert result.formula is not None
    assert "[M+H]+" not in [item.name for item in result.formula.adducts]


def test_adducts_the_molecule_cannot_make_are_left_out() -> None:
    request = centroids([(100.0, 1.0)]).model_copy(update={"polarity": "negative", "formula": "C"})

    result = ms.analyze(request)

    assert result.formula is not None
    assert "[M-H]-" not in [item.name for item in result.formula.adducts]


def test_a_large_profile_spectrum_is_quick() -> None:
    mz = np.linspace(100, 1100, 131_072)
    intensity = 1e5 * np.exp(-0.5 * ((mz - 500.0) / 0.01) ** 2) + 10
    result = ms.analyze(MsRequest(mz=mz.tolist(), intensity=intensity.tolist()))

    assert result.mode == "profile"
    assert result.base_mz == pytest.approx(500.0, abs=1e-3)


@pytest.mark.parametrize(
    ("mz", "intensity", "message"),
    [
        ([0.0, 1.0], [1.0, 2.0], "between 0 and"),
        ([1.0, 2.0], [0.0, 0.0], "no positive intensity"),
        ([1.0, 2.0], [1.0], "same length"),
    ],
)
def test_spectra_that_cannot_be_used_are_explained(
    mz: list[float], intensity: list[float], message: str
) -> None:
    with pytest.raises(ms.MsError, match=message):
        ms.analyze(MsRequest(mz=mz, intensity=intensity))


# The endpoint -------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    mz, intensity = read()
    return {"mz": mz, "intensity": intensity, "formula": "C8H10N4O2"}


def test_ms_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_ms_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(MsResult.model_fields)
    assert result["formula"]["adducts"][0]["found"] is True


@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "formula": "C8Qq"})

    assert response.status_code == 422
    assert "Qq is not an element" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "max_charge": 0})

    assert response.status_code == 422
