"""The file store: where the files people save are kept, apart from the database.

The database row of a file keeps its name, size, checksum and the key it is stored under; the
bytes live here. Today the store is a folder on the server's disk. Everything goes through the
`FileStore` interface, so a store in an object service (S3 or a compatible one) can replace it
without changes elsewhere. See docs/adr/0005-saved-work-and-file-store.md.

A file is written to a temporary name and then renamed, so a file is either whole or absent.
Keys are made by the app, never from what a user sends, and are checked against a pattern, so a
key cannot point outside the folder.
"""

import os
import re
import tempfile
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Protocol

from fastapi import Depends

from chart_studio_api.config import Settings, get_settings

# A kind of file, two characters that spread the files over subfolders, and a UUID in hex.
KEY_PATTERN = re.compile(r"[a-z]+/[0-9a-f]{2}/[0-9a-f]{32}")
TEMP_PREFIX = ".tmp-"


class StoreError(Exception):
    """A file that cannot be found, or a key that is not a key."""


@dataclass(frozen=True)
class StoredFile:
    key: str
    size_bytes: int
    modified_at: datetime


class FileStore(Protocol):
    def put(self, key: str, content: bytes) -> None: ...

    def get(self, key: str) -> bytes: ...

    def delete(self, key: str) -> None:
        """Removes the file; a file that is already gone is not an error."""

    def files(self) -> Iterator[StoredFile]:
        """Every stored file, for checks and clean-ups."""


def dataset_key(dataset_id: uuid.UUID) -> str:
    """The key of an uploaded file: the dataset's own id, so it is unique without a lookup."""
    value = dataset_id.hex
    return f"datasets/{value[:2]}/{value}"


class LocalFileStore:
    """Files in a folder of the server's disk."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def _path(self, key: str) -> Path:
        if not KEY_PATTERN.fullmatch(key):
            raise StoreError(f"Not a file key: {key!r}")
        return self.root / key

    def put(self, key: str, content: bytes) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        handle, temporary = tempfile.mkstemp(prefix=TEMP_PREFIX, dir=path.parent)
        try:
            with os.fdopen(handle, "wb") as stream:
                stream.write(content)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, path)
        except BaseException:
            Path(temporary).unlink(missing_ok=True)
            raise

    def get(self, key: str) -> bytes:
        try:
            return self._path(key).read_bytes()
        except FileNotFoundError as exc:
            raise StoreError(f"The file {key} is missing.") from exc

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)

    def files(self) -> Iterator[StoredFile]:
        if not self.root.is_dir():
            return
        for path in sorted(self.root.rglob("*")):
            key = path.relative_to(self.root).as_posix()
            if not path.is_file() or not KEY_PATTERN.fullmatch(key):
                continue
            info = path.stat()
            yield StoredFile(
                key=key,
                size_bytes=info.st_size,
                modified_at=datetime.fromtimestamp(info.st_mtime, UTC),
            )


def get_file_store(settings: Annotated[Settings, Depends(get_settings)]) -> FileStore:
    return LocalFileStore(Path(settings.storage_dir))
