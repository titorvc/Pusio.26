"""Suite pytest de seguridad RBAC, flujo de restricted_voter (Andrés Ayora), quórum, Splitwise y Gemini."""

from __future__ import annotations

import jwt
import pytest
from fastapi.testclient import TestClient

from app.config import RESTRICTED_VOTER_MESSAGE, Settings
from app.main import create_app
from app.security import rate_limiter
from app.storage import MemoryRepository

TEST_JWT_SECRET = "pusio26-test-secret-key-32-chars-min!"


def make_token(email: str) -> str:
    return jwt.encode({"sub": f"uid-{email}", "email": email}, TEST_JWT_SECRET, algorithm="HS256")


def auth_headers(email: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(email)}"}


@pytest.fixture()
def client():
    rate_limiter.reset()
    repo = MemoryRepository()
    repo.seed_user("titorvc08@gmail.com", "Tito", role="admin", attendance="confirmed")
    repo.seed_user("alejandroaltamiranopuc@gmail.com", "Alex", role="member", attendance="confirmed")
    repo.seed_user("mendoza.lpinzon@gmail.com", "Luis", role="member", attendance="confirmed")
    repo.seed_user("joserikb@gmail.com", "Joserik", role="member", attendance="confirmed")
    repo.seed_user("ayorasuasteandresmiguel@gmail.com", "Andres Migu", role="restricted_voter", attendance="pending")
    settings = Settings(
        supabase_jwt_secret=TEST_JWT_SECRET,
        storage_backend="memory",
        gemini_api_key="",
        restricted_vote_limit_per_min=10,
    )
    app = create_app(repo=repo, settings=settings)
    return TestClient(app)


def test_anonymous_has_zero_interactivity(client: TestClient):
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/bootstrap").status_code == 401
    assert client.post("/api/activities", json={"title": "Hack"}).status_code == 401
    assert client.post("/api/activities/101/vote", json={"vote_type": "up"}).status_code == 401


def test_non_whitelisted_email_is_rejected(client: TestClient):
    res = client.get("/api/bootstrap", headers=auth_headers("intruso@evil.com"))
    assert res.status_code == 403


def test_restricted_voter_can_only_view_and_vote_and_gets_explicit_message(client: TestClient):
    andres = auth_headers("ayorasuasteandresmiguel@gmail.com")
    alex = auth_headers("alejandroaltamiranopuc@gmail.com")

    # Alex crea una actividad y un insumo y un coche
    act = client.post("/api/activities", json={"title": "Carne asada", "category": "Comida y Bebida"}, headers=alex).json()
    sup = client.post("/api/supplies", json={"name": "Hielo", "target_qty": 2}, headers=alex).json()
    car = client.put("/api/cars", json={"seats": 4, "departure_zone": "Altabrisa"}, headers=alex).json()

    # Andrés SÍ puede ver bootstrap y recibe su mensaje de modo restringido
    boot = client.get("/api/bootstrap", headers=andres)
    assert boot.status_code == 200
    assert boot.json()["me"]["role"] == "restricted_voter"
    assert "disculpa sincera" in boot.json()["me"]["restricted_message"]

    # Andrés SÍ puede votar (+/-)
    v_res = client.post(f"/api/activities/{act['id']}/vote", json={"vote_type": "up"}, headers=andres)
    assert v_res.status_code == 200
    assert "ayorasuasteandresmiguel@gmail.com" in v_res.json()["votes"]

    # Andrés recibe HTTP 403 con el mensaje explícito en TODA acción de escritura/edición
    blocked_calls = [
        client.post("/api/activities", json={"title": "Spam"}, headers=andres),
        client.patch(f"/api/activities/{act['id']}/status", json={"decision_status": "cancelled"}, headers=andres),
        client.patch(f"/api/activities/{act['id']}/schedule", json={"stage": "stage3"}, headers=andres),
        client.delete(f"/api/activities/{act['id']}", headers=andres),
        client.post("/api/supplies", json={"name": "Carbón"}, headers=andres),
        client.post(f"/api/supplies/{sup['id']}/claim", headers=andres),
        client.put("/api/cars", json={"seats": 4}, headers=andres),
        client.post(f"/api/cars/{car['id']}/passengers", headers=andres),
        client.post("/api/expenses", json={"title": "Algo", "amount_mxn": 100}, headers=andres),
        client.patch("/api/group/attendance", json={"attendance": "confirmed"}, headers=andres),
        client.patch("/api/group/robot", json={"robot_config": {"face": "round01"}}, headers=andres),
        client.put("/api/contest/submissions", json={"name": "Bot", "robot_config": {}}, headers=andres),
    ]
    for resp in blocked_calls:
        assert resp.status_code == 403
        assert resp.json()["detail"] == RESTRICTED_VOTER_MESSAGE

    # Verificar que los intentos bloqueados quedaron en audit_log (visible solo para Admin)
    tito = auth_headers("titorvc08@gmail.com")
    audit = client.get("/api/admin/audit-log", headers=tito)
    assert audit.status_code == 200
    blocked_entries = [e for e in audit.json()["entries"] if not e["allowed"] and e["actor_email"] == "ayorasuasteandresmiguel@gmail.com"]
    assert len(blocked_entries) >= len(blocked_calls)


def test_restricted_voter_rate_limit_and_admin_one_click_unlock(client: TestClient):
    andres = auth_headers("ayorasuasteandresmiguel@gmail.com")
    tito = auth_headers("titorvc08@gmail.com")
    alex = auth_headers("alejandroaltamiranopuc@gmail.com")

    act = client.post("/api/activities", json={"title": "Torneo Smash"}, headers=alex).json()

    # 10 votos pasan, el #11 dispara HTTP 429
    for _ in range(10):
        assert client.post(f"/api/activities/{act['id']}/vote", json={"vote_type": "up"}, headers=andres).status_code == 200
    assert client.post(f"/api/activities/{act['id']}/vote", json={"vote_type": "up"}, headers=andres).status_code == 429

    # Admin cambia a Andrés a 'member' en 1 clic tras disculpa y reparación
    unlock = client.patch(
        "/api/admin/users/ayorasuasteandresmiguel@gmail.com/role",
        json={"role": "member", "reason": "Disculpa sincera y reparación completada"},
        headers=tito,
    )
    assert unlock.status_code == 200
    assert unlock.json()["role"] == "member"

    # Ahora Andrés ya puede proponer normalmente
    prop = client.post("/api/activities", json={"title": "Fogata nocturna"}, headers=andres)
    assert prop.status_code == 201


def test_member_delete_protection_and_admin_discard_and_quorum(client: TestClient):
    alex = auth_headers("alejandroaltamiranopuc@gmail.com")
    luis = auth_headers("mendoza.lpinzon@gmail.com")
    joserik = auth_headers("joserikb@gmail.com")
    tito = auth_headers("titorvc08@gmail.com")

    # Alex crea una idea y sin votos de terceros SÍ puede borrarla
    own = client.post("/api/activities", json={"title": "Idea temporal"}, headers=alex).json()
    assert client.delete(f"/api/activities/{own['id']}", headers=alex).status_code == 204

    # Alex crea otra idea y Luis vota en ella -> Alex ya NO puede borrarla, ni descartarla
    voted = client.post("/api/activities", json={"title": "Hamburguesas"}, headers=alex).json()
    client.post(f"/api/activities/{voted['id']}/vote", json={"vote_type": "up"}, headers=luis)
    assert client.delete(f"/api/activities/{voted['id']}", headers=alex).status_code == 403
    assert client.patch(f"/api/activities/{voted['id']}/status", json={"decision_status": "cancelled"}, headers=alex).status_code == 403

    # Con 4 votos sigue en propuesta en nivel dorado; con 5 votos netos se promueve automáticamente a 'confirmed'
    andres = auth_headers("ayorasuasteandresmiguel@gmail.com")
    client.post(f"/api/activities/{voted['id']}/vote", json={"vote_type": "up"}, headers=joserik)
    four_votes = client.post(f"/api/activities/{voted['id']}/vote", json={"vote_type": "up"}, headers=tito).json()
    assert four_votes["decision_status"] == "proposed"
    assert four_votes["chromatic_tier"] == "gold"

    promoted = client.post(f"/api/activities/{voted['id']}/vote", json={"vote_type": "up"}, headers=andres).json()
    assert promoted["decision_status"] == "confirmed"
    assert promoted["progress_phase"] == "supplies"
    assert promoted["chromatic_tier"] == "ruby"

    # Admin puede "Desconfirmar" sin perder votos ni insumos y sin re-confirmarse sola
    unconf = client.patch(f"/api/activities/{voted['id']}/status", json={"decision_status": "proposed"}, headers=tito)
    assert unconf.status_code == 200
    assert unconf.json()["decision_status"] == "proposed"
    assert unconf.json()["auto_confirm_locked"] is True
    assert len(unconf.json()["votes"]) == 5

    # Reacomodar horario: solo Admin o creador (Alex) puede; Luis recibe 403
    assert client.patch(f"/api/activities/{voted['id']}/schedule", json={"stage": "stage1"}, headers=luis).status_code == 403
    assert client.patch(f"/api/activities/{voted['id']}/schedule", json={"stage": "stage1"}, headers=alex).status_code == 200
    assert client.patch(f"/api/activities/{voted['id']}/schedule", json={"stage": "stage3"}, headers=tito).status_code == 200

    # Solo Admin puede descartar
    disc = client.patch(f"/api/activities/{voted['id']}/status", json={"decision_status": "cancelled"}, headers=tito)
    assert disc.status_code == 200
    assert disc.json()["decision_status"] == "cancelled"


def test_contest_anti_self_vote_splitwise_and_gemini_fallback(client: TestClient):
    alex = auth_headers("alejandroaltamiranopuc@gmail.com")
    luis = auth_headers("mendoza.lpinzon@gmail.com")

    # Sugeridor de insumos (fallback sin GEMINI_API_KEY)
    sug = client.post("/api/activities/suggest-supplies", json={"title": "Tacos al pastor", "category": "Comida y Bebida"}, headers=alex)
    assert sug.status_code == 200
    assert sug.json()["source"] == "fallback"
    assert len(sug.json()["items"]) >= 3

    # Concurso Pus.io: no auto-voto
    sub = client.put("/api/contest/submissions", json={"name": "BotAlex", "robot_config": {"face": "round01"}}, headers=alex).json()
    assert client.post("/api/contest/vote", json={"submission_id": sub["id"]}, headers=alex).status_code == 400
    assert client.post("/api/contest/vote", json={"submission_id": sub["id"]}, headers=luis).status_code == 200

    # Splitwise: Alex paga $500 comunitarios entre 5 activos -> $100 c/u
    client.post("/api/expenses", json={"title": "Carne y carbón", "amount_mxn": 500, "expense_type": "community"}, headers=alex)
    st = client.get("/api/expenses/settlement", headers=alex).json()
    assert st["total_community_real_mxn"] == 500.0
    assert st["real_per_person_mxn"] == 100.0
    assert len(st["transfers"]) == 4
    assert all(t["to_email"] == "alejandroaltamiranopuc@gmail.com" and t["amount_mxn"] == 100.0 for t in st["transfers"])


def test_robot_partial_update_preserves_avatar_and_disk_persistence(tmp_path):
    state_file = tmp_path / "state.json"
    repo = MemoryRepository(state_file=str(state_file))
    repo.seed_user("titorvc08@gmail.com", "Tito", role="admin", attendance="confirmed")
    settings = Settings(supabase_jwt_secret=TEST_JWT_SECRET, storage_backend="memory")
    c1 = TestClient(create_app(repo=repo, settings=settings))
    tito = auth_headers("titorvc08@gmail.com")

    custom_bot = {"face": {"shape": "hex", "pri": "#E11D48", "sec": "#991B1B"}, "eyes": {"shape": "eva", "pri": "#38BDF8", "sec": "#1E293B"}}
    assert c1.patch("/api/group/robot", json={"robot_config": custom_bot}, headers=tito).status_code == 200
    # Cambiar solo título y solo aura_color NO debe sobrescribir robot_config
    assert c1.patch("/api/group/robot", json={"custom_title": "Mente Maestra"}, headers=tito).status_code == 200
    assert c1.patch("/api/group/robot", json={"aura_color": "#D97706"}, headers=tito).status_code == 200

    # Reiniciar servidor desde cero cargando desde disco
    repo2 = MemoryRepository(state_file=str(state_file))
    assert repo2.load_persisted_state() is True
    c2 = TestClient(create_app(repo=repo2, settings=settings))
    boot = c2.get("/api/bootstrap", headers=tito).json()
    me_row = next(u for u in boot["users"] if u["email"] == "titorvc08@gmail.com")
    assert me_row["robot_config"] == custom_bot
    assert me_row["custom_title"] == "Mente Maestra"
    assert me_row["aura_color"] == "#D97706"


def test_boardgames_hub_and_supply_edit_delete_rbac(client: TestClient):
    alex = auth_headers("alejandroaltamiranopuc@gmail.com")
    luis = auth_headers("mendoza.lpinzon@gmail.com")
    tito = auth_headers("titorvc08@gmail.com")

    act = client.post("/api/activities", json={"title": "Juegos de Mesa"}, headers=alex).json()
    sup = client.post("/api/supplies", json={"activity_id": act["id"], "name": "Botana", "qty_hint": "2 bolsas"}, headers=alex).json()

    # Luis no creó el insumo ni la actividad -> 403 al editar/borrar
    assert client.patch(f"/api/supplies/{sup['id']}", json={"name": "Hack"}, headers=luis).status_code == 403
    assert client.delete(f"/api/supplies/{sup['id']}", headers=luis).status_code == 403
    # Alex (creador) sí puede editar; Tito (admin) puede eliminar
    upd = client.patch(f"/api/supplies/{sup['id']}", json={"name": "Botanas", "qty_hint": "4 bolsas"}, headers=alex)
    assert upd.status_code == 200 and upd.json()["name"] == "Botanas"
    assert client.delete(f"/api/supplies/{sup['id']}", headers=tito).status_code == 204

    # Hub Juegos de Mesa: agregar, votar, owner y eliminar protegido
    added = client.post(f"/api/activities/{act['id']}/boardgames", json={"name": "Catan", "bring_it": True}, headers=luis)
    assert added.status_code == 201
    game_id = added.json()["metadata"]["boardGames"][0]["id"]
    voted = client.post(f"/api/activities/{act['id']}/boardgames/{game_id}/vote", headers=alex)
    assert voted.status_code == 200 and len(voted.json()["metadata"]["boardGames"][0]["votes"]) == 2
    assert client.delete(f"/api/activities/{act['id']}/boardgames/{game_id}", headers=alex).status_code == 403
    assert client.delete(f"/api/activities/{act['id']}/boardgames/{game_id}", headers=luis).status_code == 200


def test_event_config_voting_lock_and_car_leave(client: TestClient):
    tito = auth_headers("titorvc08@gmail.com")
    alex = auth_headers("alejandroaltamiranopuc@gmail.com")
    luis = auth_headers("mendoza.lpinzon@gmail.com")

    # Bootstrap incluye event_config
    boot = client.get("/api/bootstrap", headers=tito).json()
    assert "event_config" in boot
    assert boot["event_config"]["voting_override"] == "auto"

    # Invitado no puede cambiar event_config
    assert client.patch("/api/admin/event-config", json={"voting_override": "closed"}, headers=alex).status_code == 403

    # Crear actividad y coche mientras está abierto
    act = client.post("/api/activities", json={"title": "Fogata"}, headers=tito).json()
    car = client.put("/api/cars", json={"seats": 3, "departure_zone": "Norte"}, headers=alex).json()
    assert client.post(f"/api/cars/{car['id']}/passengers", headers=luis).status_code == 200

    # Liberar asiento para "Llego por mi cuenta"
    left = client.delete("/api/cars/my-seat", headers=luis)
    assert left.status_code == 200
    assert left.json()["left_car_id"] == car["id"]

    # Admin cierra votaciones y marca items del súper
    closed = client.patch(
        "/api/admin/event-config",
        json={"voting_override": "closed", "super_checked_ids": [101, 102]},
        headers=tito,
    )
    assert closed.status_code == 200
    assert closed.json()["is_voting_open"] is False
    assert closed.json()["super_checked_ids"] == [101, 102]

    # Invitado recibe 423 al intentar votar o tomar coche
    assert client.post(f"/api/activities/{act['id']}/vote", json={"vote_type": "up"}, headers=alex).status_code == 423
    assert client.post(f"/api/cars/{car['id']}/passengers", headers=luis).status_code == 423

    # Invitado SÍ puede personalizar su muñequito/color aunque esté cerrada la votación
    assert client.patch("/api/group/robot", json={"aura_color": "#2563EB"}, headers=alex).status_code == 200

    # Admin sigue pudiendo votar y reabrir
    assert client.post(f"/api/activities/{act['id']}/vote", json={"vote_type": "up"}, headers=tito).status_code == 200
    reopened = client.patch("/api/admin/event-config", json={"voting_override": "open"}, headers=tito)
    assert reopened.status_code == 200 and reopened.json()["is_voting_open"] is True
    assert client.post(f"/api/activities/{act['id']}/vote", json={"vote_type": "up"}, headers=alex).status_code == 200


def test_member_can_mark_super_bought_and_scan_receipt_while_restricted_blocked(client: TestClient):
    alex = auth_headers("alejandroaltamiranopuc@gmail.com")
    andres = auth_headers("ayorasuasteandresmiguel@gmail.com")

    # Restricted voter queda bloqueado (403)
    assert client.post("/api/super/mark-bought", json={"supply_ids": [101], "bought": True}, headers=andres).status_code == 403
    assert client.post("/api/expenses/scan-receipt", json={"image_base64": "a" * 30}, headers=andres).status_code == 403

    # Miembro normal sí puede marcar artículos comprados y escanear ticket (fallback sin API key)
    marked = client.post("/api/super/mark-bought", json={"supply_ids": [101, 102], "bought": True}, headers=alex)
    assert marked.status_code == 200
    assert 101 in marked.json()["super_checked_ids"] and 102 in marked.json()["super_checked_ids"]

    unmarked = client.post("/api/super/mark-bought", json={"supply_ids": [101], "bought": False}, headers=alex)
    assert unmarked.status_code == 200
    assert 101 not in unmarked.json()["super_checked_ids"] and 102 in unmarked.json()["super_checked_ids"]

    scan = client.post("/api/expenses/scan-receipt", json={"image_base64": "a" * 30, "mime_type": "image/jpeg"}, headers=alex)
    assert scan.status_code == 200
    assert scan.json()["source"] == "fallback"
