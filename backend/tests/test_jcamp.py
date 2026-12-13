"""JCAMP-DX files (.jdx, .dx, .jcamp), plain and compressed, and TopSpin's totxt text."""

from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from chart_studio_api.services.jcamp import JcampError, decode_line, read_jcamp
from chart_studio_api.services.topspin import read_topspin_text

URL = "/api/v1/datasets/parse"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "nmr-methoxycinnamate-synthetic.jdx"

HEADER = """##TITLE=test
##JCAMP-DX=4.24
##DATA TYPE=INFRARED SPECTRUM
##XUNITS=1/CM
##YUNITS=TRANSMITTANCE
"""


def test_plain_numbers_are_spaced_from_firstx_to_lastx() -> None:
    table = read_jcamp(
        HEADER
        + """##FIRSTX=400
##LASTX=410
##NPOINTS=6
##XFACTOR=1
##YFACTOR=0.5
##XYDATA=(X++(Y..Y))
400 10 12 14
406 16 18 20
##END=
"""
    )

    assert table.columns.tolist() == ["Wavenumber (cm-1)", "Transmittance"]
    assert table.iloc[:, 0].tolist() == [400, 402, 404, 406, 408, 410]
    assert table.iloc[:, 1].tolist() == [5, 6, 7, 8, 9, 10]


def test_compressed_lines_are_decoded() -> None:
    # SQZ A0 = 10; DIF K = +2, % = 0; DUP T repeats the zero difference; j = -1.
    assert decode_line("0 A0K%Tj") == ([0, 10, 12, 12, 12, 11], True)
    # Negative squeezed values, and a difference repeated three times in all.
    assert decode_line("5a5J3U") == ([5, -15, -2, 11, 24], True)
    # Plain numbers with an exponent keep their sign.
    assert decode_line("1.5E+03 -2.0e-01") == ([1500.0, -0.2], False)


def test_a_line_ending_in_a_difference_repeats_its_last_ordinate_as_a_check() -> None:
    table = read_jcamp(
        HEADER
        + """##FIRSTX=0
##LASTX=5
##NPOINTS=6
##YFACTOR=1
##XYDATA=(X++(Y..Y))
0A0K%Tj
4A1L
##END=
"""
    )

    assert table.iloc[:, 1].tolist() == [10, 12, 12, 12, 11, 14]


def test_an_nmr_page_in_hz_becomes_ppm() -> None:
    text = """##TITLE=ntuples
##JCAMP-DX=5.01
##DATA TYPE=NMR SPECTRUM
##.OBSERVE FREQUENCY=400.13
##$SF=400.13
##NTUPLES=NMR SPECTRUM
##VAR_NAME=FREQUENCY, SPECTRUM/REAL, SPECTRUM/IMAG, PAGE NUMBER
##SYMBOL=X, R, I, N
##VAR_DIM=4, 4, 4, 2
##UNITS=HZ, ARBITRARY UNITS, ARBITRARY UNITS,
##FIRST=4001.3, 0, 0, 1
##LAST=-400.13, 0, 0, 2
##FACTOR=1, 2, 2, 1
##PAGE=N=1
##NPOINTS=4
##DATA TABLE=(X++(R..R)), XYDATA
4001.3 1 2 3 4
##PAGE=N=2
##NPOINTS=4
##DATA TABLE=(X++(I..I)), XYDATA
4001.3 9 9 9 9
##END NTUPLES=NMR SPECTRUM
##END=
"""
    table = read_jcamp(text)

    assert table.columns.tolist() == ["Chemical shift (ppm, 400.13 MHz)", "Intensity"]
    assert table.iloc[:, 0].to_numpy() == pytest.approx([10, 6.3333, 2.6667, -1], abs=1e-3)
    assert table.iloc[:, 1].tolist() == [2, 4, 6, 8]


def test_point_and_peak_tables_are_read_as_pairs() -> None:
    points = read_jcamp(HEADER + "##XFACTOR=10\n##XYPOINTS=(XY..XY)\n40, 1.5; 41, 2.5\n42, 0.5\n")
    peaks = read_jcamp(
        "##TITLE=ms\n##XUNITS=M/Z\n##YUNITS=RELATIVE ABUNDANCE\n"
        "##PEAK TABLE=(XY..XY)\n18,100 28,40\n44,12\n##END=\n"
    )

    assert points.iloc[:, 0].tolist() == [400, 410, 420]
    assert points.iloc[:, 1].tolist() == [1.5, 2.5, 0.5]
    assert peaks.columns.tolist() == ["m/z", "Intensity"]
    assert peaks.iloc[:, 0].tolist() == [18, 28, 44]


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("x,y\n1,2\n", "must start with ##TITLE"),
        ("##TITLE=t\n##XUNITS=HZ\n##END=\n", "holds no spectrum"),
        (
            "##TITLE=t\n##FIRSTX=0\n##LASTX=1\n##NPOINTS=5\n##XYDATA=(X++(Y..Y))\n0 1 2\n",
            "holds 5 points but holds 2",
        ),
        ("##TITLE=t\n##FIRSTX=0\n##LASTX=1\n##XYDATA=(X++(Y..Y))\n0 A1 #\n", "does not use"),
        ("##TITLE=t\n##FIRSTX=zero\n##LASTX=1\n##XYDATA=(X++(Y..Y))\n0 1 2\n", "not a number"),
        ("##TITLE=t\n##XYPOINTS=(XY..XY)\n1, 2, 3\n", "whole pairs"),
    ],
)
def test_broken_files_say_what_is_wrong(text: str, message: str) -> None:
    with pytest.raises(JcampError, match=message):
        read_jcamp(text)


def test_the_sample_upload_is_read_as_an_nmr_spectrum(client: TestClient) -> None:
    response = client.post(URL, files={"file": (SAMPLE.name, SAMPLE.read_bytes())})

    assert response.status_code == 200
    table = response.json()
    assert [column["name"] for column in table["columns"]] == [
        "Chemical shift (ppm, 400.13 MHz)",
        "Intensity",
    ]
    assert table["rows"] == 16384


def test_a_broken_jcamp_upload_is_refused(client: TestClient) -> None:
    response = client.post(URL, files={"file": ("broken.dx", b"##TITLE=t\n##END=\n")})

    assert response.status_code == 422
    assert "holds no spectrum" in response.json()["detail"]


TOPSPIN = """# File created = Sunday, December 13, 2026 10:00:00 AM IRST
# Data set = test 1 1 /opt/data
# Spectral Region:
# LEFT = 12.0 ppm. RIGHT = -2.0 ppm.
#
# SIZE = 8 ( = number of points)
#
# In the following ordering is from the 'left' to the 'right' limits!
1
2
3
40
3
2
1
0
"""


def test_topspin_text_gets_its_ppm_axis_from_the_notes() -> None:
    table = read_topspin_text(TOPSPIN)

    assert table is not None
    assert table.columns.tolist() == ["Chemical shift (ppm)", "Intensity"]
    assert table.iloc[:, 0].to_numpy() == pytest.approx(np.linspace(12, -2, 8))
    assert table.iloc[:, 1].tolist() == [1, 2, 3, 40, 3, 2, 1, 0]


def test_other_text_is_not_taken_for_topspin() -> None:
    assert read_topspin_text("x\ty\n1\t2\n") is None
    assert read_topspin_text("# LEFT = 12 ppm. RIGHT = 0 ppm.\n1\t2\n3\t4\n") is None
    assert read_topspin_text("# LEFT and RIGHT\n1\n2\n") is None


def test_a_topspin_upload_is_read(client: TestClient) -> None:
    response = client.post(URL, files={"file": ("spectrum.txt", TOPSPIN.encode())})

    assert response.status_code == 200
    assert response.json()["rows"] == 8
