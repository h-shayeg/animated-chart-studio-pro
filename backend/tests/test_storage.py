"""The file store keeps whole files under keys the app makes, and nowhere else."""

import uuid
from pathlib import Path

import pytest

from chart_studio_api.config import Settings
from chart_studio_api.services import storage
from chart_studio_api.services.storage import LocalFileStore, StoreError, dataset_key

KEY = dataset_key(uuid.UUID("0123456789abcdef0123456789abcdef"))


def test_a_dataset_key_spreads_files_over_subfolders() -> None:
    assert KEY == "datasets/01/0123456789abcdef0123456789abcdef"


def test_a_file_comes_back_as_it_was_put(tmp_path: Path) -> None:
    store = LocalFileStore(tmp_path)

    store.put(KEY, b"2theta,counts\n10,5\n")

    assert store.get(KEY) == b"2theta,counts\n10,5\n"
    assert (tmp_path / KEY).read_bytes() == b"2theta,counts\n10,5\n"


def test_putting_again_replaces_the_file_and_leaves_no_temporary_file(tmp_path: Path) -> None:
    store = LocalFileStore(tmp_path)
    store.put(KEY, b"old")

    store.put(KEY, b"new")

    assert store.get(KEY) == b"new"
    assert [path.name for path in (tmp_path / KEY).parent.iterdir()] == [Path(KEY).name]


def test_a_failed_write_leaves_neither_the_file_nor_a_temporary_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = LocalFileStore(tmp_path)

    def broken_replace(source: str, target: Path) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(storage.os, "replace", broken_replace)
    with pytest.raises(OSError, match="disk full"):
        store.put(KEY, b"data")

    assert list((tmp_path / KEY).parent.iterdir()) == []


def test_a_missing_file_is_a_store_error(tmp_path: Path) -> None:
    with pytest.raises(StoreError, match="missing"):
        LocalFileStore(tmp_path).get(KEY)


def test_deleting_a_missing_file_is_not_an_error(tmp_path: Path) -> None:
    store = LocalFileStore(tmp_path)
    store.put(KEY, b"data")

    store.delete(KEY)
    store.delete(KEY)

    assert not (tmp_path / KEY).exists()


@pytest.mark.parametrize(
    "key",
    [
        "../secret",
        "datasets/01/../../etc/passwd",
        "/etc/passwd",
        "datasets/01/0123456789ABCDEF0123456789ABCDEF",
        "datasets/0123456789abcdef0123456789abcdef",
        "",
    ],
)
def test_a_key_that_is_not_one_the_app_makes_is_refused(tmp_path: Path, key: str) -> None:
    store = LocalFileStore(tmp_path)

    with pytest.raises(StoreError, match="Not a file key"):
        store.put(key, b"data")
    with pytest.raises(StoreError, match="Not a file key"):
        store.get(key)
    with pytest.raises(StoreError, match="Not a file key"):
        store.delete(key)


def test_the_files_list_shows_stored_files_only(tmp_path: Path) -> None:
    store = LocalFileStore(tmp_path)
    other = dataset_key(uuid.UUID("ff000000000000000000000000000000"))
    store.put(KEY, b"abc")
    store.put(other, b"defgh")
    (tmp_path / "datasets" / "01" / ".tmp-left-behind").write_bytes(b"x")
    (tmp_path / "notes.txt").write_text("not a stored file")

    files = list(store.files())

    assert [(item.key, item.size_bytes) for item in files] == [(KEY, 3), (other, 5)]
    assert all(item.modified_at.tzinfo is not None for item in files)


def test_an_empty_store_lists_nothing(tmp_path: Path) -> None:
    assert list(LocalFileStore(tmp_path / "not-made-yet").files()) == []


def test_the_store_of_the_app_is_the_folder_in_the_settings(tmp_path: Path) -> None:
    store = storage.get_file_store(Settings(storage_dir=str(tmp_path / "files")))

    assert isinstance(store, LocalFileStore)
    assert store.root == tmp_path / "files"
