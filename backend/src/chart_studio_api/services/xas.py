"""X-ray absorption spectroscopy (XAS): normalisation, the edge energy E0, the white line, and the
EXAFS chi(k) with its Fourier transform, as Athena and Larch do them.

E0 is where mu(E) rises fastest. A line fitted before the edge and a polynomial fitted after it
give the edge step, the normalised spectrum and the flattened one. The edge is named from the
edges of the elements near E0 (xraylib, `data/xas_edges.json`). Above the edge, energies become
photoelectron wavenumbers, k = sqrt(2 m (E - E0)) / hbar, and the smooth atomic background
mu0(k) is found by AUTOBK (Newville et al., Phys. Rev. B 47 (1993) 14126): a cubic spline whose
knots are spaced pi / rbkg apart, fitted so that the Fourier transform of chi(k) holds as little
as possible below rbkg. chi(k) = (mu - mu0) / step is weighted by k^w, windowed (Hanning) and
Fourier transformed to chi(R), whose peaks are the shells of neighbours, not corrected for the
phase shift.
"""

import json
import math
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from scipy.interpolate import BSpline
from scipy.optimize import least_squares

from chart_studio_api.schemas import XasEdge, XasPeak, XasRequest, XasResult
from chart_studio_api.services import spectrum
from chart_studio_api.services.spectrum import Array

DATA = Path(__file__).resolve().parent.parent / "data"
# k^2 = ETOK (E - E0): 2 m_e / hbar^2 in 1 / (eV Å^2).
ETOK = 0.2624682843
# The k grid of chi(k) (Å^-1) and the length of the transform; R steps pi / (KSTEP NFFT).
KSTEP = 0.05
NFFT = 2048
RSTEP = math.pi / (KSTEP * NFFT)
# chi(R) is returned up to this distance (Å).
R_SHOWN = 8.0
# E0: the derivative is taken of mu smoothed over this many points.
E0_SMOOTHING = 5
# Edges of the elements within this distance (eV) of E0 are offered, at most MAX_EDGES.
EDGE_TOLERANCE = 25.0
MAX_EDGES = 3
# The white line is the highest point of the flattened spectrum this far (eV) above E0.
WHITE_LINE_RANGE = 40.0
# The post-edge polynomial is quadratic over QUADRATIC_SPAN (eV) or more, linear over
# LINEAR_SPAN or more, and a constant below.
QUADRATIC_SPAN = 300.0
LINEAR_SPAN = 50.0
# EXAFS needs data up to MIN_EXAFS_K (Å^-1) and a transform range of MIN_FT_RANGE.
MIN_EXAFS_K = 5.0
MIN_FT_RANGE = 2.0
# AUTOBK as Larch sets it: the knots of the spline, a k^1 weight and narrow sills for its own
# transform, and the end of chi(k) clamped to zero over NCLAMP points.
MIN_KNOTS = 5
MAX_KNOTS = 64
BKG_KWEIGHT = 1
BKG_DK = 0.1
NCLAMP = 3
CLAMP_HIGH = 1.0
# Peaks of chi(R): at least this far out (Å), this tall (share of the tallest) and this far apart.
MIN_PEAK_R = 0.8
PEAK_SHARE = 0.1
PEAK_DISTANCE = 0.3
MAX_PEAKS = 5


class XasError(spectrum.SpectrumError):
    """Raised when a spectrum cannot be analysed."""


AXIS = spectrum.Axis(
    name="energy",
    data="spectrum",
    low=0.05,
    high=150_000,
    out_of_range="The energies must lie between 0.05 keV and 150 000 eV.",
    error=XasError,
)


@dataclass(frozen=True)
class Edge:
    element: str
    edge: str
    energy: float


@lru_cache(maxsize=1)
def load_edges() -> tuple[Edge, ...]:
    raw = json.loads((DATA / "xas_edges.json").read_text(encoding="utf-8"))
    return tuple(
        Edge(element["symbol"], name, energy)
        for element in raw["elements"]
        for name, energy in element["edges"].items()
    )


def edges_near(e0: float) -> list[XasEdge]:
    near = [edge for edge in load_edges() if abs(e0 - edge.energy) <= EDGE_TOLERANCE]
    near.sort(key=lambda edge: abs(e0 - edge.energy))
    return [
        XasEdge(
            element=edge.element,
            edge=edge.edge,
            energy=edge.energy,
            shift=round(e0 - edge.energy, 2),
        )
        for edge in near[:MAX_EDGES]
    ]


# The edge and its normalisation -----------------------------------------------------------------


def derivative(energy: Array, mu: Array) -> Array:
    """d mu / dE of mu smoothed lightly, on the energies as they are."""
    smoothed = spectrum.smooth(mu, E0_SMOOTHING)
    return np.asarray(np.gradient(smoothed, energy), dtype=np.float64)


def find_e0(energy: Array, slope: Array) -> float:
    """Where mu rises fastest, between three points of the derivative."""
    inner = slope[2:-2]
    index = int(np.argmax(inner)) + 2
    a, b, c = slope[index - 1], slope[index], slope[index + 1]
    bend = a - 2 * b + c
    if bend >= 0:
        return float(energy[index])
    left, right = energy[index] - energy[index - 1], energy[index + 1] - energy[index]
    shift = (a - c) / (2 * bend)
    return float(energy[index] + shift * (right if shift > 0 else left))


def fit_range(
    energy: Array, mu: Array, low: float, high: float, order: int, e0: float
) -> Array | None:
    """The polynomial coefficients (in E - E0) of mu between `low` and `high`."""
    inside = (energy >= low) & (energy <= high)
    if inside.sum() < order + 2:
        return None
    return np.asarray(np.polyfit(energy[inside] - e0, mu[inside], order), dtype=np.float64)


@dataclass(frozen=True)
class Normalised:
    pre: Array
    post: Array
    step: float
    normalized: Array
    flattened: Array
    norm1: float
    norm2: float
    order: int


def normalise(energy: Array, mu: Array, e0: float, request: XasRequest) -> Normalised:
    """The pre-edge line, the post-edge polynomial, the edge step and the normalised spectra."""
    pre_coefficients = fit_range(energy, mu, e0 + request.pre1, e0 + request.pre2, 1, e0)
    if pre_coefficients is None:
        # Too little before the edge for the range asked: every point up to pre2.
        pre_coefficients = fit_range(energy, mu, -math.inf, e0 + request.pre2, 1, e0)
    if pre_coefficients is None:
        raise XasError(
            "There are not enough points before the edge for the pre-edge line: the data must "
            "start at least a few points below E0 + pre2."
        )
    end = float(energy[-1] - e0)
    norm2 = min(request.norm2, end) if request.norm2 is not None else end
    norm1 = request.norm1
    if norm2 - norm1 < LINEAR_SPAN / 5:
        # A XANES scan that ends soon after the edge: its second half.
        norm1 = max(1.0, norm2 / 2)
    span = norm2 - norm1
    order = request.normalization_order
    if order is None:
        order = 2 if span >= QUADRATIC_SPAN else 1 if span >= LINEAR_SPAN else 0
    post_coefficients = fit_range(energy, mu, e0 + norm1, e0 + norm2, order, e0)
    if post_coefficients is None:
        raise XasError(
            "There are not enough points after the edge for the post-edge curve: lower norm1 or "
            "the order of the polynomial."
        )
    pre = np.asarray(np.polyval(pre_coefficients, energy - e0), dtype=np.float64)
    post = np.asarray(np.polyval(post_coefficients, energy - e0), dtype=np.float64)
    step = float(np.polyval(post_coefficients, 0.0) - np.polyval(pre_coefficients, 0.0))
    if step <= 0:
        raise XasError("mu does not rise at the edge: check the columns, the energy unit and E0.")
    normalized = (mu - pre) / step
    flattened = np.asarray(
        np.where(energy >= e0, normalized - ((post - pre) / step - 1), normalized), dtype=np.float64
    )
    return Normalised(pre, post, step, normalized, flattened, norm1, norm2, order)


def white_line(energy: Array, flattened: Array, e0: float) -> tuple[float | None, float | None]:
    """The highest point of the flattened spectrum just above E0."""
    above = (energy >= e0) & (energy <= e0 + WHITE_LINE_RANGE)
    if not above.any():
        return None, None
    smoothed = spectrum.smooth(flattened, 3)
    index = int(np.argmax(np.where(above, smoothed, -np.inf)))
    return float(energy[index]), float(smoothed[index])


# EXAFS ------------------------------------------------------------------------------------------


def hanning(k: Array, kmin: float, kmax: float, dk: float) -> Array:
    """The Hanning window: sills dk wide centred on kmin and kmax, as Larch draws it."""
    window = np.zeros_like(k)
    if dk <= 0:
        window[(k >= kmin) & (k <= kmax)] = 1.0
        return window
    rising = (k >= kmin - dk / 2) & (k < kmin + dk / 2)
    flat = (k >= kmin + dk / 2) & (k <= kmax - dk / 2)
    falling = (k > kmax - dk / 2) & (k <= kmax + dk / 2)
    window[rising] = np.sin(np.pi / 2 * (k[rising] - kmin + dk / 2) / dk) ** 2
    window[flat] = 1.0
    window[falling] = np.cos(np.pi / 2 * (k[falling] - kmax + dk / 2) / dk) ** 2
    return window


def transform(weighted: Array) -> NDArray[np.complex128]:
    """chi(R) of chi(k) already weighted and windowed, on the R grid of NFFT / 2 points."""
    padded = np.zeros(NFFT, dtype=np.complex128)
    padded[: len(weighted)] = weighted
    return np.asarray(KSTEP / math.sqrt(math.pi) * np.fft.fft(padded)[: NFFT // 2])


@dataclass(frozen=True)
class Exafs:
    k: Array
    chi: Array
    mu0: Array


def autobk(energy: Array, mu: Array, e0: float, step: float, rbkg: float) -> Exafs | None:
    """mu0(k) by AUTOBK, and chi(k) on an even k grid; None when the data stop too soon."""
    above = energy > e0
    if above.sum() < 10:
        return None
    k_data = np.sqrt(ETOK * (energy[above] - e0))
    if k_data[-1] < MIN_EXAFS_K:
        return None
    k = np.arange(0, math.floor(k_data[-1] / KSTEP) * KSTEP + KSTEP / 2, KSTEP)
    mu_k = np.interp(k, k_data, mu[above])
    count = max(MIN_KNOTS, min(MAX_KNOTS, int(2 * rbkg * (k[-1] - k[0]) / math.pi) + 2))
    inner = np.linspace(k[0], k[-1], count - 2)[1:-1]
    knots = np.concatenate([[k[0]] * 4, inner, [k[-1]] * 4])
    basis = BSpline.design_matrix(k, knots, 3).toarray()
    start, *_ = np.linalg.lstsq(basis, mu_k, rcond=None)
    window = k**BKG_KWEIGHT * hanning(k, k[0], k[-1], BKG_DK)
    low_r = int(1.01 + rbkg / RSTEP)

    def residual(coefficients: Array) -> Array:
        chi = mu_k - basis @ coefficients
        near = transform(chi * window)[:low_r]
        parts = np.concatenate([near.real, near.imag])
        scale = 1.0 + 100 * float((parts**2).mean())
        return np.concatenate([parts, CLAMP_HIGH * scale * chi[-NCLAMP:]])

    solution = least_squares(residual, start, method="lm", max_nfev=4000)
    mu0 = basis @ solution.x
    return Exafs(k=k, chi=(mu_k - mu0) / step, mu0=mu0)


def peaks_of(r: Array, magnitude: Array) -> list[XasPeak]:
    shown = r >= MIN_PEAK_R
    if not shown.any() or magnitude[shown].max() <= 0:
        return []
    found = spectrum.find_peaks(
        r[shown],
        magnitude[shown],
        floor=PEAK_SHARE * float(magnitude[shown].max()),
        min_prominence=PEAK_SHARE * 100,
        min_distance=PEAK_DISTANCE,
    )
    found.sort(key=lambda peak: -peak.height)
    return [
        XasPeak(r=round(peak.position, 3), magnitude=peak.height)
        for peak in sorted(found[:MAX_PEAKS], key=lambda peak: peak.position)
    ]


def analyze(request: XasRequest) -> XasResult:
    energy, mu = spectrum.prepare(AXIS, request.energy, request.mu)
    if request.energy_unit == "kev":
        energy = energy * 1000
    slope = derivative(energy, mu)
    e0 = request.e0 if request.e0 is not None else find_e0(energy, slope)
    if not energy[0] < e0 < energy[-1]:
        raise XasError("E0 must lie inside the energies of the spectrum.")
    norm = normalise(energy, mu, e0, request)
    white_energy, white_height = white_line(energy, norm.flattened, e0)
    exafs = autobk(energy, mu, e0, norm.step, request.rbkg)
    k = chi = weighted = window = r = np.array([])
    chir = np.array([], dtype=np.complex128)
    background: list[list[float]] = []
    kmax = request.kmax or 0.0
    peaks: list[XasPeak] = []
    if exafs is not None:
        kmax = min(request.kmax or float(exafs.k[-1]), float(exafs.k[-1]))
        if kmax - request.kmin < MIN_FT_RANGE:
            exafs = None
    if exafs is not None:
        k, chi = exafs.k, exafs.chi
        weighted = chi * k**request.kweight
        window = hanning(k, request.kmin, kmax, request.dk)
        full = transform(weighted * window)
        r_full = RSTEP * np.arange(NFFT // 2)
        kept = r_full <= R_SHOWN
        r = np.asarray(r_full[kept], dtype=np.float64)
        chir = full[kept]
        peaks = peaks_of(r, np.asarray(np.abs(chir), dtype=np.float64))
        above = energy >= e0
        k_energy = np.sqrt(ETOK * (energy[above] - e0))
        mu0 = np.interp(k_energy, k, exafs.mu0)
        background = [[float(e), float(m)] for e, m in zip(energy[above], mu0, strict=True)]
    return XasResult(
        energy=energy.tolist(),
        mu=mu.tolist(),
        derivative=slope.tolist(),
        pre_edge=norm.pre.tolist(),
        post_edge=norm.post.tolist(),
        normalized=norm.normalized.tolist(),
        flattened=norm.flattened.tolist(),
        e0=round(e0, 2),
        e0_found=request.e0 is None,
        edge_step=norm.step,
        white_line_energy=None if white_energy is None else round(white_energy, 2),
        white_line_height=white_height,
        edges=edges_near(e0),
        pre1=request.pre1,
        pre2=request.pre2,
        norm1=round(norm.norm1, 1),
        norm2=round(norm.norm2, 1),
        normalization_order=norm.order,
        exafs=exafs is not None,
        background=background,
        k=k.tolist(),
        chi=chi.tolist(),
        chi_weighted=weighted.tolist(),
        window=window.tolist(),
        r=r.tolist(),
        chir_magnitude=np.abs(chir).tolist(),
        chir_real=chir.real.tolist(),
        chir_imaginary=chir.imag.tolist(),
        peaks=peaks,
        rbkg=request.rbkg,
        kweight=request.kweight,
        kmin=request.kmin,
        kmax=round(kmax, 3),
        dk=request.dk,
    )
