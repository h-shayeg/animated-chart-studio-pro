"""Column helpers shared by the models."""

from enum import StrEnum

from sqlalchemy import Enum


def enum_column[E: StrEnum](enum: type[E], name: str, length: int = 16) -> Enum:
    """A text column limited to the values of a StrEnum.

    The values are kept as plain text with a CHECK constraint instead of a PostgreSQL enum type,
    so a new value only needs the constraint replaced, and SQLite works the same way.
    """
    return Enum(
        enum,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=length,
        validate_strings=True,
        values_callable=lambda members: [member.value for member in members],
    )
