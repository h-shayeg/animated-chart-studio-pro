"""Reading mzML files (HUPO-PSI): the open XML format in which mass spectrometers' software and
msconvert write spectra.

Each spectrum holds its m/z and intensity arrays as base64 text, 32- or 64-bit, plain or zlib
compressed; controlled-vocabulary accessions say which (and may come from a named param group).
A file can hold many spectra: the MS1 spectrum with the largest total ion current is read, and the
intensity column says which, "Intensity (scan 12 of 40)". Points of zero intensity that do not
border a peak are dropped, so large profile spectra fit.

The file must not declare a DTD or entities: mzML never does, and refusing them rules out the
XML attacks that expand entities. A compressed array may not inflate beyond what its declared
length needs, and the lengths have limits too: for one array and for all that are read.
"""

import base64
import binascii
import zlib
from xml.etree import ElementTree

import numpy as np
import pandas as pd

SUFFIXES = (".mzml",)

MZ_ARRAY = "MS:1000514"
INTENSITY_ARRAY = "MS:1000515"
MS_LEVEL = "MS:1000511"
TOTAL_ION_CURRENT = "MS:1000285"
ZLIB = "MS:1000574"
TYPES: dict[str, np.dtype[np.generic]] = {
    "MS:1000521": np.dtype("<f4"),
    "MS:1000523": np.dtype("<f8"),
    "MS:1000519": np.dtype("<i4"),
    "MS:1000522": np.dtype("<i8"),
}
# MS-Numpress, with and without zlib.
NUMPRESS = {"MS:1002312", "MS:1002313", "MS:1002314", "MS:1002746", "MS:1002747", "MS:1002748"}
# The most values of one array, and of all the arrays read to find the largest spectrum. Zeros
# compress a thousandfold, so a small file could otherwise fill the memory.
MAX_ARRAY_VALUES = 5_000_000
MAX_FILE_VALUES = 20_000_000


class MzmlError(ValueError):
    """Raised when an mzML file cannot be read."""


class Allowance:
    """How many more values may be read from a file."""

    def __init__(self) -> None:
        self.left = MAX_FILE_VALUES

    def take(self, length: int) -> None:
        if length < 0:
            raise MzmlError("An array of the file declares a negative length.")
        self.left -= length
        if length > MAX_ARRAY_VALUES or self.left < 0:
            raise MzmlError("The file holds too many values to read.")


def declared_length(element: ElementTree.Element, name: str, default: int) -> int:
    text = element.get(name)
    if text is None:
        return default
    try:
        return int(text)
    except ValueError:
        raise MzmlError("An array of the file declares a length that is not a number.") from None


def local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def children(element: ElementTree.Element, name: str) -> list[ElementTree.Element]:
    return [child for child in element if local(child.tag) == name]


def params(element: ElementTree.Element, groups: dict[str, dict[str, str]]) -> dict[str, str]:
    """The accessions of an element's cvParams, with those of the groups it refers to."""
    found: dict[str, str] = {}
    for child in element:
        name = local(child.tag)
        if name == "referenceableParamGroupRef":
            found |= groups.get(child.get("ref", ""), {})
        elif name == "cvParam":
            found[child.get("accession", "")] = child.get("value", "")
    return found


def inflate(raw: bytes, limit: int) -> bytes:
    decompressor = zlib.decompressobj()
    try:
        data = decompressor.decompress(raw, limit + 1)
    except zlib.error as exc:
        raise MzmlError("A compressed array of the file is damaged.") from exc
    if len(data) > limit or decompressor.unconsumed_tail:
        raise MzmlError("A compressed array holds more values than the spectrum declares.")
    return data


def array(
    element: ElementTree.Element,
    groups: dict[str, dict[str, str]],
    length: int,
    allowance: Allowance,
) -> tuple[str | None, np.ndarray]:
    """Which array this is (m/z or intensity) and its values."""
    accessions = params(element, groups)
    if NUMPRESS & accessions.keys():
        raise MzmlError(
            "The file compresses its arrays with MS-Numpress, which cannot be read: convert it "
            "again with msconvert and zlib or no compression."
        )
    kind = (
        "mz" if MZ_ARRAY in accessions else "intensity" if INTENSITY_ARRAY in accessions else None
    )
    dtype = next((TYPES[key] for key in TYPES if key in accessions), np.dtype("<f8"))
    length = declared_length(element, "arrayLength", length)
    allowance.take(length)
    binary = children(element, "binary")
    text = (binary[0].text or "") if binary else ""
    try:
        raw = base64.b64decode(text.strip(), validate=False)
    except binascii.Error as exc:
        raise MzmlError("An array of the file is not valid base64.") from exc
    if ZLIB in accessions:
        raw = inflate(raw, length * dtype.itemsize)
    if len(raw) % dtype.itemsize:
        raise MzmlError("An array of the file has a length that does not fit its number type.")
    values = np.frombuffer(raw, dtype=dtype).astype(np.float64)
    if len(values) != length:
        raise MzmlError(f"An array of the file holds {len(values)} values instead of {length}.")
    return kind, values


def spectrum_arrays(
    spectrum: ElementTree.Element, groups: dict[str, dict[str, str]], allowance: Allowance
) -> tuple[np.ndarray, np.ndarray]:
    length = declared_length(spectrum, "defaultArrayLength", 0)
    found: dict[str, np.ndarray] = {}
    for holder in children(spectrum, "binaryDataArrayList"):
        for element in children(holder, "binaryDataArray"):
            kind, values = array(element, groups, length, allowance)
            if kind is not None:
                found[kind] = values
    if "mz" not in found or "intensity" not in found:
        raise MzmlError("The spectrum lacks its m/z or its intensity array.")
    return found["mz"], found["intensity"]


def trim_zeros(mz: np.ndarray, intensity: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Drops points of zero intensity whose neighbours are zero too."""
    zero = intensity == 0
    beside = np.zeros_like(zero)
    beside[1:] |= ~zero[:-1]
    beside[:-1] |= ~zero[1:]
    keep = ~zero | beside
    return mz[keep], intensity[keep]


def read_mzml(content: bytes) -> pd.DataFrame:
    """The MS1 spectrum with the largest total ion current, as m/z and intensity."""
    if b"<!DOCTYPE" in content or b"<!ENTITY" in content:
        raise MzmlError("The file declares a DTD or entities, which mzML files never do.")
    try:
        root = ElementTree.fromstring(content)
    except ElementTree.ParseError as exc:
        raise MzmlError(f"This is not a readable mzML file: {exc}.") from None
    groups = {
        group.get("id", ""): params(group, {})
        for group in root.iter()
        if local(group.tag) == "referenceableParamGroup"
    }
    spectra = [element for element in root.iter() if local(element.tag) == "spectrum"]
    if not spectra:
        raise MzmlError("The file holds no spectrum.")
    first_level = [s for s in spectra if params(s, groups).get(MS_LEVEL, "1") == "1"] or spectra

    allowance = Allowance()

    def current(spectrum: ElementTree.Element) -> float:
        value = params(spectrum, groups).get(TOTAL_ION_CURRENT)
        if value:
            return float(value)
        return float(spectrum_arrays(spectrum, groups, allowance)[1].sum())

    chosen = max(first_level, key=current)
    mz, intensity = spectrum_arrays(chosen, groups, allowance)
    if len(mz) == 0:
        raise MzmlError("The spectrum holds no points.")
    mz, intensity = trim_zeros(mz, intensity)
    name = "Intensity"
    if len(spectra) > 1:
        name = f"Intensity (scan {spectra.index(chosen) + 1} of {len(spectra)})"
    return pd.DataFrame({"m/z": mz, name: intensity})
