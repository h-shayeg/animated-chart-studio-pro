"""Builds the XAS edge table, src/chart_studio_api/data/xas_edges.json.

Run it from the backend folder:
    uv run --with xraylib python scripts/build_xas_edges.py

The absorption edges (eV) of every element from Li to U, from xraylib (BSD licence; T. Schoonjans
et al., Spectrochim. Acta B 66 (2011) 776): K, L1, L2, L3, and M4 and M5 where they lie above
MIN_EDGE, as XAS measures them.
"""

import json
import sys
from pathlib import Path

import xraylib as xl

OUTPUT = Path(__file__).resolve().parent.parent / "src/chart_studio_api/data/xas_edges.json"
SHELLS = {
    "K": xl.K_SHELL,
    "L1": xl.L1_SHELL,
    "L2": xl.L2_SHELL,
    "L3": xl.L3_SHELL,
    "M4": xl.M4_SHELL,
    "M5": xl.M5_SHELL,
}
# Below this (eV) edges are soft X-ray work of another kind; above MAX_EDGE no beamline goes.
MIN_EDGE = 100.0
MAX_EDGE = 120_000.0


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUTPUT
    elements = []
    for z in range(3, 93):
        edges = {}
        for name, shell in SHELLS.items():
            try:
                energy = xl.EdgeEnergy(z, shell) * 1000
            except ValueError:
                continue
            if MIN_EDGE <= energy <= MAX_EDGE:
                edges[name] = round(energy, 1)
        if edges:
            elements.append({"symbol": xl.AtomicNumberToSymbol(z), "z": z, "edges": edges})
    out.write_text(
        json.dumps(
            {
                "source": (
                    "xraylib (T. Schoonjans et al., Spectrochim. Acta B 66 (2011) 776): "
                    "absorption edge energies of the elements, in eV."
                ),
                "elements": elements,
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    print(len(elements), "elements")


if __name__ == "__main__":
    main()
