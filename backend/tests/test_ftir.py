"""FTIR: transmittance to absorbance, baselines, peaks and the functional groups they suggest."""

import math
import re
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import FtirRequest, FtirResult
from chart_studio_api.services import ftir, spectrum
from conftest import sign_in

URL = "/api/v1/ftir/analyze"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "ftir-ester-synthetic.csv"


def sample() -> tuple[list[float], list[float]]:
    data = pd.read_csv(SAMPLE, comment="#")
    return data.iloc[:, 0].tolist(), data.iloc[:, 1].tolist()


def run(wavenumber: list[float], intensity: list[float], **options: object) -> FtirResult:
    return ftir.analyze(FtirRequest(wavenumber=wavenumber, intensity=intensity, **options))  # type: ignore[arg-type]


def gaussian(x: np.ndarray, centre: float, height: float, fwhm: float) -> np.ndarray:
    return height * np.exp(-4 * math.log(2) * ((x - centre) / fwhm) ** 2)


# Absorbance -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("kind", "values", "absorbance"),
    [
        ("transmittance_percent", [100.0, 10.0, 1.0], [0.0, 1.0, 2.0]),
        ("transmittance", [1.0, 0.1, 0.01], [0.0, 1.0, 2.0]),
        ("absorbance", [0.0, 1.0, 2.0], [0.0, 1.0, 2.0]),
    ],
)
def test_transmittance_becomes_absorbance(
    kind: str, values: list[float], absorbance: list[float]
) -> None:
    result = spectrum.to_absorbance(np.array(values), kind)

    assert result.values == pytest.approx(absorbance)
    assert result.clipped == 0


def test_no_light_through_is_read_as_an_absorbance_of_four_and_counted() -> None:
    result = spectrum.to_absorbance(np.array([50.0, 0.0, -0.3]), "transmittance_percent")

    assert result.values[1:] == pytest.approx([4.0, 4.0])
    assert result.clipped == 2


# The sample -------------------------------------------------------------------------------------

# Every band the sample was made with, and the group that should come first for it.
SAMPLE_BANDS = [
    (1047, "co-ester-occ"),
    (1240, "co-ester-coc"),
    (1373, "ch3-bend"),
    (1447, "ch2-bend"),
    (1635, "hoh-bend"),
    (1742, "co-ester"),
    (2340, "co2-air"),
    (2360, "co2-air"),
    (2938, "ch-alkane"),
    (2982, "ch-alkane"),
    (3400, "oh-bonded"),
]


def test_every_band_of_the_sample_is_found_with_the_right_group_first() -> None:
    result = run(*sample())

    assert len(result.peaks) == len(SAMPLE_BANDS)
    for peak, (position, group) in zip(result.peaks, SAMPLE_BANDS, strict=True):
        # The broad O-H band is the sum of a band and a sloping background, so its top moves.
        assert peak.position == pytest.approx(position, abs=15 if position == 3400 else 1)
        assert peak.groups[0] == group, position


def test_heights_are_absorbance_above_the_baseline_and_the_transmittance_is_read_off() -> None:
    result = run(*sample())

    carbonyl = next(peak for peak in result.peaks if abs(peak.position - 1742) < 1)
    assert carbonyl.height == pytest.approx(1.05, rel=0.03)
    assert carbonyl.relative_intensity == 100
    assert carbonyl.transmittance == pytest.approx(8.1, abs=0.3)
    assert carbonyl.fwhm == pytest.approx(20, rel=0.05)


def test_the_result_lists_the_groups_its_peaks_name_and_no_others() -> None:
    result = run(*sample())

    named = {group for peak in result.peaks for group in peak.groups}
    assert {group.id for group in result.groups} == named
    assert all(group.name_fa for group in result.groups)


def test_absorbance_data_gives_the_same_peaks_as_its_transmittance() -> None:
    wavenumber, percent = sample()
    absorbance = (-np.log10(np.array(percent) / 100)).tolist()

    from_t = run(wavenumber, percent)
    from_a = run(wavenumber, absorbance, y_kind="absorbance")

    assert [peak.position for peak in from_a.peaks] == pytest.approx(
        [peak.position for peak in from_t.peaks]
    )
    assert all(peak.transmittance is None for peak in from_a.peaks)


def test_a_fraction_of_transmittance_gives_the_same_result_in_percent() -> None:
    wavenumber, percent = sample()
    fraction = (np.array(percent) / 100).tolist()

    from_percent = run(wavenumber, percent)
    from_fraction = run(wavenumber, fraction, y_kind="transmittance")

    assert from_fraction.y_kind == "transmittance"
    assert [peak.transmittance for peak in from_fraction.peaks] == pytest.approx(
        [peak.transmittance for peak in from_percent.peaks]
    )


@pytest.mark.parametrize("method", ["rubberband", "arpls", "none"])
def test_corrected_is_smoothed_minus_baseline(method: str) -> None:
    result = run(*sample(), baseline_method=method)

    corrected = np.array(result.smoothed) - np.array(result.baseline)
    assert np.allclose(result.corrected, corrected)
    if method == "none":
        assert not any(result.baseline)


def test_the_rubberband_stays_under_the_spectrum() -> None:
    result = run(*sample())

    assert np.all(np.array(result.baseline) <= np.array(result.smoothed) + 1e-6)


def test_points_come_back_sorted_by_wavenumber() -> None:
    wavenumber, percent = sample()

    result = run(wavenumber, percent)

    assert wavenumber[0] > wavenumber[-1]
    assert result.wavenumber == sorted(wavenumber)


def test_a_flat_spectrum_has_no_peaks() -> None:
    wavenumber = list(range(400, 4000, 4))

    result = run(wavenumber, [90.0] * len(wavenumber))

    assert result.peaks == []
    assert result.groups == []


# Suggesting groups ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("fwhm", "shape"),
    [(10, "sharp"), (39.9, "sharp"), (40, "medium"), (150, "broad"), (400, "very broad")],
)
def test_the_shape_of_a_band_comes_from_its_width(fwhm: float, shape: str) -> None:
    assert ftir.SHAPES[ftir.shape_of(fwhm)] == shape


def test_a_sharp_band_is_offered_the_sharp_groups_first() -> None:
    library = ftir.load_library()

    # Just above the alkane C-H range, inside the very broad O-H of acids.
    assert ftir.groups_for(2982, 20, 10, library)[0] == "ch-alkane"
    # The same place, but a band 400 cm-1 wide.
    assert ftir.groups_for(2982, 400, 10, library)[0] == "oh-acid"


def test_groups_further_than_the_tolerance_are_not_offered() -> None:
    library = ftir.load_library()

    # 2200 is 10 cm-1 below the nitrile range (2210 to 2260).
    assert "cn-nitrile" in ftir.groups_for(2200, 10, 10, library)
    assert "cn-nitrile" not in ftir.groups_for(2200, 10, 5, library)
    assert ftir.groups_for(3900, 10, 0, library) == []


def test_at_most_four_groups_are_offered() -> None:
    library = ftir.load_library()

    assert len(ftir.groups_for(1050, 60, 100, library)) == ftir.MAX_GROUPS_PER_PEAK


def test_the_library_is_sound() -> None:
    library = ftir.load_library()
    ids = [group.id for group in library]

    assert len(ids) == len(set(ids))
    for group in library:
        assert 400 <= group.low < group.high <= 4000, group.id
        assert group.bond, group.id
        assert group.name_en, group.id
        # Written in Persian letters.
        assert re.search(r"[\u0600-\u06ff]", group.name_fa), group.id


# Endpoint ---------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    wavenumber, percent = sample()
    return {"wavenumber": wavenumber, "intensity": percent}


def test_ftir_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    response = client.post(URL, json=body())

    assert response.status_code == 401


@pytest.mark.db
def test_ftir_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert len(result["peaks"]) == len(SAMPLE_BANDS)
    assert result["y_kind"] == "transmittance_percent"
    assert set(result) == {
        "y_kind",
        "wavenumber",
        "absorbance",
        "smoothed",
        "baseline",
        "corrected",
        "clipped",
        "peaks",
        "groups",
    }


@pytest.mark.parametrize(
    ("wavenumber", "intensity", "message"),
    [
        (list(range(100, 130)), list(range(29)), "same length"),
        ([100.0] * 2 + list(range(102, 130)), [1.0] * 30, "repeated"),
        (list(range(-30, 0)), [1.0] * 30, "between 0 and 15000"),
    ],
)
@pytest.mark.db
def test_endpoint_refuses_spectra_it_cannot_analyse(
    pro_client: TestClient, wavenumber: list[float], intensity: list[float], message: str
) -> None:
    response = pro_client.post(URL, json={"wavenumber": wavenumber, "intensity": intensity})

    assert response.status_code == 422
    assert message in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "y_kind": "reflectance"})

    assert response.status_code == 422
