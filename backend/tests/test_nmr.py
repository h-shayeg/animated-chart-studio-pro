"""NMR: referencing, multiplets and couplings, integrals and proton ratios, the solvent's signals,
and the data line, checked on a synthetic spectrum of ethyl (E)-4-methoxycinnamate in CDCl3 and on
spectra built from known lines."""

from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import NmrRequest, NmrResult, NmrSignal
from chart_studio_api.services import nmr
from chart_studio_api.services.datasets import read_table
from conftest import sign_in

URL = "/api/v1/nmr/analyze"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "nmr-methoxycinnamate-synthetic.jdx"
FREQUENCY = 400.13


def read() -> tuple[list[float], list[float]]:
    table = read_table(SAMPLE.name, SAMPLE.read_bytes())
    return table.iloc[:, 0].tolist(), table.iloc[:, 1].tolist()


def run(**options: object) -> NmrResult:
    shift, intensity = read()
    settings: dict[str, object] = {"frequency": FREQUENCY, "solvent": "cdcl3", **options}
    return nmr.analyze(NmrRequest(shift=shift, intensity=intensity, **settings))  # type: ignore[arg-type]


Signal = tuple[float, float, list[float]]


def model(
    signals: list[Signal],
    *,
    low: float = -0.5,
    high: float = 10.0,
    points: int = 32768,
    frequency: float = FREQUENCY,
    width: float = 0.9,
    noise: float = 0.5,
    seed: int = 1,
) -> tuple[list[float], list[float]]:
    """A spectrum of first-order multiplets: (centre in ppm, nuclei, couplings in Hz)."""
    ppm = np.linspace(low, high, points)
    hz = ppm * frequency
    y = np.zeros(points)
    half = width / 2
    for centre, nuclei, couplings in signals:
        lines = [(0.0, 1.0)]
        for coupling in couplings:
            lines = [(p + side * coupling / 2, w / 2) for p, w in lines for side in (-1, 1)]
        for offset, weight in lines:
            y += (
                1000
                * nuclei
                * weight
                * half**2
                / ((hz - centre * frequency - offset) ** 2 + half**2)
            )
    y += np.random.default_rng(seed).normal(0, noise, points)
    return ppm.tolist(), y.tolist()


def analyse(signals: list[Signal], **options: object) -> NmrResult:
    shift, intensity = model(signals)
    settings: dict[str, object] = {"frequency": FREQUENCY, **options}
    return nmr.analyze(NmrRequest(shift=shift, intensity=intensity, **settings))  # type: ignore[arg-type]


def near(result: NmrResult, shift: float) -> NmrSignal:
    return min(result.signals, key=lambda signal: abs(signal.shift - shift))


# The sample --------------------------------------------------------------------------------------


def test_the_axis_is_referenced_to_the_residual_chloroform() -> None:
    result = run()

    assert result.reference_found
    assert result.reference_expected == 7.26
    # The sample's axis is 0.025 ppm too high.
    assert result.offset == pytest.approx(-0.025, abs=0.001)
    assert near(result, 7.26).kind == "solvent"


def test_multiplets_and_couplings_are_read() -> None:
    result = run()

    expected = {
        7.64: ("d", [16.0]),
        7.47: ("d", [8.7]),
        6.90: ("d", [8.7]),
        6.31: ("d", [16.0]),
        4.25: ("q", [7.1]),
        3.83: ("s", []),
        1.33: ("t", [7.1]),
    }
    for shift, (name, couplings) in expected.items():
        signal = near(result, shift)
        assert signal.shift == pytest.approx(shift, abs=0.003)
        assert signal.multiplicity == name
        assert signal.couplings == pytest.approx(couplings, abs=0.1)


def test_integrals_give_the_proton_ratios() -> None:
    result = run()

    counts = {shift: near(result, shift) for shift in (7.64, 7.47, 6.90, 6.31, 4.25, 3.83, 1.33)}
    assert [signal.rounded for signal in counts.values()] == [1, 2, 2, 1, 2, 3, 3]
    for signal in counts.values():
        assert signal.count == pytest.approx(signal.rounded, abs=0.05)
    assert result.auto_count == 1


def test_solvent_water_standard_and_satellites_are_marked() -> None:
    result = run()

    assert near(result, 1.56).kind == "water"
    assert near(result, 1.56).multiplicity == "br s"
    assert near(result, 0.0).kind == "standard"
    satellites = [signal for signal in result.signals if signal.kind == "satellite"]
    assert [round(signal.shift, 2) for signal in satellites] == [4.01, 3.65]


def test_the_data_line_reports_the_sample_as_a_journal_does() -> None:
    assert run().data_line == (
        "\N{SUPERSCRIPT ONE}H NMR (400 MHz, CDCl3) \N{GREEK SMALL LETTER DELTA} "
        "7.64 (d, J = 16.0 Hz, 1H), 7.47 (d, J = 8.7 Hz, 2H), 6.90 (d, J = 8.7 Hz, 2H), "
        "6.31 (d, J = 16.0 Hz, 1H), 4.25 (q, J = 7.1 Hz, 2H), 3.83 (s, 3H), "
        "1.33 (t, J = 7.1 Hz, 3H)."
    )


def test_lines_point_to_their_signal() -> None:
    result = run()

    quartet = result.signals.index(near(result, 4.25))
    assert sum(line.signal == quartet for line in result.lines) == 4
    assert all(line.width == pytest.approx(1.0, abs=0.2) for line in result.lines[:3])


def test_without_referencing_the_axis_is_kept() -> None:
    result = run(reference="none")

    assert result.offset == 0
    assert not result.reference_found
    assert near(result, 4.25).shift == pytest.approx(4.275, abs=0.003)


# Multiplets --------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("couplings", "name", "reported"),
    [
        ([10.2, 3.1], "dd", [10.2, 3.1]),
        ([7.5, 1.8, 1.8], "dt", [7.5, 1.8]),
        ([7.2, 7.2, 2.4], "td", [7.2, 2.4]),
        ([12.0, 6.5, 2.2], "ddd", [12.0, 6.5, 2.2]),
        ([6.8] * 4, "quint", [6.8]),
        ([6.9] * 6, "sept", [6.9]),
    ],
)
def test_first_order_multiplets_are_named(
    couplings: list[float], name: str, reported: list[float]
) -> None:
    signal = analyse([(3.0, 1, couplings), (1.0, 3, [])]).signals[0]

    assert signal.multiplicity == name
    assert signal.couplings == pytest.approx(reported, abs=0.1)
    assert signal.shift == pytest.approx(3.0, abs=0.001)


def test_overlapping_signals_are_a_multiplet_with_their_range() -> None:
    result = analyse([(7.30, 2, [7.8]), (7.27, 2, [7.5, 7.5]), (7.24, 1, [7.4]), (2.0, 3, [])])

    signal = result.signals[0]
    assert signal.multiplicity == "m"
    assert signal.rounded == 5
    assert "7.31\N{EN DASH}7.23 (m, 5H)" in result.data_line


def test_lines_with_the_roof_effect_still_make_a_doublet() -> None:
    positions = np.array([100.0, 108.4])
    found = nmr.multiplet(positions, np.array([0.6, 1.0]), 0.35, 0.45)

    assert found is not None
    assert found.name == "d"
    assert found.couplings == pytest.approx([8.4])
    # Too lopsided to be one multiplet.
    assert nmr.multiplet(positions, np.array([0.2, 1.0]), 0.35, 0.45) is None


def test_the_largest_coupling_decides_which_lines_belong_together() -> None:
    signals: list[Signal] = [(5.0, 1, []), (5.04, 1, []), (2.0, 3, [])]

    together = analyse(signals)
    apart = analyse(signals, max_coupling=10)

    assert together.signals[0].multiplicity == "d"
    assert together.signals[0].couplings == pytest.approx([16.0], abs=0.1)
    assert [signal.multiplicity for signal in apart.signals[:2]] == ["s", "s"]


# Integrals ---------------------------------------------------------------------------------------


def test_the_smallest_signal_is_taken_as_whole_protons() -> None:
    result = analyse([(4.1, 2, [7.0, 7.0, 7.0]), (1.2, 3, [7.0, 7.0])])

    assert result.auto_count == 2
    assert [signal.rounded for signal in result.signals] == [2, 3]


def test_a_typed_reference_counts_the_integrals() -> None:
    result = analyse(
        [(4.1, 2, [7.0, 7.0, 7.0]), (1.2, 3, [7.0, 7.0])], integral_reference=1.2, reference_count=6
    )

    assert result.auto_count is None
    assert result.integral_reference == pytest.approx(1.2, abs=0.001)
    assert near(result, 4.1).count == pytest.approx(4.0, abs=0.05)


def test_an_internal_standard_gives_concentrations() -> None:
    # In water: DMSO (6 H, 1 mM) as the standard, methanol (CH3, 0.5 mM) and formate (0.2 mM).
    result = analyse(
        [(8.44, 0.2, []), (3.34, 1.5, []), (2.71, 6.0, [])],
        integral_reference=2.71,
        reference_count=6,
        standard_concentration=1.0,
    )

    assert near(result, 2.71).concentration == pytest.approx(6.0, rel=0.01)
    # mM of the nuclei: divided by 3 protons, 0.5 mM of methanol.
    assert near(result, 3.34).concentration == pytest.approx(1.5, rel=0.02)
    assert near(result, 8.44).concentration == pytest.approx(0.2, rel=0.03)


def test_concentrations_need_a_typed_reference() -> None:
    result = analyse([(3.34, 1.5, []), (2.71, 6.0, [])], standard_concentration=1.0)

    assert all(signal.concentration is None for signal in result.signals)


def test_small_signals_are_left_out() -> None:
    signals: list[Signal] = [(3.0, 3, []), (2.0, 0.05, [])]

    assert len(analyse(signals).signals) == 2
    assert len(analyse(signals, min_integral=5).signals) == 1


def test_a_reference_signal_that_is_not_there_is_explained() -> None:
    with pytest.raises(nmr.NmrError, match="No signal lies at 5 ppm"):
        analyse([(3.0, 3, [])], integral_reference=5)


# Referencing and solvents ------------------------------------------------------------------------


def test_a_quintet_of_dmso_d5_references_the_axis() -> None:
    # 1:2:3:2:1 from two deuterons, J(HD) = 1.9 Hz, 0.04 ppm off.
    result = analyse([(2.54, 0.3, [1.9] * 4), (7.1, 2, [8.0])], solvent="dmso-d6")

    assert result.offset == pytest.approx(-0.04, abs=0.0005)
    solvent = near(result, 2.50)
    assert solvent.kind == "solvent"
    assert solvent.multiplicity == "quint"


def test_the_standard_at_zero_references_the_axis() -> None:
    result = analyse([(0.02, 1, []), (3.0, 3, [])], reference="standard")

    assert result.offset == pytest.approx(-0.02, abs=0.0005)
    assert near(result, 0.0).kind == "standard"


def test_a_missing_reference_signal_leaves_the_axis() -> None:
    result = analyse([(3.0, 3, [])], solvent="cdcl3")

    assert not result.reference_found
    assert result.offset == 0
    assert result.reference_expected == 7.26


def test_carbon_spectra_reference_the_triplet_of_cdcl3() -> None:
    # 13C at 100.6 MHz: CDCl3 is a 1:1:1 triplet, J(CD) = 32 Hz; the whole axis is 0.3 ppm off.
    frequency = 100.6
    signals: list[Signal] = [(170.8, 1, []), (128.6, 2, []), (55.7, 1, [])]
    shift, intensity = model(signals, low=-5, high=220, points=65536, frequency=frequency)
    y = np.array(intensity)
    ppm = np.array(shift)
    for side in (-1, 0, 1):
        centre = (77.46 + side * 32.0 / frequency) * frequency
        y += 1500 * 0.45**2 / ((ppm * frequency - centre) ** 2 + 0.45**2)
    result = nmr.analyze(
        NmrRequest(
            shift=shift,
            intensity=y.tolist(),
            nucleus="13c",
            frequency=frequency,
            solvent="cdcl3",
        )
    )

    assert result.offset == pytest.approx(-0.3, abs=0.005)
    assert [signal.kind for signal in result.signals[2:5]] == ["solvent"] * 3
    assert result.data_line == (
        "\N{SUPERSCRIPT ONE}\N{SUPERSCRIPT THREE}C NMR (101 MHz, CDCl3) "
        "\N{GREEK SMALL LETTER DELTA} 170.5, 128.3, 55.4."
    )


def test_shifts_in_hz_become_ppm() -> None:
    shift, intensity = model([(3.0, 3, [7.0, 7.0])])
    hz = [value * FREQUENCY for value in shift]
    result = nmr.analyze(
        NmrRequest(shift=hz, intensity=intensity, shift_unit="hz", frequency=FREQUENCY)
    )

    assert result.signals[0].shift == pytest.approx(3.0, abs=0.001)
    assert result.signals[0].multiplicity == "t"


def test_shifts_far_beyond_any_nucleus_are_refused() -> None:
    shift, intensity = model([(3.0, 3, [])])
    hz = [value * FREQUENCY for value in shift]

    with pytest.raises(nmr.NmrError, match="choose Hz"):
        nmr.analyze(NmrRequest(shift=hz, intensity=intensity, frequency=FREQUENCY))


def test_the_baseline_is_taken_away() -> None:
    shift, intensity = model([(4.1, 2, [7.0, 7.0, 7.0]), (1.2, 3, [7.0, 7.0])])
    ppm = np.array(shift)
    tilted = np.array(intensity) + 40 + 15 * ppm - 1.2 * ppm**2

    fixed = nmr.analyze(NmrRequest(shift=shift, intensity=tilted.tolist()))
    kept = nmr.analyze(NmrRequest(shift=shift, intensity=intensity, baseline="none"))

    assert [signal.count for signal in fixed.signals] == pytest.approx([2, 3], abs=0.05)
    assert set(kept.baseline) == {0.0}


def test_narrow_noise_on_the_tail_of_a_line_is_not_a_line() -> None:
    # 128k points: more chances for noise to rise above the floor next to a large signal.
    shift, intensity = model(
        [(7.3, 5, [7.8]), (4.1, 2, [7.0] * 3), (1.2, 3, [7.0] * 2)], low=-2, high=14, points=131072
    )
    result = nmr.analyze(NmrRequest(shift=shift, intensity=intensity))

    assert [signal.multiplicity for signal in result.signals] == ["d", "q", "t"]


def test_a_64k_spectrum_is_returned_small_enough_to_save() -> None:
    shift, intensity = model([(7.3, 5, [7.8]), (1.2, 3, [7.0, 7.0])], low=-2, high=14, points=65536)
    result = nmr.analyze(NmrRequest(shift=shift, intensity=intensity))

    # A saved analysis may hold 5 MB; the file's own intensities are saved beside the result.
    assert len(result.model_dump_json()) < 3_000_000
    assert result.shift[1] - result.shift[0] == pytest.approx(16 / 65535, abs=2e-7)
    assert nmr.significant_decimals(np.array([3000.0, -2.0])) == 2
    assert nmr.significant_decimals(np.zeros(3)) == 0


def test_noise_alone_has_no_signal() -> None:
    noise = np.random.default_rng(3).normal(0, 1, 4096)

    with pytest.raises(nmr.NmrError, match="No signal"):
        nmr.analyze(NmrRequest(shift=np.linspace(0, 10, 4096).tolist(), intensity=noise.tolist()))


# The endpoint ------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    shift, intensity = read()
    return {"shift": shift, "intensity": intensity, "frequency": FREQUENCY, "solvent": "cdcl3"}


def test_nmr_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_nmr_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(NmrResult.model_fields)
    assert result["data_line"].endswith("1.33 (t, J = 7.1 Hz, 3H).")


@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "integral_reference": 9.5})

    assert response.status_code == 422
    assert "No signal lies at 9.5 ppm" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "nucleus": "15n"})

    assert response.status_code == 422
