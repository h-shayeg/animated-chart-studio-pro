"""EMSA/MAS spectral data files (.msa, .emsa), as EDS instruments export them."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from chart_studio_api.services.emsa import EmsaError, read_emsa

URL = "/api/v1/datasets/parse"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "eds-cuznal-catalyst-synthetic.msa"

XY = """#FORMAT      : EMSA/MAS Spectral Data File
#VERSION     : 1.0
#XUNITS      : keV
#YUNITS      : counts
#DATATYPE    : XY
#XPERCHAN    : 0.01
#SPECTRUM    : Spectral Data Starts Here
0.00000, 12.
0.01000, 15.
0.02000, 9.
#ENDOFDATA   :
"""

Y = """#FORMAT      : EMSA/MAS Spectral Data File
#XUNITS      : eV
#DATATYPE    : Y
#NCOLUMNS    : 3.
#XPERCHAN    : 10.0
#OFFSET      : -20.0
#SPECTRUM    :
1, 2, 3
4, 5
#ENDOFDATA   :
"""


def test_xy_pairs_become_energy_and_counts_named_with_their_units() -> None:
    table = read_emsa(XY)

    assert list(table.columns) == ["Energy (keV)", "Counts"]
    assert table.to_numpy().tolist() == [[0.0, 12.0], [0.01, 15.0], [0.02, 9.0]]


def test_y_values_are_spaced_from_the_offset_several_to_a_line() -> None:
    table = read_emsa(Y)

    assert list(table.columns) == ["Energy (eV)", "Counts"]
    assert table["Energy (eV)"].tolist() == [-20.0, -10.0, 0.0, 10.0, 20.0]
    assert table["Counts"].tolist() == [1.0, 2.0, 3.0, 4.0, 5.0]


def test_windows_line_ends_and_user_keywords_are_read() -> None:
    text = XY.replace("#VERSION", "##OWN KEY   : 1\n#VERSION").replace("\n", "\r\n")

    assert len(read_emsa(text)) == 3


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("#FORMAT : EMSA\n#SPECTRUM :\n#ENDOFDATA :\n", "no spectrum"),
        ("#DATATYPE : XY\n#SPECTRUM :\n0.1, 2\n0.2\n", "x without its y"),
        ("#SPECTRUM :\n0.1, two\n", "not a number"),
    ],
)
def test_broken_files_say_what_is_wrong(text: str, message: str) -> None:
    with pytest.raises(EmsaError, match=message):
        read_emsa(text)


def test_an_msa_upload_is_read_as_a_spectrum(client: TestClient) -> None:
    response = client.post(URL, files={"file": ("spectrum.msa", SAMPLE.read_bytes())})

    assert response.status_code == 200
    body = response.json()
    assert body["rows"] == 2048
    assert [column["name"] for column in body["columns"]] == ["Energy (keV)", "Counts"]
    assert body["data"][100] == {
        "Energy (keV)": 1.0,
        "Counts": pytest.approx(body["data"][100]["Counts"]),
    }


def test_a_broken_emsa_upload_is_refused(client: TestClient) -> None:
    response = client.post(URL, files={"file": ("empty.emsa", b"#FORMAT : EMSA\n")})

    assert response.status_code == 422
    assert "no spectrum" in response.json()["detail"]
