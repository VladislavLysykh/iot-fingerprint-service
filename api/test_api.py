import os
import secrets
import pytest
from fastapi.testclient import TestClient

# Отдельная временная БД. Рабочие данные не затрагиваются.
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["COOKIE_SECURE"] = "0"
os.environ["WEB_ORIGIN"] = "http://localhost:5173"
from main import app, cache
from db import Base, engine, Session, User
from matching import similarity, rank

device = {"name": "Камера", "kind": "Видео"}
sample = dict(incoming=120, outgoing=300, size=640, interval=140, tcp=80)


async def reset():
    assert engine.url.drivername == "sqlite+aiosqlite" and engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)


@pytest.fixture
def client():
    with TestClient(app, headers={"X-Requested-With": "iot"}) as c:
        c.portal.call(reset)
        cache.clear()
        yield c


def enter(c, login="alice"):
    body = dict(login=login, password=secrets.token_urlsafe(12))
    assert c.post("/api/register", json=body).status_code == 201
    assert c.post("/api/login", json=body).status_code == 200
    return body


def seed(c):
    enter(c)
    assert c.post("/api/devices", json=device).status_code == 201
    assert c.post("/api/prints", json=dict(device_id=1, metrics=sample)).status_code == 201


def test_session(client):
    assert client.get("/api/devices").status_code == 401
    body = enter(client)
    assert client.post("/api/register", json=body).status_code == 409
    assert client.post("/api/logout").status_code == 204
    assert client.get("/api/me").status_code == 401
    body["password"] += "x"
    assert client.post("/api/login", json=body).status_code == 401


def test_csrf(client):
    assert client.post("/api/login", headers={"Origin": "https://example.org"}).status_code == 403
    client.headers.clear()
    assert client.post("/api/logout").status_code == 403


def test_owner(client):
    seed(client)
    enter(client, "bob")
    assert client.get("/api/devices").json() == []
    for path in ["/api/devices/1", "/api/prints/1"]:
        assert client.get(path).status_code == 404
        assert client.delete(path).status_code == 404
    assert client.post("/api/checks", json=sample).status_code == 409
    assert client.post("/api/prints", json=dict(device_id=1, metrics=sample)).status_code == 404


def test_admin(client):
    async def promote():
        async with Session() as db:
            user = await db.get(User, 2)
            user.admin = True
            await db.commit()
    seed(client)
    enter(client, "admin")
    client.portal.call(promote)
    assert client.get("/api/devices/1").status_code == 200
    assert client.get("/api/prints/1").status_code == 200


def test_crud(client):
    seed(client)
    assert client.get("/api/stats").json()["prints"] == 1
    assert client.put("/api/devices/1", json=dict(device, name="Lab")).json()["name"] == "Lab"
    assert len(client.get("/api/devices?q=Lab").json()) == 1
    change = {"metrics": dict(sample, tcp=10)}
    assert client.put("/api/prints/1", json=change).json()["metrics"]["tcp"] == 10
    assert client.delete("/api/prints/1").status_code == 204
    assert client.get("/api/stats").json()["prints"] == 0
    assert client.delete("/api/devices/1").status_code == 204


def test_metrics(client):
    enter(client)
    assert client.post("/api/devices", json=dict(device, owner_id=4)).status_code == 422
    assert client.post("/api/checks", json=dict(sample, tcp=101)).status_code == 422
    assert client.post("/api/checks", json=dict(sample, incoming=0, outgoing=0)).status_code == 422


def test_report(client):
    seed(client)
    result = client.post("/api/checks", json=sample)
    assert result.json()["results"][0]["score"] == 100
    assert "Камера" in client.get("/api/checks").json()[0]["summary"]
    enter(client, "bob")
    assert client.get("/api/checks").json() == []


def test_distance():
    other = dict(sample, tcp=30)
    assert similarity(sample, other) == 77.64
    rows = [(1, "A", other), (1, "A", sample), (2, "B", other)]
    assert [r["score"] for r in rank(sample, rows)] == [100, 77.64]


def test_equal_scores_have_no_unique_leader(client):
    seed(client)
    second = client.post("/api/devices", json=dict(device, name="Камера 2")).json()
    client.post("/api/prints", json=dict(device_id=second["id"], metrics=sample))
    result = client.post("/api/checks", json=sample).json()
    assert [row["score"] for row in result["results"]] == [100, 100]
    assert "Однозначного лидера нет" in client.get("/api/checks").json()[0]["summary"]


def test_reject_boolean_as_packet_count(client):
    seed(client)
    assert client.post("/api/checks", json=dict(sample, incoming=True)).status_code == 422


def test_owner_cannot_modify_another_registry(client):
    seed(client)
    enter(client, "other")
    assert client.put("/api/devices/1", json=device).status_code == 404
    assert client.put("/api/prints/1", json={"metrics": sample}).status_code == 404
    assert client.get("/api/stats").json() == {"devices": 0, "prints": 0, "checks": 0}


def test_rank_limits_candidates():
    rows = [(n, str(n), sample) for n in range(7, 0, -1)]
    assert [row["device_id"] for row in rank(sample, rows)] == [1, 2, 3, 4, 5]


def test_validation_does_not_echo_password(client):
    response = client.post("/api/register", json={"login": "demo", "password": "v7Xq4"})
    assert response.status_code == 422
    assert "v7Xq4" not in response.text
    assert response.json()["detail"][0]["loc"][-1] == "password"


def test_reject_role_on_signup(client):
    body = {"login": "demo", "password": secrets.token_urlsafe(12), "admin": True}
    assert client.post("/api/register", json=body).status_code == 422


def test_expired_session(client):
    from datetime import datetime, timezone
    from db import LoginSession
    from sqlalchemy import update

    async def expire():
        async with Session() as db:
            await db.execute(update(LoginSession).values(expires=datetime(2000, 1, 1, tzinfo=timezone.utc)))
            await db.commit()

    enter(client)
    client.portal.call(expire)
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/stats").status_code == 401
