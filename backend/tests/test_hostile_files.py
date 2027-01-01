"""Small files made to keep the server busy or to fill its memory are turned down at once."""

import base64
import contextlib
import time
import zlib
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from openpyxl import Workbook

from chart_studio_api.services import datasets, jcamp, mzml
from chart_studio_api.services.datasets import DatasetError, read_table
from chart_studio_api.services.jcamp import AFFN_LINE

# Generous for a slow machine; before the limits these files took minutes or for ever.
SECONDS = 5


def jdx(*lines: str) -> bytes:
    head = "##TITLE=x\n##FIRSTX=1\n##LASTX=2\n##XYDATA=(X++(Y..Y))\n"
    return (head + "\n".join(lines) + "\n##END=\n").encode()


def mzml_file(*lengths: int, declared: str | None = None) -> bytes:
    """Spectra of zeros, which compress a thousandfold."""
    spectra = ""
    for length in lengths:
        binary = base64.b64encode(zlib.compress(bytes(length * 8))).decode()
        arrays = "".join(
            f'<binaryDataArray><cvParam accession="{kind}"/><cvParam accession="MS:1000523"/>'
            f'<cvParam accession="MS:1000574"/><binary>{binary}</binary></binaryDataArray>'
            for kind in ("MS:1000514", "MS:1000515")
        )
        spectra += (
            f'<spectrum defaultArrayLength="{declared or length}">'
            f"<binaryDataArrayList>{arrays}</binaryDataArrayList></spectrum>"
        )
    return f"<mzML>{spectra}</mzML>".encode()


def xlsx(*rows: list[object]) -> bytes:
    workbook = Workbook()
    for row in rows:
        workbook.worksheets[0].append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def with_sheet(rows: str) -> bytes:
    """A workbook whose sheet holds the given XML rows."""
    buffer = BytesIO()
    with ZipFile(BytesIO(xlsx([1]))) as old, ZipFile(buffer, "w", ZIP_DEFLATED) as new:
        for part in old.infolist():
            data = old.read(part)
            if part.filename == "xl/worksheets/sheet1.xml":
                start, end = data.index(b"<sheetData>"), data.index(b"</sheetData>")
                data = data[:start] + b"<sheetData>" + rows.encode() + data[end:]
            new.writestr(part.filename, data)
    return buffer.getvalue()


@pytest.mark.parametrize(
    ("name", "content"),
    [
        ("digits.jdx", jdx("1" * 5000 + "A")),
        ("quotes.csv", b'|"' * 200_000 + b"\n1\n"),
        ("notes.txt", b"# LEFT = 1 ppm\n" * 100_000 + b"1\n2\n3\n"),
    ],
)
def test_text_that_is_slow_to_match_takes_no_time(name: str, content: bytes) -> None:
    started = time.monotonic()
    # Whether such a file is read or refused does not matter, only that it is over quickly.
    with contextlib.suppress(DatasetError):
        read_table(name, content)
    assert time.monotonic() - started < SECONDS


@pytest.mark.parametrize(
    ("line", "plain"),
    [
        ("1 2.5 -3", True),
        ("400,1.,.5;2", True),
        ("1+2-3", True),
        ("1 2E+03 4e-1", True),
        ("", True),
        ("1E5", False),
        ("1 2E+", False),
        ("1A2", False),
        ("1 -", False),
    ],
)
def test_lines_of_plain_numbers_are_told_from_compressed_ones(line: str, plain: bool) -> None:
    assert (AFFN_LINE.fullmatch(line) is not None) is plain


@pytest.mark.parametrize(
    "lines",
    [["1A" + "S" + "9" * 12], ["1A" + "S" + "9" * 400], ["1A" + "S" + "9" * 5] * 20],
)
def test_repeats_in_a_jcamp_file_cannot_fill_the_memory(
    monkeypatch: pytest.MonkeyPatch, lines: list[str]
) -> None:
    monkeypatch.setattr(jcamp, "MAX_POINTS", 1_500_000)
    with pytest.raises(DatasetError, match="too many points"):
        read_table("a.jdx", jdx(*lines))


@pytest.mark.parametrize(
    ("content", "message"),
    [
        (mzml_file(1000), "too many values"),
        (mzml_file(90, 90, 90), "too many values"),
        (mzml_file(10, declared="-1"), "negative length"),
        (mzml_file(10, declared="many"), "not a number"),
    ],
)
def test_the_arrays_of_an_mzml_file_have_limits(
    monkeypatch: pytest.MonkeyPatch, content: bytes, message: str
) -> None:
    monkeypatch.setattr(mzml, "MAX_ARRAY_VALUES", 100)
    monkeypatch.setattr(mzml, "MAX_FILE_VALUES", 400)
    with pytest.raises(DatasetError, match=message):
        read_table("a.mzML", content)


def test_an_excel_file_that_unpacks_to_too_much_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(datasets, "MAX_XLSX_BYTES", 1000)
    with pytest.raises(DatasetError, match="too large once unpacked"):
        read_table("a.xlsx", xlsx(["x", "y"], [1, 2]))


@pytest.mark.parametrize(
    ("rows", "message"),
    [
        ('<row r="1"><c r="XFD1"><v>1</v></c></row>', "too many columns"),
        ('<row r="99999999999"><c r="A99999999999"><v>1</v></c></row>', "too many cells"),
        ('<row><c r="ALL1"><v>1</v></c></row>' * 4000, "too many cells"),
    ],
)
def test_a_sheet_cannot_claim_more_cells_than_it_holds(rows: str, message: str) -> None:
    started = time.monotonic()
    with pytest.raises(DatasetError, match=message):
        read_table("a.xlsx", with_sheet(rows))
    assert time.monotonic() - started < SECONDS * 2


def test_an_ordinary_excel_file_is_still_read() -> None:
    table = read_table("a.xlsx", xlsx(["x", "y"], [1, 2], [3, 4]))
    assert table.to_dict("list") == {"x": [1, 3], "y": [2, 4]}


def test_a_damaged_number_in_a_jcamp_file_is_explained() -> None:
    with pytest.raises(DatasetError, match="damaged number"):
        read_table("a.jdx", jdx("1 2.2. 3"))
