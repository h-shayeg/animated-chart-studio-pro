"""UV-Vis: absorbance and the Kubelka-Munk function, peaks, the Tauc plot and the band gap, and
the Beer-Lambert law, checked on synthetic spectra whose answers are known."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.orm import Session

from chart_studio_api.schemas import UvVisRequest, UvVisResult
from chart_studio_api.services import uvvis
from conftest import sign_in

URL = "/api/v1/uvvis/analyze"
SAMPLES = Path(__file__).resolve().parents[2] / "samples"
POWDER = SAMPLES / "uvvis-tio2-reflectance-synthetic.csv"
DYE = SAMPLES / "uvvis-dye-absorbance-synthetic.csv"
HC = uvvis.HC


def read(path: Path) -> tuple[list[float], list[float]]:
    data = pd.read_csv(path, comment="#")
    return data.iloc[:, 0].tolist(), data.iloc[:, 1].tolist()


def run(wavelength: list[float], intensity: list[float], **options: object) -> UvVisResult:
    return uvvis.analyze(UvVisRequest(wavelength=wavelength, intensity=intensity, **options))  # type: ignore[arg-type]


def powder(
    gap: float,
    kind: str = "direct",
    *,
    stray: float = 0.05,
    noise: float = 0.12,
    below: float = 0.0,
    seed: int = 1,
) -> tuple[list[float], list[float]]:
    """A powder's diffuse reflectance in percent, from 900 to 220 nm.

    Above the gap F(R) follows sqrt(E - gap) / E for a direct transition and (E - gap)^2 / E for
    an indirect one, so the Tauc plot of that kind is a straight line meeting zero at the gap.
    Below it there is an Urbach tail, a little scattering and `below` of absorption; stray light
    keeps the reflectance from falling to zero.
    """
    rng = np.random.default_rng(seed)
    wavelength = np.arange(900.0, 219.0, -1.0)
    energy = HC / wavelength
    above = np.clip(energy - gap, 0, None)
    if kind == "direct":
        edge, tail = 12 * np.sqrt(above) / energy, 0.6
    else:
        edge, tail = 36 * above**2 / energy, 0.02
    function = edge + tail * np.exp(np.clip(energy - gap, None, 0) / 0.04) * (energy < gap)
    function = function + 0.004 + below
    reflectance = 1 + function - np.sqrt(function**2 + 2 * function)
    reflectance = reflectance + stray * (1 - reflectance)
    measured = 100 * reflectance + rng.normal(0, noise, wavelength.size)
    return wavelength.tolist(), measured.tolist()


def gap_of(result: UvVisResult) -> float:
    assert result.tauc.fit is not None
    return result.tauc.fit.band_gap


# Units ------------------------------------------------------------------------------------------


def test_the_kubelka_munk_function_of_a_reflectance() -> None:
    result = uvvis.kubelka_munk(np.array([100.0, 50.0, 20.0]), "reflectance_percent")

    # (1 - R)^2 / 2R
    assert result.values == pytest.approx([0.0, 0.25, 1.6])
    assert result.clipped == 0
    assert uvvis.kubelka_munk(np.array([0.5]), "reflectance").values == pytest.approx([0.25])


def test_a_reflectance_that_cannot_be_measured_is_held_in_range_and_counted() -> None:
    result = uvvis.kubelka_munk(np.array([0.0, -2.0, 104.0, 50.0]), "reflectance_percent")

    assert result.clipped == 3
    assert np.isfinite(result.values).all()
    # Above 100 % is read as 100 %: nothing absorbed.
    assert result.values[2] == 0


def test_transmittance_becomes_absorbance_and_absorbance_stays() -> None:
    assert uvvis.to_values(np.array([10.0, 100.0]), "transmittance_percent").values == (
        pytest.approx([1.0, 0.0])
    )
    assert uvvis.to_values(np.array([0.4]), "absorbance").values == pytest.approx([0.4])


# The Tauc plot ----------------------------------------------------------------------------------


def test_the_tauc_plot_is_f_h_nu_to_its_power_scaled_to_one() -> None:
    energy = np.array([2.0, 3.0, 4.0])
    values = np.array([-1.0, 1.0, 2.0])

    direct = uvvis.tauc_values(energy, values, 2.0)
    indirect = uvvis.tauc_values(energy, values, 0.5, scale=False)

    assert direct == pytest.approx([0.0, 9 / 64, 1.0])
    assert indirect == pytest.approx([0.0, np.sqrt(3), np.sqrt(8)])


def test_a_line_through_points() -> None:
    x = np.array([1.0, 2.0, 3.0, 4.0])
    line = uvvis.fit_line(x, 2 * x - 1)

    assert line is not None
    assert (line.slope, line.intercept, line.r_squared) == pytest.approx((2.0, -1.0, 1.0))
    assert uvvis.fit_line(np.array([1.0, 1.0]), np.array([0.0, 1.0])) is None


def test_the_local_noise_sees_noise_and_not_a_smooth_trend() -> None:
    x = np.linspace(0, 1, 400)
    trend = 3 * x + x**2
    noisy = trend + np.random.default_rng(0).normal(0, 0.01, x.size)

    assert np.median(uvvis.local_noise(noisy)) == pytest.approx(0.01, rel=0.25)
    assert np.max(uvvis.local_noise(trend)) < 1e-4


@pytest.mark.parametrize("gap", [2.4, 3.2, 3.8])
@pytest.mark.parametrize("kind", ["direct", "indirect"])
@pytest.mark.parametrize("stray", [0.0, 0.05])
def test_the_band_gap_is_found_for_each_kind_of_transition(
    gap: float, kind: str, stray: float
) -> None:
    result = run(*powder(gap, kind, stray=stray), y_kind="reflectance_percent", transition=kind)

    assert gap_of(result) == pytest.approx(gap, abs=0.02)
    fit = result.tauc.fit
    assert fit is not None
    assert fit.automatic
    assert fit.r_squared > 0.97
    assert gap < fit.low + 0.1
    assert fit.edge_wavelength == pytest.approx(HC / fit.band_gap)


@pytest.mark.parametrize("seed", range(4))
def test_the_band_gap_holds_in_noisy_data(seed: int) -> None:
    # Three times the noise of the other powders: the gap spreads by about 0.01 eV and stays
    # well within the 0.05 eV the Tauc method is usually trusted to.
    data = powder(3.2, noise=0.4, seed=seed)

    assert gap_of(run(*data, y_kind="reflectance_percent")) == pytest.approx(3.2, abs=0.04)


def test_the_sample_powder_has_its_band_gap() -> None:
    result = run(*read(POWDER), y_kind="reflectance_percent")
    fit = result.tauc.fit

    assert result.quantity == "kubelka_munk"
    assert fit is not None
    assert fit.band_gap == pytest.approx(3.20, abs=0.02)
    assert 3.2 <= fit.low < fit.high <= 3.5
    assert fit.r_squared > 0.99
    # The plot is drawn from low to high energy, scaled to one.
    assert result.tauc.energy == sorted(result.tauc.energy)
    assert max(result.tauc.values) == pytest.approx(1.0)
    assert result.tauc.exponent == 2.0


def test_absorption_below_the_gap_is_corrected_by_the_baseline() -> None:
    plain = run(*powder(3.2, "indirect"), y_kind="reflectance_percent", transition="indirect")
    modified = run(
        *powder(3.2, "indirect", below=0.3), y_kind="reflectance_percent", transition="indirect"
    )
    baseline = modified.tauc.baseline

    # The absorption below the gap pulls the Tauc line down; where it meets the baseline it is
    # back near the gap.
    assert gap_of(modified) < gap_of(plain) - 0.1
    assert baseline is not None
    assert abs(baseline.band_gap - 3.2) < abs(gap_of(modified) - 3.2)
    assert baseline.band_gap == pytest.approx(3.2, abs=0.08)
    assert baseline.high < gap_of(modified)


def test_no_baseline_when_nothing_is_absorbed_below_the_gap() -> None:
    result = run(*powder(3.2, stray=0.0), y_kind="reflectance_percent")

    assert result.tauc.baseline is None


def test_a_spectrum_without_an_edge_has_no_band_gap() -> None:
    result = run(list(np.arange(300.0, 700.0)), [50.0] * 400, y_kind="reflectance_percent")

    assert result.tauc.fit is None
    assert result.tauc.baseline is None
    assert result.peaks == []


@pytest.mark.parametrize(
    "absorbance",
    [
        # Falling toward the ultraviolet, and nothing absorbed at all.
        [1.0 - 0.004 * index for index in range(200)],
        [0.0] * 200,
    ],
)
def test_a_spectrum_that_does_not_rise_has_no_band_gap(absorbance: list[float]) -> None:
    wavelength = list(np.arange(300.0, 500.0)[::-1])

    assert run(wavelength, absorbance).tauc.fit is None


def test_a_rise_lost_in_the_noise_is_not_steep() -> None:
    energy = np.linspace(2.0, 4.0, 200)

    steepest = uvvis.steepest_point(energy, np.linspace(0.0, 0.01, 200), np.ones(200))

    assert steepest is None


def test_noise_alone_has_no_band_gap() -> None:
    noise = np.random.default_rng(3).normal(0.0, 0.01, 400)

    assert run(list(np.arange(300.0, 700.0)), noise.tolist()).tauc.fit is None


@pytest.mark.parametrize(
    ("kept", "dropped"), [("MIN_R_SQUARED", "MIN_RISE"), ("MIN_RISE", "MIN_R_SQUARED")]
)
def test_each_guard_alone_keeps_noise_from_making_a_band_gap(
    monkeypatch: pytest.MonkeyPatch, kept: str, dropped: str
) -> None:
    # A few noise spikes can line up steeply; how well they fit a line and how far they rise
    # above the noise each tell them from an edge.
    monkeypatch.setattr(uvvis, dropped, 0.0)
    wavelength = list(np.arange(300.0, 700.0))

    for seed in range(80):
        noise = np.random.default_rng(seed).normal(0.0, 0.01, 400)
        assert run(wavelength, noise.tolist()).tauc.fit is None, (kept, seed)


def test_the_band_gap_is_found_in_coarse_steps() -> None:
    wavelength, reflectance = powder(3.2)

    result = run(wavelength[::5], reflectance[::5], y_kind="reflectance_percent")

    # Steps of 5 nm are 0.04 eV apart at the edge.
    assert gap_of(result) == pytest.approx(3.2, abs=0.05)


def test_an_edge_that_runs_to_the_end_of_the_spectrum() -> None:
    # Absorbance whose direct Tauc plot is straight from a gap of 3.0 eV to the last point.
    wavelength = np.arange(300.0, 501.0)
    energy = HC / wavelength
    absorbance = np.sqrt(np.clip(energy - 3.0, 0, None)) / energy

    result = run(wavelength.tolist(), absorbance.tolist(), smoothing_window=0)

    assert gap_of(result) == pytest.approx(3.0, abs=0.01)
    assert result.tauc.fit is not None
    assert result.tauc.fit.high == pytest.approx(HC / 300)


def test_no_baseline_when_the_spectrum_starts_just_below_the_gap() -> None:
    wavelength, reflectance = powder(3.2, "indirect", below=0.3)
    # From 425 nm (2.92 eV): the line meets zero near 3.0 eV, but nothing was measured in the
    # half electronvolt below it where the baseline would be drawn.
    kept = [index for index, value in enumerate(wavelength) if value <= 425]

    result = run(
        [wavelength[index] for index in kept],
        [reflectance[index] for index in kept],
        y_kind="reflectance_percent",
        transition="indirect",
    )

    assert result.tauc.fit is not None
    assert result.tauc.baseline is None


def test_the_local_noise_of_a_short_spectrum_is_one_number() -> None:
    noise = uvvis.local_noise(np.array([0.0, 1.0, 0.0, 1.0, 0.0]))

    assert noise.size == 5
    assert len(set(noise.tolist())) == 1


def test_a_given_fit_range_is_used() -> None:
    result = run(*powder(3.2), y_kind="reflectance_percent", fit_low=3.25, fit_high=3.4)
    fit = result.tauc.fit

    assert fit is not None
    assert not fit.automatic
    assert 3.25 <= fit.low < fit.high <= 3.4
    assert fit.band_gap == pytest.approx(3.2, abs=0.03)


@pytest.mark.parametrize(
    ("low", "high", "message"),
    [
        (3.25, 3.252, "Fewer than 3 points"),
        # Below the edge, and where the dye's main band falls on its high-energy side.
        (2.0, 2.5, "does not rise to meet zero"),
        (1.90, 1.97, "does not rise to meet zero"),
    ],
)
def test_a_fit_range_without_an_edge_is_refused(low: float, high: float, message: str) -> None:
    data = read(DYE) if low == 1.90 else powder(3.2)
    kind = "absorbance" if low == 1.90 else "reflectance_percent"
    with pytest.raises(uvvis.UvVisError, match=message):
        run(*data, y_kind=kind, fit_low=low, fit_high=high)


@pytest.mark.parametrize(("low", "high"), [(3.0, None), (None, 3.0), (3.4, 3.2)])
def test_a_fit_range_needs_both_ends_in_order(low: float | None, high: float | None) -> None:
    with pytest.raises(ValidationError):
        UvVisRequest(wavelength=[300.0] * 20, intensity=[1.0] * 20, fit_low=low, fit_high=high)


# Peaks and Beer-Lambert -------------------------------------------------------------------------


def test_the_dye_has_its_bands_and_concentration() -> None:
    result = run(*read(DYE), epsilon=74_000)

    assert [round(peak.position) for peak in result.peaks] == [246, 292, 663]
    main = result.peaks[-1]
    assert main.height == pytest.approx(0.74, abs=0.005)
    assert main.relative_intensity == pytest.approx(100)
    assert main.energy == pytest.approx(HC / main.position)
    beer = result.beer_lambert
    assert beer is not None
    # c = A / (epsilon l): 10 umol/L.
    assert beer.wavelength == pytest.approx(main.position)
    assert beer.concentration == pytest.approx(1e-5, rel=0.01)
    assert beer.path_length == 1.0


def test_the_concentration_at_a_chosen_wavelength_and_path_length() -> None:
    result = run(*read(DYE), epsilon=74_000, path_length=0.5, concentration_wavelength=292)
    beer = result.beer_lambert

    assert beer is not None
    assert beer.wavelength == 292
    assert beer.concentration == pytest.approx(beer.absorbance / (74_000 * 0.5))


def test_the_concentration_needs_a_coefficient_and_an_absorbance() -> None:
    assert run(*read(DYE)).beer_lambert is None
    # F(R) is not an absorbance.
    reflectance = run(*powder(3.2), y_kind="reflectance_percent", epsilon=1000)
    assert reflectance.beer_lambert is None
    with pytest.raises(uvvis.UvVisError, match="within the spectrum"):
        run(*read(DYE), epsilon=74_000, concentration_wavelength=900)


def test_without_peaks_the_concentration_is_read_at_the_highest_absorbance() -> None:
    wavelength = list(np.arange(300.0, 500.0))
    rising = [0.1 + 0.002 * index for index in range(200)]

    result = run(wavelength, rising, epsilon=100)

    assert result.peaks == []
    assert result.beer_lambert is not None
    assert result.beer_lambert.wavelength == 499


def test_the_order_of_the_points_does_not_matter() -> None:
    wavelength, absorbance = read(DYE)
    forward = run(wavelength, absorbance)
    backward = run(wavelength[::-1], absorbance[::-1])

    assert forward.model_dump() == backward.model_dump()


# Endpoint ---------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    wavelength, absorbance = read(DYE)
    return {"wavelength": wavelength, "intensity": absorbance, "epsilon": 74_000}


def test_uvvis_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_uvvis_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == {
        "y_kind",
        "quantity",
        "wavelength",
        "values",
        "smoothed",
        "clipped",
        "peaks",
        "tauc",
        "beer_lambert",
    }
    assert result["beer_lambert"]["concentration"] == pytest.approx(1e-5, rel=0.01)


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"wavelength": list(range(20, 50))}, "between 100 and 3500 nm"),
        ({"concentration_wavelength": 900}, "within the spectrum"),
        ({"fit_low": 3.25, "fit_high": 3.252}, "Fewer than 3 points"),
    ],
)
@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(
    pro_client: TestClient, changes: dict[str, object], message: str
) -> None:
    payload = body()
    if "wavelength" in changes:
        payload["intensity"] = [1.0] * 30
    response = pro_client.post(URL, json={**payload, **changes})

    assert response.status_code == 422
    assert message in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "transition": "forbidden"})

    assert response.status_code == 422
