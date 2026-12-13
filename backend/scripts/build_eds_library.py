"""Builds the EDS line library, src/chart_studio_api/data/eds_lines.json.

Run it from the backend folder:
    uv run --with xraylib python scripts/build_eds_library.py

Everything comes from xraylib (BSD licence; T. Schoonjans et al., Spectrochim. Acta B 66 (2011)
776): the energies of the X-ray lines, their radiative rates, the fluorescence yields and edges of
the shells they come from, atomic weights, and the mass attenuation coefficients of every element
at the main line of every family, used for the absorption correction.
"""

import json
import sys
from pathlib import Path

import xraylib as xl

OUTPUT = Path(__file__).resolve().parent.parent / "src/chart_studio_api/data/eds_lines.json"
FIRST_Z = 4
LAST_Z = 92
# Below this (keV) lines are lost in the noise of the detector (B K-alpha, 0.183, is kept); above
# MAX_ENERGY no SEM beam excites them.
MIN_ENERGY = 0.18
MAX_ENERGY = 40.0
# Lines weaker than this share of their family are left out.
MIN_SHARE = 0.005

ALPHA, BETA, GAMMA, ETA = (
    "\N{GREEK SMALL LETTER ALPHA}",
    "\N{GREEK SMALL LETTER BETA}",
    "\N{GREEK SMALL LETTER GAMMA}",
    "\N{GREEK SMALL LETTER ETA}",
)

# Each family: its primary subshell (the one whose ionization is counted), and the lines it
# shows: (Siegbahn name, xraylib line, subshell it starts from), the Greek letters written out
# as escapes. Lines from other subshells of the
# same shell are weighted by their share of the shell's electrons.
FAMILIES = {
    "K": (
        xl.K_SHELL,
        [
            (f"K{ALPHA}1", xl.KL3_LINE, xl.K_SHELL),
            (f"K{ALPHA}2", xl.KL2_LINE, xl.K_SHELL),
            (f"K{BETA}1", xl.KM3_LINE, xl.K_SHELL),
            (f"K{BETA}3", xl.KM2_LINE, xl.K_SHELL),
            (f"K{BETA}2", xl.KN3_LINE, xl.K_SHELL),
        ],
    ),
    "L": (
        xl.L3_SHELL,
        [
            (f"L{ALPHA}1", xl.L3M5_LINE, xl.L3_SHELL),
            (f"L{ALPHA}2", xl.L3M4_LINE, xl.L3_SHELL),
            (f"L{BETA}2", xl.L3N5_LINE, xl.L3_SHELL),
            ("Ll", xl.L3M1_LINE, xl.L3_SHELL),
            (f"L{BETA}1", xl.L2M4_LINE, xl.L2_SHELL),
            (f"L{GAMMA}1", xl.L2N4_LINE, xl.L2_SHELL),
            (f"L{ETA}", xl.L2M1_LINE, xl.L2_SHELL),
            (f"L{BETA}3", xl.L1M3_LINE, xl.L1_SHELL),
            (f"L{BETA}4", xl.L1M2_LINE, xl.L1_SHELL),
        ],
    ),
    "M": (
        xl.M5_SHELL,
        [
            (f"M{ALPHA}1", xl.M5N7_LINE, xl.M5_SHELL),
            (f"M{ALPHA}2", xl.M5N6_LINE, xl.M5_SHELL),
            (f"M{BETA}", xl.M4N6_LINE, xl.M4_SHELL),
            (f"M{GAMMA}", xl.M3N5_LINE, xl.M3_SHELL),
        ],
    ),
}
# Electrons in each subshell: the share of ionizations it takes.
ELECTRONS = {
    xl.K_SHELL: 2,
    xl.L1_SHELL: 2,
    xl.L2_SHELL: 2,
    xl.L3_SHELL: 4,
    xl.M3_SHELL: 4,
    xl.M4_SHELL: 4,
    xl.M5_SHELL: 6,
}


def safe(function, *args: object) -> float:  # type: ignore[no-untyped-def]
    try:
        return float(function(*args))
    except ValueError:
        return 0.0


def family_of(z: int, name: str) -> dict[str, object] | None:
    primary, lines = FAMILIES[name]
    edge = safe(xl.EdgeEnergy, z, primary)
    primary_yield = safe(xl.FluorYield, z, primary)
    if edge <= 0 or primary_yield <= 0:
        return None
    found = []
    for label, line, shell in lines:
        energy = safe(xl.LineEnergy, z, line)
        rate = safe(xl.RadRate, z, line)
        fluorescence = safe(xl.FluorYield, z, shell)
        if energy <= 0 or rate <= 0 or fluorescence <= 0:
            continue
        weight = ELECTRONS[shell] / ELECTRONS[primary] * fluorescence * rate
        found.append((label, energy, weight))
    if not found:
        return None
    total = sum(weight for _, _, weight in found)
    kept = [
        (label, energy, weight) for label, energy, weight in found if weight / total >= MIN_SHARE
    ]
    main = max(kept, key=lambda line: line[2])
    if not MIN_ENERGY <= main[1] <= MAX_ENERGY:
        return None
    total = sum(weight for _, _, weight in kept)
    return {
        "family": name,
        "edge": round(edge, 4),
        "electrons": ELECTRONS[primary],
        # Photons of the family per ionization of its primary subshell.
        "yield": round(total, 5),
        "main": main[0],
        "energy": round(main[1], 4),
        "lines": [
            {"name": label, "energy": round(energy, 4), "share": round(weight / total, 4)}
            for label, energy, weight in sorted(kept, key=lambda line: -line[2])
        ],
    }


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUTPUT
    elements = []
    for z in range(FIRST_Z, LAST_Z + 1):
        families = [family for name in FAMILIES if (family := family_of(z, name)) is not None]
        if families:
            elements.append(
                {
                    "symbol": xl.AtomicNumberToSymbol(z),
                    "z": z,
                    "weight": round(xl.AtomicWeight(z), 4),
                    "families": families,
                }
            )
    # The mass attenuation coefficient (cm2/g) of every element at the main line of every family.
    energies = sorted({family["energy"] for element in elements for family in element["families"]})
    for element in elements:
        element["absorption"] = [
            round(safe(xl.CS_Total, element["z"], energy), 2) for energy in energies
        ]
    out.write_text(
        json.dumps(
            {
                "source": (
                    "xraylib (T. Schoonjans et al., Spectrochim. Acta B 66 (2011) 776): line "
                    "energies (keV), radiative rates and fluorescence yields give each line's "
                    "share of its family and the photons per ionization; Coster-Kronig "
                    "transitions are left out. absorption holds the mass attenuation "
                    "coefficient (cm2/g) of each element at each of the energies listed."
                ),
                "energies": energies,
                "elements": elements,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )
        + "\n"
    )
    print(len(elements), "elements", len(energies), "energies")


if __name__ == "__main__":
    main()
