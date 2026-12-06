"""The features and plans the database starts with."""

import re
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from chart_studio_api.db.models import Feature, Plan

pytestmark = pytest.mark.db

ROOT = Path(__file__).resolve().parents[2]


def _page_tabs() -> list[str]:
    """The ids of the tabs on the page, in their order, read from the frontend."""
    source = (ROOT / "frontend/src/spectra/tabs.ts").read_text()
    block = source.split("SPECTRUM_TABS: SpectrumTab[] = [", 1)[1].split("]", 1)[0]
    return ["chart", *re.findall(r"id: '(\w+)'", block)]


def _plan(db: Session, code: str) -> Plan:
    return db.scalars(select(Plan).where(Plan.code == code)).one()


def test_every_tab_of_the_page_is_a_feature_in_the_same_order(db: Session) -> None:
    features = db.scalars(select(Feature).order_by(Feature.sort_order)).all()

    assert [feature.code for feature in features] == _page_tabs()
    assert all(feature.name_en and feature.name_fa for feature in features)


def test_charts_and_xrd_are_free(db: Session) -> None:
    free = _plan(db, "free")

    assert sorted(feature.code for feature in free.features) == ["chart", "xrd"]
    assert free.is_public
    assert free.prices == []


def test_the_professional_plan_has_every_feature(db: Session) -> None:
    pro = _plan(db, "pro")
    every = db.scalars(select(Feature.code)).all()

    assert sorted(feature.code for feature in pro.features) == sorted(every)
    assert pro.max_projects is None
