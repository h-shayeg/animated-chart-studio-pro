"""Reading the text that TopSpin's totxt command writes from a processed 1D NMR spectrum.

Notes starting with "#" say where the spectrum begins and ends, "# LEFT = 12.48 ppm. RIGHT =
-3.52 ppm.", and the intensities follow, one per line, from left to right: evenly spaced shifts
fill in the axis.
"""

import re

import numpy as np
import pandas as pd

LIMITS = re.compile(
    r"LEFT\s*=\s*([-+]?[\d.]+(?:[eE][-+]?\d+)?)\s*ppm.*?"
    r"RIGHT\s*=\s*([-+]?[\d.]+(?:[eE][-+]?\d+)?)\s*ppm",
    re.IGNORECASE | re.DOTALL,
)
# Where to look for the notes: they stand at the top.
NOTES_LENGTH = 5000


def read_topspin_text(text: str) -> pd.DataFrame | None:
    """The spectrum as shifts and intensities, or None when the text is not of this kind."""
    if "LEFT" not in text[:NOTES_LENGTH].upper():
        return None
    notes: list[str] = []
    values: list[float] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            notes.append(line)
            continue
        try:
            values.append(float(line))
        except ValueError:
            return None
    # Only the top: searching megabytes of notes for the end of the axis would take minutes.
    match = LIMITS.search("\n".join(notes)[:NOTES_LENGTH])
    if match is None or len(values) < 2:
        return None
    left, right = float(match.group(1)), float(match.group(2))
    shifts = np.linspace(left, right, len(values))
    return pd.DataFrame({"Chemical shift (ppm)": shifts, "Intensity": values})
