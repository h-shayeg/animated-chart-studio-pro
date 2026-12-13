"""Reading EMSA/MAS spectral data files (.msa, .emsa), the standard text format of EDS and EELS
spectra (ISO 22029): lines of "#KEYWORD : value" and the channels between #SPECTRUM and
#ENDOFDATA, as x, y pairs or as y values only, spaced XPERCHAN apart from OFFSET."""

import re

import pandas as pd

SUFFIXES = (".msa", ".emsa")
SEPARATOR = re.compile(r"[,\s;]+")


class EmsaError(ValueError):
    """Raised when an EMSA file has no spectrum that can be read."""


def _number(text: str) -> float | None:
    try:
        return float(text.strip().rstrip("."))
    except ValueError:
        try:
            return float(text.strip())
        except ValueError:
            return None


def read_emsa(text: str) -> pd.DataFrame:
    """The spectrum as two columns: the energy, named with its unit ("Energy (keV)"), and the
    counts."""
    keys: dict[str, str] = {}
    values: list[float] = []
    inside = False
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            key, _, value = line.lstrip("#").partition(":")
            key = key.strip().upper()
            if key == "SPECTRUM":
                inside = True
            elif key == "ENDOFDATA":
                break
            else:
                keys[key] = value.strip()
            continue
        if not inside:
            continue
        for cell in SEPARATOR.split(line):
            if cell:
                number = _number(cell)
                if number is None:
                    raise EmsaError(f"The spectrum holds something that is not a number: {cell!r}.")
                values.append(number)
    if not values:
        raise EmsaError("The EMSA file holds no spectrum.")
    unit = keys.get("XUNITS", "").strip() or None
    energy_name = f"Energy ({unit})" if unit else "Energy"
    counts_name = (keys.get("YUNITS", "").strip() or "Counts").capitalize()
    if keys.get("DATATYPE", "Y").strip().upper().startswith("XY"):
        if len(values) % 2:
            raise EmsaError("The XY spectrum has an x without its y.")
        energy, counts = values[0::2], values[1::2]
    else:
        step = _number(keys.get("XPERCHAN", "1")) or 1.0
        offset = _number(keys.get("OFFSET", "0")) or 0.0
        counts = values
        energy = [offset + index * step for index in range(len(counts))]
    return pd.DataFrame({energy_name: energy, counts_name: counts})
