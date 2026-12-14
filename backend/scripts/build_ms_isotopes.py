"""Build data/ms_isotopes.json: the stable isotopes of every element with their exact masses and
natural abundances, and the mass of the electron, for isotope patterns and exact masses.

The values come from molmass (BSD-3-Clause, https://github.com/cgohlke/molmass), which takes them
from NIST's Atomic Weights and Isotopic Compositions. Run with:

    uv run --with molmass python scripts/build_ms_isotopes.py
"""

import json
from pathlib import Path

import molmass
from molmass.elements import ELECTRON, ELEMENTS

OUTPUT = (
    Path(__file__).resolve().parents[1] / "src" / "chart_studio_api" / "data" / "ms_isotopes.json"
)


def main() -> None:
    elements: dict[str, list[list[float]]] = {}
    for element in ELEMENTS:
        isotopes = [
            [round(isotope.mass, 10), round(isotope.abundance, 8)]
            for isotope in element.isotopes.values()
            if isotope.abundance > 0
        ]
        # Elements with no stable isotope (Tc, Pm, and the heavy ones) have no natural pattern.
        if isotopes:
            elements[element.symbol] = sorted(isotopes)
    data = {
        "source": (
            f"molmass {molmass.__version__} (BSD-3-Clause), from NIST Atomic Weights and "
            "Isotopic Compositions"
        ),
        "electron": ELECTRON.mass,
        "elements": elements,
    }
    OUTPUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"{len(elements)} elements written to {OUTPUT}")


if __name__ == "__main__":
    main()
