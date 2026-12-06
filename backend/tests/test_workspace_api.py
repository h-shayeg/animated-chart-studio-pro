"""Saved work through the API: projects, saved files, saved analyses and the plan's limits."""

import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.api.workspace import content_disposition
from chart_studio_api.config import Settings, get_settings
from chart_studio_api.main import app
from chart_studio_api.services import access
from chart_studio_api.services.storage import LocalFileStore
from conftest import sign_in

pytestmark = pytest.mark.db

PATTERN = b"2theta,counts\n10,5\n10.02,6\n10.04,9\n"
SETTINGS = {"version": 1, "columns": {"angle": "2theta", "intensity": "counts"}}
RESULT = {"outcome": {"peaks": [{"position": 10.04}]}}


def body(response: Any) -> Any:
    return response.json()


def new_project(client: TestClient, name: str = "Ni foam") -> dict[str, Any]:
    response = client.post("/api/v1/projects", json={"name": name})
    assert response.status_code == 201, response.text
    return body(response)


def upload(
    client: TestClient,
    project_id: str,
    content: bytes = PATTERN,
    filename: str = "pattern.csv",
    header: bool = True,
) -> Any:
    return client.post(
        f"/api/v1/projects/{project_id}/datasets",
        files={"file": (filename, content, "text/csv")},
        data={"header": str(header).lower()},
    )


def save(client: TestClient, project_id: str, **fields: Any) -> Any:
    payload = {"tool": "xrd", "name": "First look", "settings": SETTINGS, "result": RESULT}
    return client.post(f"/api/v1/projects/{project_id}/analyses", json=payload | fields)


@pytest.fixture
def user_client(client: TestClient, db: Session) -> TestClient:
    sign_in(client, db, email="hadi@example.com")
    return client


@pytest.fixture
def small_limits(client: TestClient) -> Iterator[Settings]:
    settings = Settings(max_upload_bytes=100, max_analysis_bytes=300)
    app.dependency_overrides[get_settings] = lambda: settings
    yield settings
    app.dependency_overrides.pop(get_settings, None)


def saved_work_routes() -> list[tuple[str, str]]:
    routes = []
    for path, operations in app.openapi()["paths"].items():
        for method, operation in operations.items():
            if "saved work" in operation.get("tags", []):
                routes.append((method.upper(), path))
    return routes


def test_every_saved_work_endpoint_needs_an_account(client: TestClient) -> None:
    routes = saved_work_routes()
    some_id = str(uuid.uuid4())

    assert len(routes) == 15
    for method, path in routes:
        url = path.replace("{project_id}", some_id)
        url = url.replace("{dataset_id}", some_id).replace("{analysis_id}", some_id)
        response = client.request(method, url, json={})
        assert response.status_code == 401, (method, path, response.text)


# Projects and the limits of the plan.


def test_a_new_account_has_nothing_saved_and_the_free_limits(user_client: TestClient) -> None:
    response = user_client.get("/api/v1/usage")

    assert body(response) == {
        "projects": 0,
        "storage_bytes": 0,
        "max_projects": 3,
        "max_storage_bytes": 50 * 1024 * 1024,
    }


def test_a_project_is_made_listed_renamed_and_deleted(user_client: TestClient) -> None:
    made = user_client.post(
        "/api/v1/projects", json={"name": "  Ni foam  ", "description": "  Batch 3  "}
    )
    assert made.status_code == 201
    project = body(made)
    assert (project["name"], project["description"]) == ("Ni foam", "Batch 3")
    assert (project["dataset_count"], project["analysis_count"], project["size_bytes"]) == (0, 0, 0)

    assert [item["id"] for item in body(user_client.get("/api/v1/projects"))] == [project["id"]]

    renamed = user_client.patch(f"/api/v1/projects/{project['id']}", json={"name": "Ni foam 2"})
    assert (body(renamed)["name"], body(renamed)["description"]) == ("Ni foam 2", "Batch 3")
    cleared = user_client.patch(f"/api/v1/projects/{project['id']}", json={"description": None})
    assert body(cleared)["description"] is None

    assert user_client.delete(f"/api/v1/projects/{project['id']}").status_code == 204
    assert body(user_client.get("/api/v1/projects")) == []


@pytest.mark.parametrize("name", ["", "   ", "x" * 201])
def test_a_project_needs_a_sensible_name(user_client: TestClient, name: str) -> None:
    assert user_client.post("/api/v1/projects", json={"name": name}).status_code == 422


def test_a_fourth_project_on_the_free_plan_is_refused_with_a_code(
    user_client: TestClient,
) -> None:
    for number in range(3):
        new_project(user_client, f"Sample {number}")

    response = user_client.post("/api/v1/projects", json={"name": "One more"})

    assert response.status_code == 403
    assert body(response)["detail"]["code"] == "project_limit"
    assert "up to 3 projects" in body(response)["detail"]["message"]
    assert body(user_client.get("/api/v1/usage"))["projects"] == 3


def test_the_professional_plan_keeps_more_projects(pro_client: TestClient) -> None:
    for number in range(4):
        new_project(pro_client, f"Sample {number}")

    assert body(pro_client.get("/api/v1/usage"))["max_projects"] is None


def test_a_project_shows_its_files_and_analyses(user_client: TestClient) -> None:
    project = new_project(user_client)
    dataset = body(upload(user_client, project["id"]))
    analysis = body(save(user_client, project["id"], dataset_id=dataset["id"]))

    detail = body(user_client.get(f"/api/v1/projects/{project['id']}"))

    assert (detail["dataset_count"], detail["analysis_count"]) == (1, 1)
    assert detail["size_bytes"] == len(PATTERN) + analysis["size_bytes"]
    assert [item["id"] for item in detail["datasets"]] == [dataset["id"]]
    assert detail["analyses"][0]["dataset_filename"] == "pattern.csv"
    assert "settings" not in detail["analyses"][0]


# Saved files.


def test_a_saved_file_is_read_stored_and_comes_back_unchanged(
    user_client: TestClient, store: LocalFileStore
) -> None:
    project = new_project(user_client)

    response = upload(user_client, project["id"])

    assert response.status_code == 201, response.text
    dataset = body(response)
    assert dataset["filename"] == "pattern.csv"
    assert (dataset["size_bytes"], dataset["row_count"], dataset["has_header"]) == (
        len(PATTERN),
        3,
        True,
    )
    assert [column["name"] for column in dataset["columns"]] == ["2theta", "counts"]
    assert dataset["project_name"] == "Ni foam"
    assert len(list(store.files())) == 1
    assert body(user_client.get(f"/api/v1/datasets/{dataset['id']}")) == dataset

    download = user_client.get(f"/api/v1/datasets/{dataset['id']}/file")
    assert download.status_code == 200
    assert download.content == PATTERN
    assert download.headers["content-type"] == "application/octet-stream"
    assert download.headers["x-content-type-options"] == "nosniff"
    assert download.headers["content-disposition"].startswith('attachment; filename="pattern.csv"')
    assert body(user_client.get("/api/v1/usage"))["storage_bytes"] == len(PATTERN)


def test_the_same_file_sent_again_is_the_one_already_saved(
    user_client: TestClient, store: LocalFileStore
) -> None:
    project = new_project(user_client)
    first = upload(user_client, project["id"])

    again = upload(user_client, project["id"])
    other_header = upload(user_client, project["id"], header=False)

    assert (first.status_code, again.status_code, other_header.status_code) == (201, 200, 201)
    assert body(again)["id"] == body(first)["id"]
    assert body(other_header)["id"] != body(first)["id"]
    assert len(list(store.files())) == 2


def test_a_file_saved_without_a_header_row_remembers_it(user_client: TestClient) -> None:
    project = new_project(user_client)

    dataset = body(upload(user_client, project["id"], b"10,5\n10.02,6\n", "plain.csv", False))

    assert dataset["has_header"] is False
    assert [column["name"] for column in dataset["columns"]] == ["Column 1", "Column 2"]


def test_a_persian_file_name_survives_the_download(user_client: TestClient) -> None:
    project = new_project(user_client)
    dataset = body(upload(user_client, project["id"], filename="نمونه ۱.csv"))  # noqa: RUF001

    download = user_client.get(f"/api/v1/datasets/{dataset['id']}/file")

    assert (
        "filename*=UTF-8''%D9%86%D9%85%D9%88%D9%86%D9%87%20%DB%B1.csv"
        in (download.headers["content-disposition"])
    )


def test_the_download_header_quotes_names_safely() -> None:
    assert content_disposition('a"b\\c.csv') == (
        "attachment; filename=\"a_b_c.csv\"; filename*=UTF-8''a%22b%5Cc.csv"
    )


def test_a_file_the_tools_cannot_read_is_not_saved(
    user_client: TestClient, store: LocalFileStore
) -> None:
    project = new_project(user_client)

    response = upload(user_client, project["id"], b"\x89PNG", "picture.png")

    assert response.status_code == 422
    assert list(store.files()) == []


def test_a_file_over_the_upload_limit_is_refused(
    user_client: TestClient, small_limits: Settings
) -> None:
    project = new_project(user_client)

    response = upload(user_client, project["id"], b"x,y\n" + b"1,2\n" * 50)

    assert response.status_code == 413


def test_a_file_that_does_not_fit_the_plan_is_refused_with_a_code(
    user_client: TestClient, db: Session, store: LocalFileStore
) -> None:
    free = access.find_plan(db, access.FREE_PLAN)
    assert free is not None
    free.max_storage_mb = 0
    db.commit()
    project = new_project(user_client)

    response = upload(user_client, project["id"])

    assert response.status_code == 403
    assert body(response)["detail"]["code"] == "storage_full"
    assert list(store.files()) == []


def test_a_file_whose_commit_fails_is_removed_from_the_store(
    user_client: TestClient, db: Session, store: LocalFileStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    project = new_project(user_client)

    def broken_commit() -> None:
        raise RuntimeError("database went away")

    monkeypatch.setattr(db, "commit", broken_commit)
    with pytest.raises(RuntimeError, match="went away"):
        upload(user_client, project["id"])

    assert list(store.files()) == []


def test_deleting_a_file_removes_it_and_keeps_its_analyses(
    user_client: TestClient, store: LocalFileStore
) -> None:
    project = new_project(user_client)
    dataset = body(upload(user_client, project["id"]))
    analysis = body(save(user_client, project["id"], dataset_id=dataset["id"]))

    assert user_client.delete(f"/api/v1/datasets/{dataset['id']}").status_code == 204

    assert list(store.files()) == []
    kept = body(user_client.get(f"/api/v1/analyses/{analysis['id']}"))
    assert (kept["dataset_id"], kept["dataset_filename"]) == (None, None)
    assert kept["result"] == RESULT
    assert user_client.get(f"/api/v1/datasets/{dataset['id']}/file").status_code == 404


def test_a_file_that_cannot_be_removed_does_not_fail_the_deletion(
    user_client: TestClient, store: LocalFileStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    project = new_project(user_client)
    dataset = body(upload(user_client, project["id"]))

    def broken_delete(key: str) -> None:
        raise PermissionError(key)

    monkeypatch.setattr(store, "delete", broken_delete)

    assert user_client.delete(f"/api/v1/datasets/{dataset['id']}").status_code == 204
    assert len(list(store.files())) == 1


def test_deleting_a_project_removes_its_files(
    user_client: TestClient, store: LocalFileStore
) -> None:
    project = new_project(user_client)
    upload(user_client, project["id"])
    upload(user_client, project["id"], filename="second.csv")

    user_client.delete(f"/api/v1/projects/{project['id']}")

    assert list(store.files()) == []
    assert body(user_client.get("/api/v1/usage"))["storage_bytes"] == 0


@pytest.mark.parametrize("damage", ["missing", "changed"])
def test_a_damaged_file_is_reported_not_sent(
    user_client: TestClient, store: LocalFileStore, damage: str
) -> None:
    project = new_project(user_client)
    dataset = body(upload(user_client, project["id"]))
    key = next(store.files()).key
    if damage == "missing":
        store.delete(key)
    else:
        store.put(key, b"changed")

    response = user_client.get(f"/api/v1/datasets/{dataset['id']}/file")

    assert response.status_code == 500
    assert body(response)["detail"]["code"] == "file_damaged"


# Saved analyses.


def test_an_analysis_is_saved_opened_and_listed(user_client: TestClient) -> None:
    project = new_project(user_client)
    dataset = body(upload(user_client, project["id"]))

    response = save(user_client, project["id"], dataset_id=dataset["id"])

    assert response.status_code == 201, response.text
    saved = body(response)
    assert saved["project_name"] == "Ni foam"
    assert saved["dataset_filename"] == "pattern.csv"
    assert saved["size_bytes"] > 0
    assert "result" not in saved

    opened = body(user_client.get(f"/api/v1/analyses/{saved['id']}"))
    assert (opened["settings"], opened["result"]) == (SETTINGS, RESULT)
    assert [item["id"] for item in body(user_client.get("/api/v1/analyses"))] == [saved["id"]]


def test_a_chart_is_saved_without_a_result(user_client: TestClient) -> None:
    project = new_project(user_client)

    response = save(user_client, project["id"], tool="chart", result=None)

    assert response.status_code == 201
    assert body(user_client.get(f"/api/v1/analyses/{body(response)['id']}"))["result"] is None


def test_a_paid_tool_is_refused_on_the_free_plan_with_a_code(user_client: TestClient) -> None:
    project = new_project(user_client)

    response = save(user_client, project["id"], tool="raman")

    assert response.status_code == 403
    assert body(response)["detail"]["code"] == "tool_not_in_plan"


def test_the_professional_plan_saves_raman(pro_client: TestClient) -> None:
    project = new_project(pro_client)

    assert save(pro_client, project["id"], tool="raman").status_code == 201


@pytest.mark.parametrize(
    ("fields", "code"),
    [({"tool": "alchemy"}, "unknown_tool"), ({"dataset_id": "elsewhere"}, "dataset_elsewhere")],
)
def test_wrong_analyses_are_refused_with_a_code(
    user_client: TestClient, fields: dict[str, str], code: str
) -> None:
    project = new_project(user_client)
    other = new_project(user_client, "Other")
    if fields.get("dataset_id") == "elsewhere":
        fields = {"dataset_id": body(upload(user_client, other["id"]))["id"]}

    response = save(user_client, project["id"], **fields)

    assert response.status_code == 422
    assert body(response)["detail"]["code"] == code


def test_an_analysis_over_the_size_limit_is_refused(
    user_client: TestClient, small_limits: Settings
) -> None:
    project = new_project(user_client)

    response = save(user_client, project["id"], result={"data": "x" * 400})

    assert response.status_code == 413
    assert body(response)["detail"]["code"] == "too_large"


def test_an_analysis_is_renamed_and_saved_over(user_client: TestClient) -> None:
    project = new_project(user_client)
    saved = body(save(user_client, project["id"]))
    url = f"/api/v1/analyses/{saved['id']}"

    renamed = user_client.patch(url, json={"name": "Peaks of batch 3"})
    assert body(renamed)["name"] == "Peaks of batch 3"
    assert body(user_client.get(url))["result"] == RESULT

    over = user_client.patch(url, json={"settings": {"version": 1, "tolerance": 0.2}})
    assert over.status_code == 200
    opened = body(user_client.get(url))
    assert (opened["settings"], opened["result"]) == ({"version": 1, "tolerance": 0.2}, None)


def test_a_result_without_its_settings_is_refused(user_client: TestClient) -> None:
    project = new_project(user_client)
    saved = body(save(user_client, project["id"]))

    response = user_client.patch(f"/api/v1/analyses/{saved['id']}", json={"result": RESULT})

    assert response.status_code == 422


def test_saving_over_a_paid_analysis_after_the_plan_ends_is_refused(
    client: TestClient, db: Session
) -> None:
    user = sign_in(client, db, email="lapsed@example.com", plan="pro")
    project = new_project(client)
    saved = body(save(client, project["id"], tool="raman"))
    pro = access.find_plan(db, "pro")
    assert pro is not None
    access.revoke(db, user, pro)
    db.commit()
    url = f"/api/v1/analyses/{saved['id']}"

    assert client.get(url).status_code == 200
    assert client.patch(url, json={"name": "Kept"}).status_code == 200
    refused = client.patch(url, json={"settings": {"version": 2}})
    assert refused.status_code == 403
    assert body(refused)["detail"]["code"] == "tool_not_in_plan"


def test_deleting_an_analysis_frees_its_storage(user_client: TestClient) -> None:
    project = new_project(user_client)
    saved = body(save(user_client, project["id"]))

    assert user_client.delete(f"/api/v1/analyses/{saved['id']}").status_code == 204

    assert body(user_client.get("/api/v1/usage"))["storage_bytes"] == 0
    assert user_client.get(f"/api/v1/analyses/{saved['id']}").status_code == 404


def test_the_history_is_limited(user_client: TestClient) -> None:
    project = new_project(user_client)
    for number in range(3):
        save(user_client, project["id"], name=f"Run {number}")

    assert len(body(user_client.get("/api/v1/analyses?limit=2"))) == 2
    assert user_client.get("/api/v1/analyses?limit=0").status_code == 422
    assert user_client.get("/api/v1/analyses?limit=51").status_code == 422


# Privacy.


def test_someone_elses_work_answers_as_if_it_did_not_exist(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="owner@example.com")
    project = new_project(client)
    dataset = body(upload(client, project["id"]))
    analysis = body(save(client, project["id"], dataset_id=dataset["id"]))
    sign_in(client, db, email="stranger@example.com")

    attempts = [
        ("GET", f"/api/v1/projects/{project['id']}"),
        ("PATCH", f"/api/v1/projects/{project['id']}"),
        ("DELETE", f"/api/v1/projects/{project['id']}"),
        ("GET", f"/api/v1/datasets/{dataset['id']}"),
        ("GET", f"/api/v1/datasets/{dataset['id']}/file"),
        ("DELETE", f"/api/v1/datasets/{dataset['id']}"),
        ("GET", f"/api/v1/analyses/{analysis['id']}"),
        ("PATCH", f"/api/v1/analyses/{analysis['id']}"),
        ("DELETE", f"/api/v1/analyses/{analysis['id']}"),
    ]
    for method, url in attempts:
        response = client.request(method, url, json={"name": "Mine now"})
        assert response.status_code == 404, (method, url)
        assert body(response)["detail"]["code"] == "not_found"
    assert upload(client, project["id"]).status_code == 404
    assert save(client, project["id"]).status_code == 404
    assert body(client.get("/api/v1/projects")) == []
    assert body(client.get("/api/v1/analyses")) == []
