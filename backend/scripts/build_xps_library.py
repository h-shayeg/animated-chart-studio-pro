"""Builds the XPS line library (xps_lines.json) and the chemical-state library (xps_states.json).

Run it from the backend folder, with the NIST XPS Database as a Parquet file (KherveDB ships one,
NIST_BE.parquet, at https://github.com/gkerherve/KherveDB):
    uv run --with pyarrow --with xraylib python scripts/build_xps_library.py NIST_BE.parquet

Sensitivity factors: Scofield's partial photoionization cross sections per atom, computed with
xraylib at Al K-alpha and Mg K-alpha, relative to C 1s. Binding energies: medians and the 5th to
95th percentiles of the NIST entries of each line; only these statistics are kept, no entry is
copied. Chemical states: medians for the formulas with at least three entries, and the carbon
and oxygen groups of Thermo Fisher's tables.
"""

import json
import re
import sys
from pathlib import Path

import pandas as pd
import xraylib as xl

OUTPUT = Path(__file__).resolve().parent.parent / "src/chart_studio_api/data"
PHOTONS = {"al": 1.4866, "mg": 1.2536}  # keV
SHELLS = [
    ("1s", [xl.K_SHELL]),
    ("2s", [xl.L1_SHELL]),
    ("2p", [xl.L3_SHELL, xl.L2_SHELL]),
    ("3s", [xl.M1_SHELL]),
    ("3p", [xl.M3_SHELL, xl.M2_SHELL]),
    ("3d", [xl.M5_SHELL, xl.M4_SHELL]),
    ("4s", [xl.N1_SHELL]),
    ("4p", [xl.N3_SHELL, xl.N2_SHELL]),
    ("4d", [xl.N5_SHELL, xl.N4_SHELL]),
    ("4f", [xl.N7_SHELL, xl.N6_SHELL]),
    ("5s", [xl.O1_SHELL]),
    ("5p", [xl.O3_SHELL, xl.O2_SHELL]),
    ("5d", [xl.O5_SHELL, xl.O4_SHELL]),
]
COMPONENTS = {"p": ("3/2", "1/2"), "d": ("5/2", "3/2"), "f": ("7/2", "5/2")}
MIN_RSF = 0.05
MAX_BE = 1400.0
MIN_BE = 10.0
MAX_LINES = 4
MIN_ENTRIES = 3
MAX_STATES = 8
MIN_SPREAD_ENTRIES = 10
DEFAULT_SPREAD = 1.5
EDGE_SLACK = 25.0
EDGE_SHARE = 0.08
SIMPLE = re.compile(r"^(?:[A-Z][a-z]?\d*)+$")
# The bond dash of the labels, as the page shows it.
DASH = "\N{EN DASH}"
# C 1s and O 1s: groups, not compounds (Thermo Fisher Scientific, XPS reference table of
# elements, carbon and oxygen pages; charge referenced to C 1s 284.8 eV).
GROUPS = [
    ("C", "1s", "C=C (sp2)", 284.5, 284.0, 284.6),
    ("C", "1s", f"C{DASH}C, C{DASH}H", 284.8, 284.8, 284.8),
    ("C", "1s", "Metal carbide", 283.0, 282.0, 283.5),
    ("C", "1s", f"C{DASH}O, C{DASH}N", 286.0, 285.8, 286.5),
    ("C", "1s", f"O{DASH}C=O", 288.5, 288.3, 288.9),
    ("C", "1s", "C=O, carbonate", 289.0, 288.0, 290.0),
    ("C", "1s", "CF2", 292.0, 291.5, 292.5),
    ("C", "1s", "CF3", 294.0, 293.5, 294.5),
    ("O", "1s", "Metal oxide", 529.5, 529.0, 530.0),
    ("O", "1s", "Al2O3", 531.1, 531.1, 531.1),
    ("O", "1s", "Carbonate, organic C=O", 531.7, 531.5, 532.0),
    ("O", "1s", "SiO2", 532.9, 532.9, 532.9),
    ("O", "1s", f"Organic C{DASH}O", 533.0, 532.7, 533.3),
    ("O", "1s", f"O{DASH}F", 535.0, 534.5, 535.5),
]


def sigma(z: int, shell: int, energy: float) -> float:
    try:
        return xl.CS_Photo_Partial(z, shell, energy) * xl.AtomicWeight(z) / xl.AVOGNUM
    except ValueError:
        return 0.0


def main() -> None:
    nist = pd.read_parquet(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else OUTPUT
    nist = nist[nist["Line"].notna() & nist["BE (eV)"].notna()]
    nist = nist.assign(Line=nist["Line"].str.replace(" ", "", regex=False))
    medians = nist.groupby(["Element", "Line"])["BE (eV)"].agg(["median", "count"])
    keys = ["Element", "Author", "Journal", "Formula"]
    paired = nist.groupby([*keys, "Line"])["BE (eV)"].median()

    def pair_splitting(element: str, high: str, low: str) -> float | None:
        # The splitting measured on the same specimen: both components from one paper.
        try:
            first = paired.xs((element, high), level=("Element", "Line"))
            second = paired.xs((element, low), level=("Element", "Line"))
        except KeyError:
            return None
        both = (second - first).dropna()
        both = both[both > 0]
        return float(both.median()) if len(both) >= MIN_ENTRIES else None

    def spread(element: str, line: str, centre: float) -> tuple[float, float]:
        # Where most measurements of the line lie: the 5th to 95th percentile of the entries.
        values = nist[(nist.Element == element) & (nist.Line == line)]["BE (eV)"]
        if len(values) < MIN_SPREAD_ENTRIES:
            return centre - DEFAULT_SPREAD, centre + DEFAULT_SPREAD
        low, high = float(values.quantile(0.05)), float(values.quantile(0.95))
        return min(low, centre), max(high, centre)

    def median(element: str, line: str) -> float | None:
        key = (element, line)
        if key in medians.index and medians.loc[key, "count"] >= MIN_ENTRIES:
            return float(medians.loc[key, "median"])
        return None

    carbon = {photon: sigma(6, xl.K_SHELL, energy) for photon, energy in PHOTONS.items()}
    elements = []
    states = []
    for z in range(3, 93):
        symbol = xl.AtomicNumberToSymbol(z)
        lines = []
        for name, shells in SHELLS:
            rsf = {
                photon: sum(sigma(z, shell, energy) for shell in shells) / carbon[photon]
                for photon, energy in PHOTONS.items()
            }
            if rsf["al"] < MIN_RSF:
                continue
            kind = name[1]
            if kind in COMPONENTS:
                high_j, low_j = COMPONENTS[kind]
                main = median(symbol, name + high_j)
                partner = median(symbol, name + low_j)
                main_line = name + high_j
                if main is None:
                    main = median(symbol, name)
                    main_line = name
                    partner = None
                if main is None:
                    continue
                measured = pair_splitting(symbol, name + high_j, name + low_j)
                if measured is not None:
                    splitting = measured
                elif partner is not None and partner > main:
                    splitting = partner - main
                else:
                    edges = [xl.EdgeEnergy(z, shell) * 1000 for shell in shells]
                    splitting = max(edges[1] - edges[0], 0.0)
                share = sigma(z, shells[0], PHOTONS["al"]) / max(
                    sum(sigma(z, shell, PHOTONS["al"]) for shell in shells), 1e-30
                )
            else:
                main = median(symbol, name)
                main_line = name
                splitting = 0.0
                share = 1.0
                if main is None:
                    continue
            if symbol == "C" and name == "1s":
                # The charge reference itself: adventitious carbon, C-C and C-H.
                main = 284.8
            if not MIN_BE <= main <= MAX_BE:
                continue
            # A median far from the absorption edge of the level is a mislabelled line.
            edge = xl.EdgeEnergy(z, shells[0]) * 1000
            if abs(main - edge) > max(EDGE_SLACK, EDGE_SHARE * edge):
                continue
            low, high = spread(symbol, main_line, main)
            lines.append(
                {
                    "line": name,
                    "main": main_line,
                    "be": round(main, 1),
                    "low": round(low, 1),
                    "high": round(high, 1),
                    # How often the line was measured: a prior for which element a peak is.
                    "entries": int(medians.loc[(symbol, main_line), "count"])
                    if (symbol, main_line) in medians.index
                    else 0,
                    "splitting": round(splitting, 2),
                    # The share of the line's intensity in its main component.
                    "main_share": round(share, 3),
                    "rsf_al": round(rsf["al"], 4),
                    "rsf_mg": round(rsf["mg"], 4),
                }
            )
        lines.sort(key=lambda line: -line["rsf_al"])
        lines = lines[:MAX_LINES]
        if not lines:
            continue
        # The line used to quantify comes first: of the lines at least half as strong as the
        # strongest, the one with the highest orbital momentum (narrower, as in practice: Pt 4f
        # rather than 4d, Si 2p rather than 2s), then the strongest.
        top = lines[0]["rsf_al"]
        lines.sort(
            key=lambda line: (
                line["rsf_al"] < top / 2,
                -"spdf".index(line["line"][1]),
                -line["rsf_al"],
            )
        )
        elements.append({"symbol": symbol, "z": z, "lines": lines})
        strongest = lines[0]
        if symbol in ("C", "O"):
            continue
        entries = nist[(nist.Element == symbol) & (nist.Line == strongest["main"])]
        entries = entries[entries["Formula"].fillna("").str.match(SIMPLE)]
        has_element = entries["Formula"].map(
            lambda formula, s=symbol: s in re.findall(r"[A-Z][a-z]?", formula)
        )
        entries = entries[has_element.astype(bool)]
        if entries.empty:
            continue
        groups = entries.groupby("Formula")["BE (eV)"].agg(["median", "count"])
        groups = groups[groups["count"] >= MIN_ENTRIES].sort_values("count", ascending=False)
        groups = groups.head(MAX_STATES)
        for formula, row in groups.iterrows():
            states.append(
                {
                    "element": symbol,
                    "line": strongest["main"],
                    "label": formula,
                    "kind": "element" if formula == symbol else "compound",
                    "be": round(float(row["median"]), 1),
                    "low": round(float(row["median"]), 1),
                    "high": round(float(row["median"]), 1),
                    "entries": int(row["count"]),
                }
            )
    for element, line, label, be, low, high in GROUPS:
        states.append(
            {
                "element": element,
                "line": line,
                "label": label,
                "kind": "group",
                "be": be,
                "low": low,
                "high": high,
                "entries": 0,
            }
        )
    (out / "xps_lines.json").write_text(
        json.dumps(
            {
                "source": (
                    "Sensitivity factors: Scofield's photoionization cross sections (J. H. "
                    "Scofield, J. Electron Spectrosc. Relat. Phenom. 8 (1976) 129), computed per "
                    "atom with xraylib (T. Schoonjans et al., Spectrochim. Acta B 66 (2011) 776) "
                    "at Al K-alpha (1486.6 eV) and Mg K-alpha (1253.6 eV), relative to C 1s = 1. "
                    "Binding energies: the median of the entries for each line in the NIST X-ray "
                    "Photoelectron Spectroscopy Database (SRD 20, doi:10.18434/T4T88K); the "
                    "spin-orbit splitting is the median difference of the two components measured "
                    "in the same paper on the same compound, else the difference of their medians "
                    "or of the absorption edges; low and high are the 5th and 95th percentiles of "
                    "the entries of the main component."
                ),
                "elements": elements,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n"
    )
    (out / "xps_states.json").write_text(
        json.dumps(
            {
                "source": (
                    "Compounds and elements: the median binding energy of the entries for the "
                    "strongest line in the NIST X-ray Photoelectron Spectroscopy Database (SRD 20, "
                    "doi:10.18434/T4T88K), for formulas with at least three entries. Carbon and "
                    "oxygen groups: Thermo Fisher Scientific, XPS reference table of elements "
                    "(carbon and oxygen pages), charge referenced to C 1s at 284.8 eV."
                ),
                "states": states,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n"
    )
    print(len(elements), "elements", len(states), "states")


if __name__ == "__main__":
    main()
