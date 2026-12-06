"""Saved work and the limits of each plan, in the service that the endpoints call."""

import hashlib
from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from chart_studio_api.db.base import utc_now
from chart_studio_api.db.models import (
    Analysis,
    Dataset,
    Locale,
    Plan,
    Project,
    SubscriptionSource,
    User,
    UserRole,
)
from chart_studio_api.services import access, accounts, workspace
from chart_studio_api.services.storage import LocalFileStore, StoreError

pytestmark = pytest.mark.db

MB = 1024 * 1024
COLUMNS = [{"name": "x", "kind": "numeric", "missing": 0}]


def make_user(db: Session, email: str, plan: str | None = None) -> User:
    user = accounts.register(
        db, email=email, password="correct horse battery", display_name=None, locale=Locale.EN
    )
    if plan is not None:
        found = access.find_plan(db, plan)
        assert found is not None
        access.grant(db, user, found, days=30, source=SubscriptionSource.ADMIN)
    db.flush()
    return user


def free_plan(db: Session) -> Plan:
    plan = access.find_plan(db, access.FREE_PLAN)
    assert plan is not None
    return plan


def add_file(
    db: Session, store: LocalFileStore, user: User, project: Project, content: bytes = b"x\n1\n"
) -> Dataset:
    dataset, _ = workspace.add_dataset(
        db,
        store,
        user,
        project,
        filename="pattern.csv",
        content_type="text/csv",
        content=content,
        has_header=True,
        row_count=1,
        columns=COLUMNS,
    )
    return dataset


def save(
    db: Session,
    user: User,
    project: Project,
    *,
    tool: str = "xrd",
    settings: dict[str, object] | None = None,
    dataset: Dataset | None = None,
    max_bytes: int = MB,
) -> Analysis:
    return workspace.save_analysis(
        db,
        user,
        project,
        tool=tool,
        name="First look",
        dataset_id=dataset.id if dataset else None,
        settings=settings or {"version": 1},
        result={"peaks": [1, 2, 3]},
        max_bytes=max_bytes,
    )


# The limits of each plan.


def test_the_free_plan_keeps_three_projects_and_50_mb(db: Session) -> None:
    user = make_user(db, "free@example.com")

    usage = workspace.usage(db, user)

    assert usage == workspace.Usage(
        projects=0, storage_bytes=0, max_projects=3, max_storage_bytes=50 * MB
    )


def test_the_professional_plan_has_no_project_limit_and_2_gb(db: Session) -> None:
    user = make_user(db, "pro@example.com", plan="pro")

    usage = workspace.usage(db, user)

    assert usage.max_projects is None
    assert usage.max_storage_bytes == 2048 * MB


def test_an_admin_has_no_limits(db: Session) -> None:
    user = make_user(db, "admin@example.com")
    user.role = UserRole.ADMIN

    usage = workspace.usage(db, user)

    assert usage.max_projects is None
    assert usage.max_storage_bytes is None


def test_the_most_generous_plan_running_sets_each_limit(db: Session) -> None:
    user = make_user(db, "both@example.com")
    team = Plan(
        code="team",
        name_en="Team",
        name_fa="تیم",
        sort_order=5,
        max_projects=10,
        max_storage_mb=None,
    )
    db.add(team)
    access.grant(db, user, team, days=30, source=SubscriptionSource.ADMIN)
    db.flush()

    found = access.access_for(db, user)

    assert (found.max_projects, found.max_storage_mb) == (10, None)


def test_without_any_plan_nothing_can_be_saved(db: Session) -> None:
    user = make_user(db, "nobody@example.com")
    free_plan(db).code = "basic"
    db.flush()

    found = access.access_for(db, user)

    assert (found.max_projects, found.max_storage_mb) == (0, 0)


def test_a_fourth_project_on_the_free_plan_is_refused(db: Session) -> None:
    user = make_user(db, "free@example.com")
    for number in range(3):
        workspace.create_project(db, user, name=f"Sample {number}", description=None)

    with pytest.raises(workspace.ProjectLimitReached, match="up to 3 projects"):
        workspace.create_project(db, user, name="One more", description=None)


def test_projects_of_other_users_do_not_count(db: Session) -> None:
    other = make_user(db, "other@example.com")
    for number in range(3):
        workspace.create_project(db, other, name=f"Theirs {number}", description=None)
    user = make_user(db, "free@example.com")

    project = workspace.create_project(db, user, name="Mine", description=None)

    assert project.user_id == user.id


def test_a_file_that_does_not_fit_is_refused_and_not_stored(
    db: Session, store: LocalFileStore
) -> None:
    free_plan(db).max_storage_mb = 1
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    add_file(db, store, user, project, b"a" * (MB // 2))

    with pytest.raises(workspace.StorageFull, match="up to 1 MB"):
        add_file(db, store, user, project, b"b" * (MB // 2 + 1))

    assert len(list(store.files())) == 1


def test_saved_analyses_count_against_the_storage(db: Session, store: LocalFileStore) -> None:
    free_plan(db).max_storage_mb = 1
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    add_file(db, store, user, project, b"a" * (MB - 100))

    with pytest.raises(workspace.StorageFull):
        save(db, user, project, settings={"notes": "x" * 200})

    analysis = save(db, user, project, settings={"v": 1})
    assert workspace.usage(db, user).storage_bytes == MB - 100 + analysis.size_bytes


def test_work_beyond_the_limits_stays_after_a_plan_ends(db: Session) -> None:
    user = make_user(db, "lapsed@example.com", plan="pro")
    for number in range(5):
        workspace.create_project(db, user, name=f"Sample {number}", description=None)
    pro = access.find_plan(db, "pro")
    assert pro is not None
    access.revoke(db, user, pro)

    with pytest.raises(workspace.ProjectLimitReached):
        workspace.create_project(db, user, name="Sample 6", description=None)
    assert len(workspace.projects(db, user)) == 5


# Projects.


def test_the_projects_list_shows_what_each_holds_newest_first(
    db: Session, store: LocalFileStore
) -> None:
    user = make_user(db, "pro@example.com", plan="pro")
    older = workspace.create_project(db, user, name="Older", description=None)
    newer = workspace.create_project(db, user, name="Newer", description="Ni foam")
    older.updated_at = utc_now() - timedelta(days=1)
    dataset = add_file(db, store, user, newer, b"12345")
    analysis = save(db, user, newer, dataset=dataset)

    rows = workspace.projects(db, user)

    assert [(row.project.name, row.datasets, row.analyses) for row in rows] == [
        ("Newer", 1, 1),
        ("Older", 0, 0),
    ]
    assert rows[0].size_bytes == 5 + analysis.size_bytes
    assert workspace.project_row(db, older).size_bytes == 0


def test_saving_work_moves_its_project_to_the_top(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "free@example.com")
    first = workspace.create_project(db, user, name="First", description=None)
    workspace.create_project(db, user, name="Second", description=None)
    first.updated_at = utc_now() - timedelta(days=1)
    db.flush()

    add_file(db, store, user, first)

    assert workspace.projects(db, user)[0].project.name == "First"


def test_updating_a_project_changes_only_the_fields_sent(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Draft", description="Notes")

    workspace.update_project(db, project, name="Final", description=None, fields={"name"})
    assert (project.name, project.description) == ("Final", "Notes")

    workspace.update_project(db, project, name=None, description=None, fields={"description"})
    assert (project.name, project.description) == ("Final", None)


def test_deleting_a_project_deletes_its_rows_and_names_its_files(
    db: Session, store: LocalFileStore
) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Old", description=None)
    dataset = add_file(db, store, user, project)
    save(db, user, project, dataset=dataset)

    keys = workspace.delete_project(db, project)

    assert keys == [dataset.storage_key]
    assert db.scalars(select(Dataset)).all() == []
    assert db.scalars(select(Analysis)).all() == []


def test_someone_elses_work_is_not_found(db: Session, store: LocalFileStore) -> None:
    owner = make_user(db, "owner@example.com")
    project = workspace.create_project(db, owner, name="Private", description=None)
    dataset = add_file(db, store, owner, project)
    analysis = save(db, owner, project, dataset=dataset)
    stranger = make_user(db, "stranger@example.com")

    with pytest.raises(workspace.NotFound, match="project"):
        workspace.own_project(db, stranger, project.id)
    with pytest.raises(workspace.NotFound, match="file"):
        workspace.own_dataset(db, stranger, dataset.id)
    with pytest.raises(workspace.NotFound, match="analysis"):
        workspace.own_analysis(db, stranger, analysis.id)
    assert workspace.own_analysis(db, owner, analysis.id) is analysis


# Files.


def test_a_saved_file_is_stored_with_its_checksum(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)

    dataset = add_file(db, store, user, project, b"x\n1\n")

    assert dataset.storage_key == f"datasets/{dataset.id.hex[:2]}/{dataset.id.hex}"
    assert dataset.sha256 == hashlib.sha256(b"x\n1\n").hexdigest()
    assert (dataset.size_bytes, dataset.row_count) == (4, 1)
    assert workspace.read_dataset(store, dataset) == b"x\n1\n"


def test_the_same_file_saved_again_in_a_project_is_kept_once(
    db: Session, store: LocalFileStore
) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    other = workspace.create_project(db, user, name="Other", description=None)
    first = add_file(db, store, user, project)

    again, created = workspace.add_dataset(
        db,
        store,
        user,
        project,
        filename="pattern.csv",
        content_type=None,
        content=b"x\n1\n",
        has_header=True,
        row_count=1,
        columns=COLUMNS,
    )

    assert (again, created) == (first, False)
    assert add_file(db, store, user, other) is not first
    assert len(list(store.files())) == 2
    assert workspace.usage(db, user).storage_bytes == 2 * first.size_bytes


def test_a_changed_file_is_noticed(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    dataset = add_file(db, store, user, project)
    store.put(dataset.storage_key, b"something else")

    with pytest.raises(workspace.WorkspaceError, match="has been changed"):
        workspace.read_dataset(store, dataset)


def test_a_file_whose_row_cannot_be_saved_is_removed_again(
    db: Session, store: LocalFileStore
) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)

    with pytest.raises(IntegrityError):
        workspace.add_dataset(
            db,
            store,
            user,
            project,
            filename=None,  # type: ignore[arg-type]
            content_type=None,
            content=b"x\n1\n",
            has_header=True,
            row_count=1,
            columns=COLUMNS,
        )

    assert list(store.files()) == []


def test_deleting_a_file_keeps_its_analyses(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    dataset = add_file(db, store, user, project)
    analysis = save(db, user, project, dataset=dataset)

    key = workspace.delete_dataset(db, dataset)
    db.expire_all()

    assert key == dataset.storage_key
    kept = db.get(Analysis, analysis.id)
    assert kept is not None
    assert kept.dataset_id is None
    assert kept.result == {"peaks": [1, 2, 3]}


def test_a_missing_file_is_a_store_error(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    dataset = add_file(db, store, user, project)
    store.delete(dataset.storage_key)

    with pytest.raises(StoreError):
        workspace.read_dataset(store, dataset)


# Analyses.


def test_an_analysis_counts_its_settings_and_result(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)

    analysis = save(db, user, project, settings={"name": "پراش"})

    assert analysis.size_bytes == workspace.analysis_size({"name": "پراش"}, {"peaks": [1, 2, 3]})
    assert analysis.size_bytes == len('[{"name":"پراش"},{"peaks":[1,2,3]}]'.encode())


def test_an_unknown_tool_is_refused(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)

    with pytest.raises(workspace.UnknownTool):
        save(db, user, project, tool="alchemy")


def test_a_paid_tool_cannot_be_saved_on_the_free_plan(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)

    with pytest.raises(workspace.ToolNotInPlan):
        save(db, user, project, tool="raman")

    assert save(db, user, project, tool="chart").tool == "chart"


def test_a_file_of_another_project_is_refused(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "free@example.com")
    first = workspace.create_project(db, user, name="First", description=None)
    second = workspace.create_project(db, user, name="Second", description=None)
    dataset = add_file(db, store, user, first)

    with pytest.raises(workspace.DatasetElsewhere):
        save(db, user, second, dataset=dataset)


def test_an_analysis_larger_than_the_limit_is_refused(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)

    with pytest.raises(workspace.TooLarge):
        save(db, user, project, settings={"notes": "x" * 2000}, max_bytes=1000)


def test_renaming_needs_no_plan_but_new_work_does(db: Session) -> None:
    user = make_user(db, "lapsed@example.com", plan="pro")
    project = workspace.create_project(db, user, name="Graphene", description=None)
    analysis = save(db, user, project, tool="raman")
    pro = access.find_plan(db, "pro")
    assert pro is not None
    access.revoke(db, user, pro)

    workspace.update_analysis(db, user, analysis, name="D and G bands", max_bytes=MB)
    assert analysis.name == "D and G bands"

    with pytest.raises(workspace.ToolNotInPlan):
        workspace.update_analysis(db, user, analysis, work=({"v": 2}, None), max_bytes=MB)


def test_new_work_replaces_the_old_and_its_size(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    analysis = save(db, user, project)

    workspace.update_analysis(db, user, analysis, work=({"v": 2}, None), max_bytes=MB)

    assert (analysis.settings, analysis.result) == ({"v": 2}, None)
    assert analysis.size_bytes == workspace.analysis_size({"v": 2}, None)


def test_new_work_that_grows_past_the_storage_is_refused_but_smaller_work_is_kept(
    db: Session, store: LocalFileStore
) -> None:
    free_plan(db).max_storage_mb = 1
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    analysis = save(db, user, project, settings={"notes": "x" * 1000})
    add_file(db, store, user, project, b"a" * (MB - analysis.size_bytes))

    with pytest.raises(workspace.StorageFull):
        workspace.update_analysis(
            db, user, analysis, work=({"notes": "x" * 2000}, None), max_bytes=MB
        )
    workspace.update_analysis(db, user, analysis, work=({"notes": "short"}, None), max_bytes=MB)

    assert analysis.settings == {"notes": "short"}


def test_new_work_larger_than_the_limit_is_refused(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    analysis = save(db, user, project)

    with pytest.raises(workspace.TooLarge):
        workspace.update_analysis(
            db, user, analysis, work=({"notes": "x" * 2000}, None), max_bytes=1000
        )


def test_deleting_an_analysis_frees_its_storage(db: Session) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    analysis = save(db, user, project)

    workspace.delete_analysis(db, analysis)

    assert workspace.usage(db, user).storage_bytes == 0


def test_the_history_lists_the_newest_analyses_of_the_user_only(db: Session) -> None:
    user = make_user(db, "free@example.com")
    first = workspace.create_project(db, user, name="First", description=None)
    second = workspace.create_project(db, user, name="Second", description=None)
    old = save(db, user, first)
    old.updated_at = utc_now() - timedelta(days=2)
    middle = save(db, user, second, tool="chart")
    middle.updated_at = utc_now() - timedelta(days=1)
    new = save(db, user, first)
    other = make_user(db, "other@example.com")
    save(db, other, workspace.create_project(db, other, name="Theirs", description=None))
    db.flush()

    assert workspace.recent_analyses(db, user) == [new, middle, old]
    assert workspace.recent_analyses(db, user, limit=2) == [new, middle]


def test_project_contents_are_newest_first(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "free@example.com")
    project = workspace.create_project(db, user, name="Catalysts", description=None)
    older_file = add_file(db, store, user, project, b"x\n1\n")
    older_file.created_at = utc_now() - timedelta(hours=1)
    newer_file = add_file(db, store, user, project, b"x\n2\n")
    older_run = save(db, user, project)
    older_run.updated_at = utc_now() - timedelta(hours=1)
    newer_run = save(db, user, project)
    db.flush()

    datasets, analyses = workspace.project_contents(db, project)

    assert datasets == [newer_file, older_file]
    assert analyses == [newer_run, older_run]


def test_an_admin_saves_without_counting(db: Session, store: LocalFileStore) -> None:
    user = make_user(db, "admin@example.com")
    user.role = UserRole.ADMIN
    for number in range(5):
        project = workspace.create_project(db, user, name=f"Sample {number}", description=None)

    dataset = add_file(db, store, user, project, b"a" * 1000)

    assert workspace.usage(db, user).storage_bytes == dataset.size_bytes
