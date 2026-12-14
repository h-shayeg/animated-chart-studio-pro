"""mzML files: arrays plain or compressed, 32 or 64 bit, parameters from groups, the choice of
spectrum, and files that are damaged or try to expand entities."""

import base64
import zlib
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from chart_studio_api.services.mzml import MzmlError, read_mzml, trim_zeros

URL = "/api/v1/datasets/parse"
SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "ms-caffeine-esi-synthetic.mzML"
F64 = '<cvParam accession="MS:1000523" name="64-bit float"/>'
F32 = '<cvParam accession="MS:1000521" name="32-bit float"/>'
I32 = '<cvParam accession="MS:1000519" name="32-bit integer"/>'
ZLIB = '<cvParam accession="MS:1000574" name="zlib compression"/>'
MZ = '<cvParam accession="MS:1000514" name="m/z array"/>'
INTENSITY = '<cvParam accession="MS:1000515" name="intensity array"/>'


def encode(values: list[float], dtype: str, compress: bool = False) -> str:
    raw = np.asarray(values, dtype=dtype).tobytes()
    return base64.b64encode(zlib.compress(raw) if compress else raw).decode()


def array(params: str, binary: str) -> str:
    return f"<binaryDataArray>{params}<binary>{binary}</binary></binaryDataArray>"


def spectrum(
    mz: list[float],
    intensity: list[float],
    *,
    level: int = 1,
    tic: float | None = None,
    mz_params: str = F64 + MZ,
    intensity_params: str = F32 + INTENSITY,
    mz_binary: str | None = None,
    intensity_binary: str | None = None,
) -> str:
    tic_param = f'<cvParam accession="MS:1000285" value="{tic}"/>' if tic is not None else ""
    mz_text = mz_binary or encode(mz, "<f8", ZLIB in mz_params)
    dtype = "<i4" if I32 in intensity_params else "<f4"
    intensity_text = intensity_binary or encode(intensity, dtype, ZLIB in intensity_params)
    return (
        f'<spectrum defaultArrayLength="{len(mz)}">'
        f'<cvParam accession="MS:1000511" value="{level}"/>{tic_param}'
        f"<binaryDataArrayList>{array(mz_params, mz_text)}"
        f"{array(intensity_params, intensity_text)}</binaryDataArrayList></spectrum>"
    )


def document(*spectra: str, groups: str = "") -> bytes:
    return (
        '<?xml version="1.0"?><mzML xmlns="http://psi.hupo.org/ms/mzml">'
        f"<referenceableParamGroupList>{groups}</referenceableParamGroupList>"
        f"<run><spectrumList>{''.join(spectra)}</spectrumList></run></mzML>"
    ).encode()


def test_one_plain_spectrum_is_read_as_m_z_and_intensity() -> None:
    table = read_mzml(document(spectrum([100.0, 100.5, 101.0], [5, 50, 5])))

    assert table.columns.tolist() == ["m/z", "Intensity"]
    assert table["m/z"].tolist() == [100.0, 100.5, 101.0]
    assert table["Intensity"].tolist() == [5, 50, 5]


def test_compressed_arrays_integers_and_param_groups_are_read() -> None:
    groups = f'<referenceableParamGroup id="mz">{F64}{ZLIB}{MZ}</referenceableParamGroup>'
    text = document(
        spectrum(
            [200.0, 201.0],
            [7, 9],
            mz_params='<referenceableParamGroupRef ref="mz"/>',
            mz_binary=encode([200.0, 201.0], "<f8", compress=True),
            intensity_params=I32 + ZLIB + INTENSITY,
        ),
        groups=groups,
    )

    table = read_mzml(text)

    assert table.iloc[:, 0].tolist() == [200.0, 201.0]
    assert table.iloc[:, 1].tolist() == [7, 9]


def test_the_ms1_spectrum_with_the_largest_current_is_chosen() -> None:
    text = document(
        spectrum([100.0, 101.0], [1, 1], tic=2),
        spectrum([300.0, 301.0], [90, 90], level=2, tic=180),
        spectrum([200.0, 201.0], [3, 4]),
    )

    table = read_mzml(text)

    # The MS2 spectrum is passed over; the third has no current given, so it is summed.
    assert table.columns.tolist() == ["m/z", "Intensity (scan 3 of 3)"]
    assert table.iloc[:, 0].tolist() == [200.0, 201.0]


def test_zeros_far_from_a_peak_are_dropped() -> None:
    mz, intensity = trim_zeros(np.arange(7.0), np.array([0, 0, 0, 5, 0, 0, 0]))

    assert mz.tolist() == [2.0, 3.0, 4.0]
    assert intensity.tolist() == [0, 5, 0]


def test_the_sample_reads_its_most_intense_scan() -> None:
    table = read_mzml(SAMPLE.read_bytes())

    assert table.columns.tolist() == ["m/z", "Intensity (scan 2 of 3)"]
    assert len(table) == 707


@pytest.mark.parametrize(
    ("text", "message"),
    [
        (b'<!DOCTYPE x [<!ENTITY a "aaaa">]><mzML/>', "declares a DTD"),
        (b"<mzML><run>", "not a readable mzML"),
        (document(), "no spectrum"),
        (
            document(
                spectrum(
                    [1.0],
                    [1.0],
                    intensity_params=F32 + INTENSITY + '<cvParam accession="MS:1002312"/>',
                )
            ),
            "MS-Numpress",
        ),
        (
            document(spectrum([1.0, 2.0], [1.0, 2.0], intensity_binary=encode([1.0], "<f4"))),
            "holds 1 values instead of 2",
        ),
        (
            document(
                spectrum(
                    [1.0, 2.0],
                    [1.0, 2.0],
                    intensity_params=F32 + ZLIB + INTENSITY,
                    intensity_binary=encode([1.0] * 5000, "<f4", True),
                )
            ),
            "more values than the spectrum declares",
        ),
        (
            document(
                spectrum(
                    [1.0],
                    [1.0],
                    intensity_params=F32 + ZLIB + INTENSITY,
                    intensity_binary=base64.b64encode(b"not zlib").decode(),
                )
            ),
            "damaged",
        ),
        (document(spectrum([1.0], [1.0], intensity_params=F32)), "lacks its m/z or"),
        (
            document(
                spectrum(
                    [1.0, 2.0, 3.0],
                    [1.0, 2.0, 3.0],
                    intensity_params=F64 + INTENSITY,
                    intensity_binary=base64.b64encode(b"12345").decode(),
                )
            ),
            "does not fit its number type",
        ),
    ],
)
def test_damaged_or_hostile_files_are_refused(text: bytes, message: str) -> None:
    with pytest.raises(MzmlError, match=message):
        read_mzml(text)


def test_an_mzml_upload_is_read(client: TestClient) -> None:
    response = client.post(URL, files={"file": ("RUN.mzML", SAMPLE.read_bytes())})

    assert response.status_code == 200
    assert [column["name"] for column in response.json()["columns"]] == [
        "m/z",
        "Intensity (scan 2 of 3)",
    ]


def test_a_broken_mzml_upload_is_refused(client: TestClient) -> None:
    response = client.post(URL, files={"file": ("run.mzml", b"<mzML/>")})

    assert response.status_code == 422
    assert "no spectrum" in response.json()["detail"]
