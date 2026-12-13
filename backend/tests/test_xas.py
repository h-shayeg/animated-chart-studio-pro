"""XAS: E0, the normalisation and the white line, the edge named, AUTOBK and the Fourier
transform, checked on a synthetic Cu K-edge spectrum built from known shells."""

import math
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.schemas import XasRequest, XasResult
from chart_studio_api.services import xas
from conftest import sign_in

URL = "/api/v1/xas/analyze"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "xas-cu-foil-synthetic.csv"


def read() -> tuple[list[float], list[float]]:
    data = pd.read_csv(SAMPLE, comment="#")
    return data.iloc[:, 0].tolist(), data.iloc[:, 1].tolist()


def run(**options: object) -> XasResult:
    energy, mu = read()
    return xas.analyze(XasRequest(energy=energy, mu=mu, **options))  # type: ignore[arg-type]


def model(shells: list[tuple[float, float]], e0: float = 7112.0) -> tuple[list[float], list[float]]:
    """An edge with EXAFS from shells of (N, R) and no phase shift: chi(R) peaks at R."""
    k = np.arange(0.5, 15, 0.05)
    energy = np.concatenate([np.arange(e0 - 200, e0, 2.0), e0 + k**2 / xas.ETOK])
    above = np.clip(energy - e0, 0, None)
    kk = np.sqrt(xas.ETOK * above)
    chi = sum(
        (
            n / (np.maximum(kk, 0.1) * r**2) * np.exp(-2 * 0.005 * kk**2) * np.sin(2 * kk * r)
            for n, r in shells
        ),
        np.zeros_like(kk),
    )
    edge = 0.5 + np.arctan((energy - e0) / 2) / np.pi
    mu = 0.2 + 0.8 * edge * (1 + np.where(energy > e0, chi * (1 - np.exp(-(kk**2))), 0))
    return energy.tolist(), mu.tolist()


# The edge -----------------------------------------------------------------------------------------


def test_e0_is_where_mu_rises_fastest_and_the_edge_is_named() -> None:
    result = run()

    assert result.e0 == pytest.approx(8979, abs=1)
    assert result.e0_found
    assert result.edges[0].element == "Cu"
    assert result.edges[0].edge == "K"
    assert result.edges[0].energy == pytest.approx(8978.9)
    assert result.edges[0].shift == pytest.approx(result.e0 - 8978.9, abs=0.01)


def test_normalisation_gives_the_edge_step() -> None:
    result = run()

    assert result.edge_step == pytest.approx(1.0, abs=0.04)
    energy = np.array(result.energy)
    flattened = np.array(result.flattened)
    below = energy < result.e0 - 40
    far = energy > result.e0 + 200
    assert np.abs(flattened[below]).max() < 0.02
    assert flattened[far].mean() == pytest.approx(1, abs=0.02)
    assert result.normalization_order == 2


def test_the_white_line_is_the_peak_above_the_edge() -> None:
    result = run()

    assert result.white_line_energy is not None
    assert result.white_line_height is not None
    assert result.e0 < result.white_line_energy < result.e0 + 20
    assert result.white_line_height > 1


def test_a_typed_e0_is_used() -> None:
    result = run(e0=8981.0)

    assert result.e0 == 8981
    assert not result.e0_found


def test_kev_energies_give_the_same_edge() -> None:
    energy, mu = read()

    result = xas.analyze(
        XasRequest(energy=[value / 1000 for value in energy], mu=mu, energy_unit="kev")
    )

    assert result.e0 == pytest.approx(run().e0, abs=0.01)


def test_a_xanes_scan_is_normalised_without_exafs() -> None:
    energy, mu = read()
    keep = [index for index, value in enumerate(energy) if value < 9040]

    result = xas.analyze(XasRequest(energy=[energy[i] for i in keep], mu=[mu[i] for i in keep]))

    assert not result.exafs
    assert result.k == []
    assert result.background == []
    assert result.edge_step == pytest.approx(1.0, abs=0.08)
    assert result.edges[0].element == "Cu"


def test_an_edge_far_from_every_element_names_none() -> None:
    energy = np.arange(20000, 20400, 2.0)
    mu = 0.1 + 0.5 + np.arctan((energy - 20200) / 2) / np.pi

    result = xas.analyze(XasRequest(energy=energy.tolist(), mu=mu.tolist()))

    assert result.e0 == pytest.approx(20200, abs=2)
    assert result.edges == []


# EXAFS --------------------------------------------------------------------------------------------


def test_chi_r_peaks_at_the_shells_less_the_phase_shift() -> None:
    result = run()

    assert result.exafs
    positions = [peak.r for peak in result.peaks]
    assert positions[:3] == pytest.approx([2.20, 3.26, 4.07], abs=0.1)
    first = max(result.peaks, key=lambda peak: peak.magnitude)
    assert first.r == pytest.approx(2.20, abs=0.1)


def test_without_phase_shift_the_peaks_sit_at_the_distances() -> None:
    energy, mu = model([(6, 2.0), (6, 3.0)])

    result = xas.analyze(XasRequest(energy=energy, mu=mu))

    assert result.edges[0].element == "Fe"
    tallest = sorted(result.peaks, key=lambda peak: -peak.magnitude)[:2]
    assert sorted(peak.r for peak in tallest) == pytest.approx([2.0, 3.0], abs=0.06)


def test_autobk_leaves_little_below_rbkg() -> None:
    result = run()

    r = np.array(result.r)
    magnitude = np.array(result.chir_magnitude)
    assert magnitude[r < 0.8].max() < 0.25 * magnitude.max()
    assert len(result.background) == sum(value >= result.e0 for value in result.energy)


def test_chi_and_its_weighting_and_window() -> None:
    result = run(kweight=3, kmin=3.0, kmax=12.0, dk=2.0)

    k = np.array(result.k)
    assert k[1] - k[0] == pytest.approx(xas.KSTEP)
    chi = np.array(result.chi)
    weighted = np.array(result.chi_weighted)
    assert weighted[100] == pytest.approx(chi[100] * k[100] ** 3)
    window = np.array(result.window)
    assert window[k < 2.0].max() == 0
    assert window[(k > 4.0) & (k < 11.0)].min() == 1
    assert window[k > 13.0].max() == 0
    assert result.kmax == 12


def test_hanning_window_sills() -> None:
    k = np.arange(0, 10, 0.05)

    window = xas.hanning(k, 2, 8, 1)

    assert window[np.isclose(k, 2.0)][0] == pytest.approx(0.5)
    assert window[np.isclose(k, 8.0)][0] == pytest.approx(0.5)
    assert xas.hanning(k, 2, 8, 0)[np.isclose(k, 5.0)][0] == 1


def test_the_transform_of_a_sine_peaks_at_its_distance() -> None:
    k = np.arange(0, 15, xas.KSTEP)

    chir = xas.transform(np.sin(2 * k * 2.5) * xas.hanning(k, 2, 13, 1))

    r = xas.RSTEP * np.arange(len(chir))
    assert r[int(np.argmax(np.abs(chir)))] == pytest.approx(2.5, abs=xas.RSTEP)
    assert math.isclose(xas.RSTEP, math.pi / (xas.KSTEP * xas.NFFT))


def test_a_short_transform_range_gives_no_exafs() -> None:
    result = run(kmin=12.5)

    assert not result.exafs
    assert result.peaks == []


# What cannot be analysed --------------------------------------------------------------------------


def test_a_falling_spectrum_is_refused() -> None:
    energy, mu = read()

    with pytest.raises(xas.XasError, match="does not rise"):
        xas.analyze(XasRequest(energy=energy, mu=[-value for value in mu]))


def test_e0_must_lie_in_the_data() -> None:
    with pytest.raises(xas.XasError, match="inside the energies"):
        run(e0=12000.0)


def test_a_spectrum_without_a_pre_edge_is_refused() -> None:
    energy, mu = read()
    keep = [index for index, value in enumerate(energy) if value > 8975]

    with pytest.raises(xas.XasError, match="before the edge"):
        xas.analyze(
            XasRequest(energy=[energy[i] for i in keep], mu=[mu[i] for i in keep], e0=8979.0)
        )


# Endpoint -----------------------------------------------------------------------------------------


def body() -> dict[str, object]:
    energy, mu = read()
    return {"energy": energy, "mu": mu}


def test_xas_asks_someone_without_an_account_to_sign_in(client: TestClient) -> None:
    assert client.post(URL, json=body()).status_code == 401


@pytest.mark.db
def test_xas_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    assert client.post(URL, json=body()).status_code == 403


@pytest.mark.db
def test_endpoint_returns_the_analysis(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json=body())

    assert response.status_code == 200
    result = response.json()
    assert set(result) == set(XasResult.model_fields)
    assert result["edges"][0]["element"] == "Cu"


@pytest.mark.db
def test_endpoint_explains_what_it_cannot_do(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "e0": 12000})

    assert response.status_code == 422
    assert "inside the energies" in response.json()["detail"]


@pytest.mark.db
def test_endpoint_checks_the_settings(pro_client: TestClient) -> None:
    response = pro_client.post(URL, json={**body(), "kweight": 5})

    assert response.status_code == 422
