"""Reading JCAMP-DX files (IUPAC): the open text format in which NMR, IR, UV-Vis and mass spectra
are exchanged.

A file is a list of labelled records, "##LABEL=value", and its spectrum is one of:

- ##XYDATA=(X++(Y..Y)): evenly spaced ordinates, each line starting with its abscissa. The
  ordinates may be compressed (ASDF): SQZ letters start a value, DIF letters give the difference
  from the one before, DUP letters repeat the one before. A line ending in a difference repeats
  its last ordinate at the start of the next line, as a check.
- ##XYPOINTS=(XY..XY) or ##PEAK TABLE=(XY..XY): pairs of numbers.
- ##NTUPLES with ##DATA TABLE=(X++(R..R)), XYDATA pages, as TopSpin and other NMR software write
  them: the first page, the real spectrum, is read.

NMR abscissas in Hz become chemical shifts in ppm, divided by the frequency of the observed
nucleus, which the column name then carries: "Chemical shift (ppm, 400.13 MHz)".
"""

import re
from dataclasses import dataclass

import numpy as np
import pandas as pd

SUFFIXES = (".jdx", ".dx", ".jcamp")

SQZ = {"@": 0, **{c: i + 1 for i, c in enumerate("ABCDEFGHI")}}
SQZ |= {c: -(i + 1) for i, c in enumerate("abcdefghi")}
DIF = {"%": 0, **{c: i + 1 for i, c in enumerate("JKLMNOPQR")}}
DIF |= {c: -(i + 1) for i, c in enumerate("jklmnopqr")}
DUP = {c: i + 1 for i, c in enumerate("STUVWXYZs")}
SEPARATORS = " \t,;"
AFFN_NUMBER = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
# A line of plain numbers. "E" is also a compressed digit (5), so an exponent needs its sign.
# The "+" after each repeat keeps the match from trying a run of digits split in other ways: that
# takes exponential time, and a line of 30 digits would hold up the whole server.
AFFN_LINE = re.compile(r"(?:[\s,;]*+[+-]?+(?:\d++\.?+\d*+|\.\d++)(?:[eE][+-]\d++)?+)*+[\s,;]*+")
# A repeat of a few characters can stand for any number of points, so the points are counted while
# they are read. Far above the rows a table may have.
MAX_POINTS = 1_000_000

X_NAMES = {
    "1/CM": "Wavenumber (cm-1)",
    "NANOMETERS": "Wavelength (nm)",
    "MICROMETERS": "Wavelength (um)",
    "PPM": "Chemical shift (ppm)",
    "HZ": "Frequency (Hz)",
    "M/Z": "m/z",
}
Y_NAMES = {
    "TRANSMITTANCE": "Transmittance",
    "ABSORBANCE": "Absorbance",
    "REFLECTANCE": "Reflectance",
    "KUBELKA-MUNK": "Kubelka-Munk",
}


class JcampError(ValueError):
    """Raised when a JCAMP-DX file cannot be read."""


def too_many_points() -> JcampError:
    return JcampError(f"The file holds too many points (more than {MAX_POINTS:,}).")


@dataclass
class Record:
    # The label without "##", in capitals and without spaces, dashes, slashes or underscores.
    label: str
    value: str
    lines: list[str]


def normalise(label: str) -> str:
    return re.sub(r"[\s\-/_]", "", label).upper()


def records(text: str) -> list[Record]:
    found: list[Record] = []
    for raw in text.splitlines():
        line = raw.split("$$", 1)[0].rstrip()
        if line.startswith("##"):
            label, _, value = line[2:].partition("=")
            found.append(Record(normalise(label), value.strip(), []))
        elif line.strip() and found:
            found[-1].lines.append(line)
    return found


def number(text: str, label: str) -> float:
    try:
        return float(text.strip())
    except ValueError:
        raise JcampError(f"The value of ##{label} is not a number: {text.strip()!r}.") from None


def numbers(text: str) -> list[float]:
    return [float(part) for part in re.split(r"[,\s]+", text.strip()) if part]


def decode_line(line: str) -> tuple[list[float], bool]:
    """The numbers on one line of compressed or plain data, and whether its last ordinate was
    given as a difference."""
    if AFFN_LINE.fullmatch(line):
        return [float(match) for match in AFFN_NUMBER.findall(line)], False
    tokens: list[tuple[str, str]] = []
    kind: str | None = None
    digits = ""
    for char in line:
        if char.isdigit() or char == ".":
            if kind is None:
                kind, digits = "abs", ""
            digits += char
            continue
        if kind is not None:
            tokens.append((kind, digits))
            kind = None
        if char in "+-":
            kind, digits = "abs", char
        elif char in SQZ:
            kind, digits = "abs", str(SQZ[char])
        elif char in DIF:
            kind, digits = "dif", str(DIF[char])
        elif char in DUP:
            kind, digits = "dup", str(DUP[char])
        elif char not in SEPARATORS:
            raise JcampError(f"The data holds a character that JCAMP-DX does not use: {char!r}.")
    if kind is not None:
        tokens.append((kind, digits))
    values: list[float] = []
    difference: float | None = None
    last = ""
    for kind, digits in tokens:
        try:
            value = float(digits)
        except ValueError:
            raise JcampError(f"The data holds a damaged number: {digits[:20]!r}.") from None
        if kind == "abs":
            values.append(value)
            last = kind
        elif not values:
            raise JcampError("A line of data starts with a difference or a repeat.")
        elif kind == "dif":
            values.append(values[-1] + value)
            difference, last = value, kind
        else:
            if len(values) + value > MAX_POINTS:
                raise too_many_points()
            for _ in range(int(value) - 1):
                values.append(values[-1] + (difference if last == "dif" and difference else 0.0))
    return values, last == "dif"


def ordinates(lines: list[str]) -> list[float]:
    """The ordinates of (X++(Y..Y)) data, without the abscissa that starts each line or the check
    value that repeats the last ordinate of a line ending in a difference."""
    found: list[float] = []
    checked = False
    for line in lines:
        values, ends_in_difference = decode_line(line)
        if not values:
            continue
        line_values = values[1:]
        if checked and line_values:
            line_values = line_values[1:]
        found.extend(line_values)
        if len(found) > MAX_POINTS:
            raise too_many_points()
        checked = ends_in_difference
    return found


def pairs(lines: list[str], width: int) -> tuple[list[float], list[float]]:
    flat = [float(match) for line in lines for match in AFFN_NUMBER.findall(line)]
    if len(flat) % width:
        raise JcampError("The table of points does not hold whole pairs of numbers.")
    return flat[0::width], flat[1::width]


def first_value(found: list[Record], label: str) -> str | None:
    return next((record.value for record in found if record.label == label), None)


def spectrum_of(found: list[Record]) -> tuple[np.ndarray, np.ndarray, str, str]:
    """The abscissas, the ordinates and their units, from the first spectrum in the file."""
    header = {record.label: record.value for record in reversed(found)}
    for index, record in enumerate(found):
        if record.label == "XYDATA" and "Y..Y" in record.value.replace(" ", "").upper():
            ys = ordinates(record.lines)
            if not ys:
                raise JcampError("The file holds no data.")
            first = number(header.get("FIRSTX", ""), "FIRSTX")
            last = number(header.get("LASTX", ""), "LASTX")
            expected = header.get("NPOINTS")
            if expected is not None and int(number(expected, "NPOINTS")) != len(ys):
                raise JcampError(
                    f"The file says it holds {int(number(expected, 'NPOINTS'))} points but holds "
                    f"{len(ys)}."
                )
            factor = number(header.get("YFACTOR", "1"), "YFACTOR")
            x = np.linspace(first, last, len(ys))
            return x, np.array(ys) * factor, header.get("XUNITS", ""), header.get("YUNITS", "")
        if record.label in ("XYPOINTS", "PEAKTABLE"):
            width = 3 if "XYW" in record.value.upper() else 2
            xs, ys = pairs(record.lines, width)
            if not xs:
                continue
            x_factor = number(header.get("XFACTOR", "1"), "XFACTOR")
            y_factor = number(header.get("YFACTOR", "1"), "YFACTOR")
            return (
                np.array(xs) * x_factor,
                np.array(ys) * y_factor,
                header.get("XUNITS", ""),
                header.get("YUNITS", ""),
            )
        if record.label == "DATATABLE":
            return page_of(found[:index], record)
    raise JcampError("The file holds no spectrum: no ##XYDATA, ##XYPOINTS or ##DATA TABLE.")


def page_of(before: list[Record], table: Record) -> tuple[np.ndarray, np.ndarray, str, str]:
    """The first page of an NTUPLES block, described by the records before it."""
    tuples = next((i for i in range(len(before) - 1, -1, -1) if before[i].label == "NTUPLES"), None)
    if tuples is None:
        raise JcampError("A ##DATA TABLE stands outside an ##NTUPLES block.")
    block = {record.label: record.value for record in before[tuples:]}
    symbols = [part.strip().upper() for part in block.get("SYMBOL", "").split(",")]
    match = re.search(r"\((\w+)\+\+\((\w+)\.\.\w+\)\)", table.value.replace(" ", ""))
    if match is None or "XYDATA" not in table.value.upper().replace(" ", ""):
        raise JcampError(f"This kind of data table cannot be read: {table.value}.")
    x_symbol, y_symbol = match.group(1).upper(), match.group(2).upper()
    if x_symbol not in symbols or y_symbol not in symbols:
        raise JcampError("The data table names a variable the ##SYMBOL list does not hold.")
    x_index, y_index = symbols.index(x_symbol), symbols.index(y_symbol)

    def column(label: str, default: str) -> list[str]:
        parts = [part.strip() for part in block.get(label, "").split(",")]
        return parts if len(parts) == len(symbols) else [default] * len(symbols)

    firsts, lasts = column("FIRST", ""), column("LAST", "")
    factors, units = column("FACTOR", "1"), column("UNITS", "")
    ys = ordinates(table.lines)
    if not ys:
        raise JcampError("The file holds no data.")
    x = np.linspace(number(firsts[x_index], "FIRST"), number(lasts[x_index], "LAST"), len(ys))
    y = np.array(ys) * number(factors[y_index] or "1", "FACTOR")
    return x, y, units[x_index], units[y_index]


def read_jcamp(text: str) -> pd.DataFrame:
    """The first spectrum of a JCAMP-DX file as a table of two columns."""
    found = records(text)
    if not found or found[0].label != "TITLE":
        raise JcampError("This is not a JCAMP-DX file: it must start with ##TITLE=.")
    x, y, x_units, y_units = spectrum_of(found)
    x_units = x_units.strip().upper()
    frequency_text = first_value(found, "$SF") or first_value(found, ".OBSERVEFREQUENCY")
    frequency = number(frequency_text, "OBSERVE FREQUENCY") if frequency_text else None
    x_name = X_NAMES.get(x_units, f"X ({x_units.lower()})" if x_units else "X")
    if frequency is not None and frequency > 0 and x_units in ("HZ", "PPM"):
        if x_units == "HZ":
            x = x / frequency
        x_name = f"Chemical shift (ppm, {frequency:g} MHz)"
    y_name = Y_NAMES.get(y_units.strip().upper(), "Intensity")
    if not (np.isfinite(x).all() and np.isfinite(y).all()):
        raise JcampError("The data holds values that are not finite numbers.")
    return pd.DataFrame({x_name: x, y_name: y})
