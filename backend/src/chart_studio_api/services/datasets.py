"""Reading uploaded tables (CSV, Excel or instrument text files) and describing their columns."""

import codecs
import csv
import json
from io import BytesIO, StringIO
from itertools import islice
from pathlib import PurePath
from zipfile import ZipFile

import pandas as pd
from openpyxl import load_workbook

from chart_studio_api.schemas import ColumnInfo, ColumnKind, DatasetTable
from chart_studio_api.services.emsa import SUFFIXES as EMSA_SUFFIXES
from chart_studio_api.services.emsa import EmsaError, read_emsa
from chart_studio_api.services.jcamp import SUFFIXES as JCAMP_SUFFIXES
from chart_studio_api.services.jcamp import JcampError, read_jcamp
from chart_studio_api.services.mzml import SUFFIXES as MZML_SUFFIXES
from chart_studio_api.services.mzml import MzmlError, read_mzml
from chart_studio_api.services.numeric_block import find_numeric_block
from chart_studio_api.services.topspin import read_topspin_text

# Text files as instruments write them: columns of numbers, often under some lines of notes.
INSTRUMENT_SUFFIXES = (".txt", ".tsv", ".dat", ".xy", ".xye", ".asc")
# A .csv file is read as a block of numbers only when it has at least this many lines of notes
# above the numbers. With fewer it is an ordinary table and is read as before.
CSV_MIN_NOTES = 2
# Building a table gets slow very fast as its columns grow: 30 000 columns already take seconds.
MAX_COLUMNS = 2_000
# The separator of a .csv file is worked out from this much of its first line: csv.Sniffer takes
# minutes on a long line of quotes.
SNIFF_LENGTH = 2_000
# An .xlsx file is a zip archive, and a small one can unpack to gigabytes. These are the most it
# may unpack to, the last row Excel has, and the most cells (rows times the widest row).
MAX_XLSX_BYTES = 100 * 1024 * 1024
MAX_XLSX_ROWS = 1_048_576
MAX_XLSX_CELLS = 3_000_000


class DatasetError(ValueError):
    """Raised when an uploaded file cannot be turned into a usable table."""


def read_table(filename: str, content: bytes, *, header: bool = True) -> pd.DataFrame:
    suffix = PurePath(filename).suffix.lower()
    header_row = 0 if header else None
    if suffix == ".xlsx":
        table = _read_xlsx(content, header_row)
    elif suffix in EMSA_SUFFIXES:
        # The format names its own columns, whatever the header setting says.
        try:
            return read_emsa(_decode(content))
        except EmsaError as exc:
            raise DatasetError(str(exc)) from exc
    elif suffix in JCAMP_SUFFIXES:
        try:
            return read_jcamp(_decode(content))
        except JcampError as exc:
            raise DatasetError(str(exc)) from exc
    elif suffix in MZML_SUFFIXES:
        try:
            return read_mzml(content)
        except MzmlError as exc:
            raise DatasetError(str(exc)) from exc
    elif suffix == ".csv" or suffix in INSTRUMENT_SUFFIXES:
        text = _decode(content)
        # TopSpin's totxt text: intensities under notes that give the ends of the ppm axis.
        topspin = read_topspin_text(text)
        if topspin is not None:
            return topspin
        _check_width(text)
        block = find_numeric_block(
            text, header=header, min_notes=CSV_MIN_NOTES if suffix == ".csv" else 0
        )
        if block is not None:
            names = block.names or [
                f"Column {number}" for number in range(1, len(block.rows[0]) + 1)
            ]
            return pd.DataFrame(block.rows, columns=names)
        # No block of numbers: an ordinary table. A .csv file has its separator worked out by
        # the reader, as it always had; the other text files say it in their first lines.
        table = _read_csv(
            text, header_row, _sniff_separator(text) if suffix == ".csv" else _separator(text)
        )
    else:
        raise DatasetError(
            "Unsupported file type. Please upload a .csv, .xlsx, .txt, .tsv, .dat, .xy, .xye, "
            ".asc, .msa, .emsa, .jdx, .dx, .jcamp or .mzML file."
        )

    if table.empty:
        raise DatasetError("The file does not contain any data rows.")
    if header:
        table.columns = [str(name) for name in table.columns]
    else:
        table.columns = [f"Column {number}" for number in range(1, len(table.columns) + 1)]
    return table


def describe_columns(table: pd.DataFrame) -> list[ColumnInfo]:
    return [_describe_column(str(name), table[name]) for name in table.columns]


def describe_table(filename: str, table: pd.DataFrame) -> DatasetTable:
    data = json.loads(table.to_json(orient="records", date_format="iso"))
    return DatasetTable(
        filename=filename, rows=len(table), columns=describe_columns(table), data=data
    )


def _decode(content: bytes) -> str:
    if content.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return content.decode("utf-16", errors="replace")
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Older Windows programs save Persian and Arabic text in this code page.
        return content.decode("cp1256", errors="replace")


def _first_lines(text: str) -> list[str]:
    return list(islice((line for line in StringIO(text) if line.strip()), 5))


def _check_width(text: str) -> None:
    """Turns down a table with a huge number of columns before any time is spent on it."""
    for line in _first_lines(text):
        separators = max(line.count("\t"), line.count(";"), line.count(","), len(line.split()) - 1)
        if separators >= MAX_COLUMNS:
            raise _too_wide()


def _too_wide() -> DatasetError:
    return DatasetError(f"The table has too many columns (more than {MAX_COLUMNS}).")


def _separator(text: str) -> str:
    """The separator of a text table: the first of tab, semicolon and comma that its first
    lines all have, and otherwise any run of spaces."""
    lines = _first_lines(text)
    for separator in ("\t", ";", ","):
        if lines and all(separator in line for line in lines):
            return separator
    return r"\s+"


def _sniff_separator(text: str) -> str:
    """The separator of a .csv file, worked out from its first line."""
    line = StringIO(text).readline()
    try:
        separator = csv.Sniffer().sniff(line[:SNIFF_LENGTH]).delimiter
    except csv.Error as exc:
        raise DatasetError("The file could not be read as a table.") from exc
    if line.count(separator) >= MAX_COLUMNS:
        raise _too_wide()
    return separator


def _read_csv(text: str, header: int | None, separator: str) -> pd.DataFrame:
    try:
        return pd.read_csv(StringIO(text), sep=separator, engine="python", header=header)
    except (csv.Error, pd.errors.EmptyDataError, pd.errors.ParserError) as exc:
        raise DatasetError("The file could not be read as a table.") from exc


def _check_xlsx(content: bytes) -> None:
    """Turns down a workbook that would take too much memory or time as a table. The archive
    states the size of each part, and no more than that is ever unpacked."""
    with ZipFile(BytesIO(content)) as archive:
        if sum(part.file_size for part in archive.infolist()) > MAX_XLSX_BYTES:
            raise DatasetError("The Excel file is too large once unpacked.")
    workbook = load_workbook(BytesIO(content), read_only=True, data_only=True)
    try:
        sheet = workbook.worksheets[0]
        # The size a sheet states for itself may be wrong.
        sheet.reset_dimensions()
        widest = 0
        for number, row in enumerate(sheet.iter_rows(values_only=True), start=1):
            widest = max(widest, len(row))
            if widest > MAX_COLUMNS:
                raise _too_wide()
            if number > MAX_XLSX_ROWS or number * widest > MAX_XLSX_CELLS:
                raise DatasetError("The Excel sheet has too many cells.")
    finally:
        workbook.close()


def _read_xlsx(content: bytes, header: int | None) -> pd.DataFrame:
    try:
        _check_xlsx(content)
        return pd.read_excel(BytesIO(content), engine="openpyxl", header=header)
    except DatasetError:
        raise
    except Exception as exc:
        raise DatasetError("The Excel file could not be read.") from exc


def _describe_column(name: str, series: pd.Series) -> ColumnInfo:
    return ColumnInfo(name=name, kind=column_kind(series), missing=int(series.isna().sum()))


def column_kind(series: pd.Series) -> ColumnKind:
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(series) or _looks_like_iso_dates(series):
        return "datetime"
    return "text"


def _looks_like_iso_dates(series: pd.Series) -> bool:
    values = series.dropna()
    if values.empty:
        return False
    try:
        pd.to_datetime(values, format="ISO8601")
    except ValueError, TypeError:
        return False
    return True
