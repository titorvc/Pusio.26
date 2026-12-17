"""Suite pytest de paridad Memory vs Postgres, concurrencia thread-safe, pool psycopg y suggest-supplies."""

from __future__ import annotations

import concurrent.futures
import sys
import threading
import types
from decimal import Decimal
from typing import Any

import jwt
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.security import SlidingWindowRateLimiter, rate_limiter
from app.storage import (
    MemoryRepository,
    PostgresRepository,
    _PsycopgConnectionPool,
    _serialize_activity_row,
    _serialize_car_row,
    _serialize_contest_submission_row,
    _serialize_expense_row,
    _serialize_supply_row,
)

TEST_JWT_SECRET = "pusio26-parity-test-secret-32-chars!"


def _make_token(email: str) -> str:
    return jwt.encode({"sub": f"uid-{email}", "email": email}, TEST_JWT_SECRET, algorithm="HS256")


def _auth(email: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {_make_token(email)}"}


# ============================================================================
# Fake psycopg module + connection/cursor for deterministic pool & parity tests
# ============================================================================
class _FakePQStatus:
    IDLE = 0
    INTRANS = 2


class _FakeConnInfo:
    def __init__(self) -> None:
        self.transaction_status = _FakePQStatus.IDLE


class _FakeCursor:
    def __init__(self, conn: "_FakeConn") -> None:
        self.conn = conn
        self._result: Any = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql: str, params: tuple | None = None) -> None:
        self.conn.executed.append((sql.strip(), params))
        if not self.conn.autocommit:
            self.conn.info.transaction_status = _FakePQStatus.INTRANS
        if self.conn.on_execute:
            self._result = self.conn.on_execute(self.conn, sql, params)
        elif self.conn.results_queue:
            self._result = self.conn.results_queue.pop(0)
        else:
            self._result = None

    def fetchone(self) -> Any:
        if isinstance(self._result, list):
            return self._result[0] if self._result else None
        return self._result

    def fetchall(self) -> list[Any]:
        if self._result is None:
            return []
        if isinstance(self._result, list):
            return self._result
        return [self._result]


class _FakeConn:
    def __init__(self, *, on_execute=None, results_queue=None) -> None:
        self.autocommit = True
        self.closed = False
        self.broken = False
        self.info = _FakeConnInfo()
        self.rollbacks = 0
        self.commits = 0
        self.executed: list[tuple[str, Any]] = []
        self.on_execute = on_execute
        self.results_queue = list(results_queue or [])

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self)

    def rollback(self) -> None:
        self.rollbacks += 1
        self.info.transaction_status = _FakePQStatus.IDLE

    def commit(self) -> None:
        self.commits += 1
        self.info.transaction_status = _FakePQStatus.IDLE

    def close(self) -> None:
        self.closed = True


import psycopg as real_psycopg

class _FakeOperationalError(real_psycopg.OperationalError):
    pass


class _FakeInterfaceError(real_psycopg.InterfaceError):
    pass


def _install_fake_psycopg(monkeypatch, factory):
    fake_mod = types.ModuleType("psycopg")
    fake_mod.OperationalError = _FakeOperationalError
    fake_mod.InterfaceError = _FakeInterfaceError
    fake_mod.pq = types.SimpleNamespace(TransactionStatus=_FakePQStatus)
    fake_mod.connect = factory

    fake_rows = types.ModuleType("psycopg.rows")
    fake_rows.dict_row = object()
    fake_mod.rows = fake_rows

    monkeypatch.setitem(sys.modules, "psycopg", fake_mod)
    monkeypatch.setitem(sys.modules, "psycopg.rows", fake_rows)
    return fake_mod


# ============================================================================
# 1. POST /api/activities/suggest-supplies coverage
# ============================================================================
def test_suggest_supplies_auth_validation_and_gemini_paths(monkeypatch):
    rate_limiter.reset()
    repo = MemoryRepository()
    repo.seed_user("tito@test.com", "Tito", role="admin", attendance="confirmed")
    repo.seed_user("andres@test.com", "Andres", role="restricted_voter", attendance="pending")
    settings = Settings(supabase_jwt_secret=TEST_JWT_SECRET, storage_backend="memory", gemini_api_key="")
    client = TestClient(create_app(repo=repo, settings=settings))

    # Anonymous -> 401
    assert client.post("/api/activities/suggest-supplies", json={"title": "Tacos"}).status_code == 401
    # Restricted voter -> 403
    assert client.post(
        "/api/activities/suggest-supplies",
        json={"title": "Tacos"},
        headers=_auth("andres@test.com"),
    ).status_code == 403
    # Schema validation (<2 chars -> 422)
    assert client.post(
        "/api/activities/suggest-supplies",
        json={"title": "A"},
        headers=_auth("tito@test.com"),
    ).status_code == 422

    # Fallback heuristic
    fb = client.post(
        "/api/activities/suggest-supplies",
        json={"title": "DJ Set Playa", "category": "Música", "guest_count": 12},
        headers=_auth("tito@test.com"),
    )
    assert fb.status_code == 200
    fb_body = fb.json()
    assert fb_body["source"] == "fallback"
    assert isinstance(fb_body["items"], list) and len(fb_body["items"]) >= 1
    assert all({"name", "qty_hint", "target_qty", "is_non_edible", "estimated_cost_mxn"} <= set(it.keys()) for it in fb_body["items"])

    # Mocked Gemini response path
    monkeypatch.setattr(
        "app.main.suggest_supplies_with_gemini",
        lambda title, cat, guests, cfg: (
            "gemini",
            [{"name": "Hielo", "qty_hint": "2 bolsas", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 90}],
            "gemini_ok",
        ),
    )
    gm = client.post(
        "/api/activities/suggest-supplies",
        json={"title": "Cocteles", "category": "Comida y Bebida", "guest_count": 12},
        headers=_auth("tito@test.com"),
    )
    assert gm.status_code == 200
    assert gm.json()["source"] == "gemini"
    assert gm.json()["items"][0]["name"] == "Hielo"


# ============================================================================
# 2. MemoryRepository vs PostgresRepository Serialized Payload Parity
# ============================================================================
def test_memory_vs_postgres_serialized_payload_parity(monkeypatch):
    # Shared serializer Decimal -> float & shape checks
    exp_pg = _serialize_expense_row({
        "id": 10,
        "title": "Hielos",
        "amount_mxn": Decimal("345.60"),
        "expense_type": "community",
        "category": "basics",
        "linked_supply_id": None,
        "paid_by_email": "tito@test.com",
        "notes": "Oxxo",
    })
    assert isinstance(exp_pg["amount_mxn"], float) and exp_pg["amount_mxn"] == 345.60

    mem = MemoryRepository()
    mem.seed_user("tito@test.com", "Tito", role="admin", attendance="confirmed")
    mem.seed_user("luis@test.com", "Luis", role="member", attendance="confirmed")
    mem_act = mem.create_activity("tito@test.com", {
        "title": "Carne Asada",
        "category": "Comida y Bebida",
        "stage": "stage2",
        "approx_time": "19:30",
        "supplies": [{"name": "Carbón", "qty_hint": "2 bolsas", "target_qty": 1}],
    })
    mem_sup = mem.create_supply("tito@test.com", {"activity_id": mem_act["id"], "name": "Tacos", "qty_hint": "2 kg", "target_qty": 2})
    mem_sup_upd = mem.update_supply(mem_sup["id"], {"name": "Bocina JBL"}, "tito@test.com", is_admin=True)
    assert mem_sup_upd["is_non_edible"] is True and mem_sup_upd["estimated_cost_mxn"] == 0

    mem_car = mem.upsert_car("tito@test.com", "Tito", {"seats": 4, "vehicle_name": "Kwid", "departure_zone": "Norte"})
    mem_sub = mem.upsert_contest_submission("tito@test.com", "PusioBot", {"face": {"shape": "f1"}})

    # Simulate PostgresRepository returning raw DB rows through _run_db -> verify exact key parity
    fake_state = {
        "act_row": {
            "id": mem_act["id"],
            "title": "Carne Asada",
            "category": "Comida y Bebida",
            "stage": "stage2",
            "approx_time": "19:30",
            "decision_status": "proposed",
            "auto_confirm_locked": False,
            "responsible_email": None,
            "author_email": "tito@test.com",
            "sort_order": 100,
            "special_type": "",
            "metadata": {"boardGames": [], "reels": []},
            "created_at": "2026-12-15T00:00:00Z",
        },
        "sup_row": {
            "id": mem_sup["id"],
            "activity_id": mem_act["id"],
            "name": "Tacos",
            "qty_hint": "2 kg",
            "target_qty": 2,
            "is_non_edible": False,
            "estimated_cost_mxn": Decimal("150.00"),
            "added_by_email": "tito@test.com",
        },
        "car_row": {
            "id": mem_car["id"],
            "driver_email": "tito@test.com",
            "driver_name": "Tito",
            "seats": 4,
            "vehicle_name": "Kwid",
            "departure_zone": "Norte",
            "departure_time": "Por confirmar",
            "notes": "",
        },
        "sub_row": {
            "id": mem_sub["id"],
            "author_email": "tito@test.com",
            "name": "PusioBot",
            "robot_config": {"face": {"shape": "f1"}},
            "created_at": "2026-12-15T00:00:00Z",
        },
    }

    def fake_on_execute(conn, sql, params):
        s = " ".join(sql.split()).lower()
        if "insert into public.p26_activities" in s:
            return fake_state["act_row"]
        if "json_build_object(" in s and "'votes'" in s:
            return {
                "meta": {
                    "votes": [{"user_email": "tito@test.com", "vote_type": "up"}],
                    "supplies": [fake_state["sup_row"]],
                    "claims": [],
                    "confirmed_count": 2,
                    "total_users": 2,
                    "responsible_name": "",
                }
            }
        if "from public.p26_supplies where id = %s for update" in s:
            return dict(fake_state["sup_row"])
        if "update public.p26_supplies" in s:
            fake_state["sup_row"]["name"] = params[0]
            fake_state["sup_row"]["is_non_edible"] = params[3]
            fake_state["sup_row"]["estimated_cost_mxn"] = params[4]
            return dict(fake_state["sup_row"])
        if "from public.p26_supply_claims where supply_id" in s:
            return {"claimers": []}
        if "from public.p26_cars where lower(driver_email)" in s:
            return None
        if "insert into public.p26_cars" in s:
            return dict(fake_state["car_row"])
        if "from public.p26_car_passengers cp" in s:
            return []
        if "insert into public.p26_contest_submissions" in s:
            return dict(fake_state["sub_row"])
        if "from public.p26_contest_votes where submission_id" in s:
            return []
        return None

    _install_fake_psycopg(monkeypatch, lambda *a, **kw: _FakeConn(on_execute=fake_on_execute))
    pg = PostgresRepository("postgresql://fake:fake@localhost:5432/postgres")
    try:
        pg_act = pg.create_activity("tito@test.com", {"title": "Carne Asada"})
        assert set(pg_act.keys()) == set(mem_act.keys())
        assert set(pg_act["supplies"][0].keys()) == set(mem_act["supplies"][0].keys())

        pg_sup_upd = pg.update_supply(mem_sup["id"], {"name": "Bocina JBL"}, "tito@test.com", is_admin=True)
        assert set(pg_sup_upd.keys()) == set(mem_sup_upd.keys())
        assert pg_sup_upd["is_non_edible"] is True
        assert pg_sup_upd["estimated_cost_mxn"] == 0

        pg_car = pg.upsert_car("tito@test.com", "Tito", {"seats": 4, "vehicle_name": "Kwid", "departure_zone": "Norte"})
        assert set(pg_car.keys()) == set(mem_car.keys())

        pg_sub = pg.upsert_contest_submission("tito@test.com", "PusioBot", {"face": {"shape": "f1"}})
        assert set(pg_sub.keys()) == set(mem_sub.keys())
    finally:
        pg.close()

    # Direct serializer shape parity sanity check
    assert _serialize_car_row({"id": 1, "seats": 3}, [{"email": "LUIS@TEST.COM", "name": "Luis"}])["passengers"][0]["email"] == "luis@test.com"
    assert _serialize_contest_submission_row({"id": 1}, ["B@test.com", "a@test.com"])["voters"] == ["a@test.com", "b@test.com"]
    assert _serialize_supply_row({"id": 1, "target_qty": 2}, ["TITO@test.com"])["chromatic_tier"] == "indigo"


# ============================================================================
# 3. Multi-threaded Concurrency for MemoryRepository & SlidingWindowRateLimiter
# ============================================================================
def test_memory_repo_and_rate_limiter_multithreaded_concurrency():
    repo = MemoryRepository()
    emails = [f"user{i}@test.com" for i in range(12)]
    for i, em in enumerate(emails):
        repo.seed_user(em, f"User{i}", role="member", attendance="confirmed")

    act = repo.create_activity(emails[0], {"title": "Concurrent Activity", "supplies": [{"name": "Hielo", "target_qty": 12}]})
    sup_id = act["supplies"][0]["id"]
    limiter = SlidingWindowRateLimiter()

    errors: list[Exception] = []

    def worker(idx: int) -> None:
        em = emails[idx % len(emails)]
        try:
            for j in range(15):
                limiter.check(f"vote:{em}", max_requests=1000, window_seconds=60)
                repo.vote_activity(act["id"], em, "up" if j % 2 == 0 else "down")
                repo.toggle_supply_claim(sup_id, em)
                repo.get_bootstrap_state()
        except Exception as exc:
            errors.append(exc)

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        list(pool.map(worker, range(24)))

    assert errors == [], f"Concurrency raised unexpected exceptions: {errors}"
    state = repo.get_bootstrap_state()
    assert len(state["users"]) == 12


# ============================================================================
# 4. _PsycopgConnectionPool & Single-Connection Request Scope Invariants
# ============================================================================
def test_psycopg_pool_invariants_and_single_conn_request_scope(monkeypatch):
    opened_conns: list[_FakeConn] = []

    def fake_connect(*args, **kwargs):
        def _exec(conn, sql, params):
            sl = sql.lower()
            if "select 1" in sl:
                return {"ok": 1}
            if "from public.p26_users where lower(email)" in sl or "update public.p26_users" in sl:
                return {"id": 1, "email": "tito@test.com", "name": "Tito", "role": "admin", "attendance": "confirmed"}
            return None

        c = _FakeConn(on_execute=_exec)
        opened_conns.append(c)
        return c

    fake_psycopg = _install_fake_psycopg(monkeypatch, fake_connect)

    # 1. Lazy init: constructing PostgresRepository opens ZERO connections
    pg = PostgresRepository("postgresql://fake:fake@localhost:5432/postgres", max_pool_size=2, checkout_timeout=0.5)
    assert len(opened_conns) == 0, "Pool must initialize lazily without connecting at __init__"

    # 2. Release resets autocommit=True and rolls back non-IDLE transactions
    c1, ts1 = pg._pool.acquire()
    c1.autocommit = False
    c1.info.transaction_status = _FakePQStatus.INTRANS
    pg._pool.release(c1, ts1)
    assert c1.rollbacks == 1
    assert c1.autocommit is True

    # 3. Broken/closed connection eviction + single transparent retry on OperationalError (readonly=True only)
    attempts = {"n": 0}

    def flaky_op(conn):
        attempts["n"] += 1
        if attempts["n"] == 1:
            raise fake_psycopg.OperationalError("simulated SSL EOF")
        return "recovered"

    res = pg._run_db(flaky_op, autocommit=True, readonly=True)
    assert res == "recovered"
    assert attempts["n"] == 2
    assert c1.closed is True, "Broken connection must be closed & evicted before retry"

    # 3b. BUG-3 regression: readonly=False write must NOT retry or double-execute if commit() raises OperationalError
    write_attempts = {"n": 0}

    class _FailCommitConn(_FakeConn):
        def commit(self) -> None:
            raise fake_psycopg.OperationalError("commit lost connection")

    fail_conn = _FailCommitConn()
    monkeypatch.setattr(pg._pool, "acquire", lambda: (fail_conn, 0.0))

    def non_idempotent_write(conn):
        write_attempts["n"] += 1
        conn.info.transaction_status = _FakePQStatus.INTRANS
        return {"id": 999}

    with pytest.raises(fake_psycopg.OperationalError):
        pg._run_db(non_idempotent_write, autocommit=False, readonly=False)
    assert write_attempts["n"] == 1, f"Write must NEVER retry after OperationalError during commit (ran {write_attempts['n']} times)"

    monkeypatch.undo()
    pg2_temp = PostgresRepository("postgresql://fake:fake@localhost:5432/postgres", max_pool_size=2, checkout_timeout=0.5)
    _install_fake_psycopg(monkeypatch, fake_connect)

    # 4. Checkout timeout raises OperationalError when max_size=2 is exhausted
    held1 = pg2_temp._pool.acquire()
    held2 = pg2_temp._pool.acquire()
    with pytest.raises(fake_psycopg.OperationalError):
        pg2_temp._pool.acquire()

    # 4b. Pool checkout timeout / OperationalError inside FastAPI route returns HTTP 503 (not 500)
    app_timeout = create_app(
        repo=pg2_temp,
        settings=Settings(supabase_jwt_secret=TEST_JWT_SECRET, storage_backend="postgres"),
    )
    with TestClient(app_timeout) as tc_to:
        resp_503 = tc_to.get("/api/bootstrap", headers=_auth("tito@test.com"))
        assert resp_503.status_code == 503, f"Pool exhaustion must return 503, got {resp_503.status_code}"

    pg2_temp._pool.release(*held1)
    pg2_temp._pool.release(*held2)
    pg2_temp.close()

    # 5. Single-connection reuse across require_auth -> mutation -> log_audit via FastAPI middleware
    pg.close()
    pg2 = PostgresRepository("postgresql://fake:fake@localhost:5432/postgres", max_pool_size=3, checkout_timeout=0.5)
    opened_before_req = len(opened_conns)
    app = create_app(
        repo=pg2,
        settings=Settings(supabase_jwt_secret=TEST_JWT_SECRET, storage_backend="postgres"),
    )
    with TestClient(app) as tc:
        r = tc.patch("/api/group/attendance", json={"attendance": "confirmed"}, headers=_auth("tito@test.com"))
        assert r.status_code == 200
        opened_during_req = len(opened_conns) - opened_before_req
        assert opened_during_req == 1, f"Expected 1 pooled conn borrowed per request across auth+action+audit, opened {opened_during_req}"

    # 6. Shutdown close() closed idle connections and rejects subsequent acquire()
    assert all(c.closed for c in opened_conns[opened_before_req:])
    with pytest.raises(RuntimeError):
        pg2._pool.acquire()


def test_expense_validation_and_newest_first_sort_parity():
    rate_limiter.reset()
    repo = MemoryRepository()
    repo.seed_user("tito@test.com", "Tito", role="admin", attendance="confirmed")
    client = TestClient(create_app(repo=repo, settings=Settings(supabase_jwt_secret=TEST_JWT_SECRET, storage_backend="memory")))

    # BUG-4 regression: sub-cent amount_mxn=0.001 rejected with HTTP 422
    bad = client.post(
        "/api/expenses",
        json={"title": "Micro gasto", "amount_mxn": 0.001, "expense_type": "community"},
        headers=_auth("tito@test.com"),
    )
    assert bad.status_code == 422

    # Valid expenses ordered newest-first in bootstrap (matching Postgres ORDER BY created_at DESC)
    e1 = client.post("/api/expenses", json={"title": "Primero", "amount_mxn": 100}, headers=_auth("tito@test.com"))
    e2 = client.post("/api/expenses", json={"title": "Segundo", "amount_mxn": 200}, headers=_auth("tito@test.com"))
    assert e1.status_code == 201 and e2.status_code == 201
    boot = client.get("/api/bootstrap", headers=_auth("tito@test.com")).json()
    assert [e["title"] for e in boot["expenses"]] == ["Segundo", "Primero"]


def test_postgres_get_bootstrap_state_without_settings_table(monkeypatch):
    """Regresión: PostgresRepository.get_bootstrap_state no debe lanzar NameError ni fallar si p26_settings no existe."""
    class _FakeCur:
        def __init__(self):
            self._last_sql = ""

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def execute(self, sql, params=None):
            self._last_sql = str(sql)
            if "p26_settings" in self._last_sql:
                raise RuntimeError("relation public.p26_settings does not exist")

        def fetchone(self):
            if "json_build_object" in self._last_sql:
                return {
                    "state": {
                        "users": [{"id": 1, "email": "tito@test.com", "name": "Tito", "role": "admin", "attendance": "confirmed"}],
                        "activities": [],
                        "activity_votes": [],
                        "supplies": [],
                        "supply_claims": [],
                        "cars": [],
                        "car_passengers": [],
                        "expenses": [],
                        "contest_submissions": [],
                        "contest_votes": [],
                    }
                }
            return None

    import psycopg as _psycopg_mod

    class _FakeConn:
        def __init__(self):
            self.closed = False
            self.autocommit = True
            self.info = type("_Info", (), {"transaction_status": _psycopg_mod.pq.TransactionStatus.IDLE})()

        def cursor(self):
            return _FakeCur()

        def rollback(self):
            pass

        def close(self):
            self.closed = True

    monkeypatch.setattr(_psycopg_mod, "connect", lambda *a, **kw: _FakeConn())
    pg = PostgresRepository("postgresql://fake:fake@localhost:5432/postgres", max_pool_size=2, checkout_timeout=0.5)
    try:
        state = pg.get_bootstrap_state()
        assert len(state["users"]) == 1
        assert "event_config" in state
        assert state["event_config"]["voting_override"] == "auto"
    finally:
        pg.close()
