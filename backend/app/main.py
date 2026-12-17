"""API principal FastAPI para Pusio.26 con JWT + RBAC dinámico + Rate Limit + Gemini + Splitwise."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

try:
    import psycopg
except ImportError:  # pragma: no cover
    psycopg = None  # type: ignore[assignment]

from .config import RESTRICTED_VOTER_MESSAGE, Settings, get_settings
from .models import (
    AdminChangeRoleRequest,
    AdminUpdateEventConfigRequest,
    ContestSubmissionRequest,
    ContestVoteRequest,
    CreateActivityRequest,
    CreateBoardGameRequest,
    CreateExpenseRequest,
    CreateSupplyRequest,
    MarkSuperBoughtRequest,
    ScanReceiptRequest,
    SuggestSuppliesRequest,
    UpdateActivityScheduleRequest,
    UpdateActivityStatusRequest,
    UpdateAttendanceRequest,
    UpdateRobotRequest,
    UpdateSupplyRequest,
    UpsertCarRequest,
    VoteActivityRequest,
)
from .security import AuthenticatedUser, build_auth_dependencies
from .services.gemini_receipt import scan_receipt_with_gemini
from .services.gemini_supplies import suggest_supplies_with_gemini
from .services.splitwise import compute_settlement_and_equity
from .storage import MemoryRepository, PostgresRepository

load_dotenv(Path(__file__).resolve().parent.parent / ".env", override=True)


class _RepoScopeMiddleware:
    """Middleware ASGI ligero para reutilizar 1 conexión DB por petición HTTP."""

    def __init__(self, app, get_repo) -> None:
        self.app = app
        self.get_repo = get_repo

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        repo = self.get_repo()
        scope_cm = repo.request_scope() if hasattr(repo, "request_scope") else None
        if scope_cm is None:
            await self.app(scope, receive, send)
            return
        with scope_cm:
            await self.app(scope, receive, send)


def create_app(repo=None, settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    if repo is None:
        if cfg.storage_backend == "postgres":
            repo = PostgresRepository(cfg.database_url)
        else:
            local_state = Path(__file__).resolve().parent.parent / ".local_state.json"
            repo = MemoryRepository(state_file=str(local_state))
            if not repo.load_persisted_state():
                repo.seed_from_snapshot_file(
                    "/home/titorvc/Posada_Chelem_2026/data/backups/supabase_live_20261208_053531.json"
                )

    @asynccontextmanager
    async def lifespan(fastapi_app: FastAPI):
        yield
        current_repo = getattr(fastapi_app.state, "repo", None)
        if current_repo is not None and hasattr(current_repo, "close"):
            current_repo.close()

    app = FastAPI(
        title="Pusio.26 API",
        version="2.0.0",
        description="Backend atómico en FastAPI para Pusio.26 con JWT de Supabase, RBAC dinámico, Splitwise y Gemini.",
        lifespan=lifespan,
    )
    app.state.repo = repo
    app.state.settings = cfg

    def _get_repo():
        return app.state.repo

    app.add_middleware(_RepoScopeMiddleware, get_repo=_get_repo)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def _get_settings():
        return app.state.settings

    app.dependency_overrides[get_settings] = _get_settings
    require_auth, require_member_or_admin, require_admin, enforce_vote_rate_limit = build_auth_dependencies(_get_repo)

    def _assert_voting_open(user: AuthenticatedUser) -> None:
        if user.role == "admin":
            return
        cfg_state = _get_repo().get_event_config()
        if not cfg_state.get("is_voting_open", True):
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail="Las votaciones cerraron. El plan ya quedó definido para ir al súper.",
            )

    if psycopg is not None:
        async def _handle_db_unavailable(_request: Request, _exc: Exception) -> JSONResponse:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={"detail": "Base de datos temporalmente no disponible"},
            )

        app.add_exception_handler(psycopg.OperationalError, _handle_db_unavailable)
        app.add_exception_handler(psycopg.InterfaceError, _handle_db_unavailable)

    @app.get("/api/health")
    def health():
        try:
            db_ok = bool(_get_repo().ping())
        except Exception as exc:
            print(f"[HEALTH_503] {type(exc).__name__}: {exc}", flush=True)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"DB no disponible: {exc}",
            ) from exc
        if not db_ok:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="DB ping falló",
            )
        return {"status": "ok", "service": "pusio26-api", "storage": cfg.storage_backend, "db_ok": True}

    @app.get("/api/bootstrap")
    def bootstrap(user: AuthenticatedUser = Depends(require_auth)):
        state = _get_repo().get_bootstrap_state()
        settlement = compute_settlement_and_equity(state["users"], state["expenses"], state["supplies"], state["activities"])
        return {
            "me": {
                "email": user.email,
                "name": user.name,
                "role": user.role,
                "restricted_message": RESTRICTED_VOTER_MESSAGE if user.role == "restricted_voter" else "",
            },
            **state,
            "settlement": settlement,
        }

    # --- Actividades (Plan) ---
    @app.post("/api/activities/suggest-supplies")
    def suggest_supplies(
        body: SuggestSuppliesRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        source, items, reason = suggest_supplies_with_gemini(body.title, body.category, body.guest_count, _get_settings())
        return {"source": source, "items": items, "reason": reason}

    @app.post("/api/activities", status_code=status.HTTP_201_CREATED)
    def create_activity(
        body: CreateActivityRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        created = _get_repo().create_activity(user.email, body.model_dump())
        _get_repo().log_audit(user.email, user.role, "create_activity", "activity", created["id"], True, {"title": body.title})
        return created

    @app.post("/api/activities/{activity_id}/vote")
    def vote_activity(
        activity_id: int,
        body: VoteActivityRequest,
        user: AuthenticatedUser = Depends(enforce_vote_rate_limit),
    ):
        _assert_voting_open(user)
        repo_inst = _get_repo()
        updated = repo_inst.vote_activity(activity_id, user.email, body.vote_type)
        # Auto-confirmar asistencia para miembros que aún estaban en pending/seen
        if user.role == "member":
            u_row = repo_inst.get_user_by_email(user.email)
            if u_row and u_row.get("attendance") in ("pending", "seen"):
                repo_inst.update_attendance(user.email, "confirmed")
        repo_inst.log_audit(user.email, user.role, "vote_activity", "activity", activity_id, True, {"vote": body.vote_type})
        return updated

    @app.post("/api/activities/{activity_id}/responsible")
    def toggle_activity_responsible(
        activity_id: int,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        updated = _get_repo().toggle_activity_responsible(activity_id, user.email)
        _get_repo().log_audit(user.email, user.role, "toggle_responsible", "activity", activity_id, True)
        return updated

    @app.patch("/api/activities/{activity_id}/status")
    def update_activity_status(
        activity_id: int,
        body: UpdateActivityStatusRequest,
        user: AuthenticatedUser = Depends(require_admin),
    ):
        updated = _get_repo().set_activity_status(activity_id, body.decision_status)
        _get_repo().log_audit(user.email, user.role, "set_activity_status", "activity", activity_id, True, {"status": body.decision_status})
        return updated

    @app.patch("/api/activities/{activity_id}/schedule")
    def update_activity_schedule(
        activity_id: int,
        body: UpdateActivityScheduleRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        updated = _get_repo().update_activity_schedule(
            activity_id,
            body.stage,
            body.approx_time,
            body.sort_order,
            actor_email=user.email,
            is_admin=(user.role == "admin"),
        )
        _get_repo().log_audit(user.email, user.role, "update_schedule", "activity", activity_id, True, body.model_dump(exclude_none=True))
        return updated

    @app.delete("/api/activities/{activity_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_activity(
        activity_id: int,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _get_repo().delete_activity(activity_id, user.email, is_admin=(user.role == "admin"))
        _get_repo().log_audit(user.email, user.role, "delete_activity", "activity", activity_id, True)

    # --- Insumos (Qué llevar) ---
    @app.post("/api/supplies", status_code=status.HTTP_201_CREATED)
    def create_supply(
        body: CreateSupplyRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        created = _get_repo().create_supply(user.email, body.model_dump())
        _get_repo().log_audit(user.email, user.role, "create_supply", "supply", created["id"], True, {"name": body.name})
        return created

    @app.post("/api/supplies/{supply_id}/claim")
    def toggle_supply_claim(
        supply_id: int,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        updated = _get_repo().toggle_supply_claim(supply_id, user.email)
        _get_repo().log_audit(user.email, user.role, "toggle_supply_claim", "supply", supply_id, True)
        return updated

    @app.patch("/api/supplies/{supply_id}")
    def update_supply(
        supply_id: int,
        body: UpdateSupplyRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        updated = _get_repo().update_supply(supply_id, body.model_dump(exclude_none=True), user.email, is_admin=(user.role == "admin"))
        _get_repo().log_audit(user.email, user.role, "update_supply", "supply", supply_id, True)
        return updated

    @app.delete("/api/supplies/{supply_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_supply(
        supply_id: int,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _get_repo().delete_supply(supply_id, user.email, is_admin=(user.role == "admin"))
        _get_repo().log_audit(user.email, user.role, "delete_supply", "supply", supply_id, True)

    # --- Edición especial: Juegos de Mesa ---
    @app.post("/api/activities/{activity_id}/boardgames", status_code=status.HTTP_201_CREATED)
    def add_board_game(
        activity_id: int,
        body: CreateBoardGameRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        updated = _get_repo().add_board_game(activity_id, user.email, user.name, body.name, body.bring_it)
        _get_repo().log_audit(user.email, user.role, "add_board_game", "activity", activity_id, True, {"name": body.name})
        return updated

    @app.post("/api/activities/{activity_id}/boardgames/{game_id}/vote")
    def toggle_board_game_vote(
        activity_id: int,
        game_id: str,
        user: AuthenticatedUser = Depends(enforce_vote_rate_limit),
    ):
        _assert_voting_open(user)
        updated = _get_repo().toggle_board_game_vote(activity_id, game_id, user.email)
        _get_repo().log_audit(user.email, user.role, "vote_board_game", "board_game", game_id, True)
        return updated

    @app.post("/api/activities/{activity_id}/boardgames/{game_id}/owner")
    def toggle_board_game_owner(
        activity_id: int,
        game_id: str,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        updated = _get_repo().toggle_board_game_owner(activity_id, game_id, user.email, user.name)
        _get_repo().log_audit(user.email, user.role, "toggle_board_game_owner", "board_game", game_id, True)
        return updated

    @app.delete("/api/activities/{activity_id}/boardgames/{game_id}")
    def delete_board_game(
        activity_id: int,
        game_id: str,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        updated = _get_repo().delete_board_game(activity_id, game_id, user.email, is_admin=(user.role == "admin"))
        _get_repo().log_audit(user.email, user.role, "delete_board_game", "board_game", game_id, True)
        return updated

    # --- Logística: Coches & Gastos ---
    @app.put("/api/cars")
    def upsert_car(
        body: UpsertCarRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        car = _get_repo().upsert_car(user.email, user.name, body.model_dump())
        _get_repo().log_audit(user.email, user.role, "upsert_car", "car", car["id"], True, body.model_dump())
        return car

    @app.post("/api/cars/{car_id}/passengers")
    def toggle_car_passenger(
        car_id: int,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        car = _get_repo().toggle_car_passenger(car_id, user.email)
        _get_repo().log_audit(user.email, user.role, "toggle_car_passenger", "car", car_id, True)
        return car

    @app.delete("/api/cars/my-seat")
    def leave_my_car_seat(
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        res = _get_repo().leave_car_passenger(user.email)
        _get_repo().log_audit(user.email, user.role, "leave_car_seat", "car", res.get("left_car_id") or "", True)
        return res

    @app.post("/api/expenses", status_code=status.HTTP_201_CREATED)
    def create_expense(
        body: CreateExpenseRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        exp = _get_repo().create_expense(user.email, body.model_dump())
        _get_repo().log_audit(user.email, user.role, "create_expense", "expense", exp["id"], True, {"amount": body.amount_mxn})
        return exp

    @app.delete("/api/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_expense(
        expense_id: int,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _get_repo().delete_expense(expense_id, user.email, is_admin=(user.role == "admin"))
        _get_repo().log_audit(user.email, user.role, "delete_expense", "expense", expense_id, True)

    @app.get("/api/expenses/settlement")
    def get_settlement(user: AuthenticatedUser = Depends(require_auth)):
        state = _get_repo().get_bootstrap_state()
        return compute_settlement_and_equity(state["users"], state["expenses"], state["supplies"], state["activities"])

    @app.post("/api/expenses/scan-receipt")
    def scan_receipt(
        body: ScanReceiptRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        state = _get_repo().get_bootstrap_state()
        supplies_catalog = [
            {"id": s["id"], "name": s["name"]}
            for s in state.get("supplies", [])
            if not s.get("is_non_edible")
        ]
        result = scan_receipt_with_gemini(
            body.image_base64,
            body.mime_type,
            supplies_catalog,
            _get_settings(),
        )
        _get_repo().log_audit(
            user.email,
            user.role,
            "scan_receipt",
            "expense",
            result.get("store", ""),
            True,
            {"source": result.get("source"), "matched": len(result.get("matched_supply_ids") or [])},
        )
        return result

    @app.post("/api/super/mark-bought")
    def mark_super_bought(
        body: MarkSuperBoughtRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        repo_inst = _get_repo()
        current = set(repo_inst.get_event_config().get("super_checked_ids") or [])
        if body.bought:
            current.update(int(x) for x in body.supply_ids)
        else:
            current.difference_update(int(x) for x in body.supply_ids)
        updated = repo_inst.update_event_config({"super_checked_ids": sorted(current)})
        repo_inst.log_audit(
            user.email,
            user.role,
            "mark_super_bought",
            "super",
            ",".join(str(x) for x in body.supply_ids[:10]),
            True,
            {"bought": body.bought, "count": len(body.supply_ids)},
        )
        return updated

    # --- El Grupo & Concurso Pus.io ---
    @app.patch("/api/group/attendance")
    def update_attendance(
        body: UpdateAttendanceRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        updated = _get_repo().update_attendance(user.email, body.attendance)
        _get_repo().log_audit(user.email, user.role, "update_attendance", "user", user.email, True, {"attendance": body.attendance})
        return updated

    @app.patch("/api/group/robot")
    def update_robot(
        body: UpdateRobotRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        updated = _get_repo().update_robot(user.email, body.robot_config, body.custom_title, body.aura_color)
        changed = [
            k
            for k, v in (
                ("avatar", body.robot_config is not None),
                ("custom_title", body.custom_title is not None),
                ("aura_color", body.aura_color is not None),
            )
            if v
        ]
        _get_repo().log_audit(user.email, user.role, "update_robot", "user", user.email, True, {"fields": changed})
        return updated

    @app.put("/api/contest/submissions")
    def upsert_contest_submission(
        body: ContestSubmissionRequest,
        user: AuthenticatedUser = Depends(require_member_or_admin),
    ):
        _assert_voting_open(user)
        sub = _get_repo().upsert_contest_submission(user.email, body.name, body.robot_config)
        _get_repo().log_audit(user.email, user.role, "upsert_contest_submission", "contest", sub["id"], True)
        return sub

    @app.post("/api/contest/vote")
    def vote_contest(
        body: ContestVoteRequest,
        user: AuthenticatedUser = Depends(enforce_vote_rate_limit),
    ):
        _assert_voting_open(user)
        sub = _get_repo().vote_contest(user.email, body.submission_id)
        _get_repo().log_audit(user.email, user.role, "vote_contest", "contest", body.submission_id, True)
        return sub

    # --- Configuración del evento (Cierre votaciones, fecha Posada, checklist súper) ---
    @app.patch("/api/admin/event-config")
    def admin_update_event_config(
        body: AdminUpdateEventConfigRequest,
        user: AuthenticatedUser = Depends(require_admin),
    ):
        updated = _get_repo().update_event_config(body.model_dump(exclude_none=True))
        _get_repo().log_audit(
            user.email,
            user.role,
            "admin_update_event_config",
            "event_config",
            "global",
            True,
            body.model_dump(exclude_none=True),
        )
        return updated

    # --- Panel Admin (1 clic para cambiar rol de restricted_voter -> member) ---
    @app.patch("/api/admin/users/{target_email}/role")
    def admin_change_user_role(
        target_email: str,
        body: AdminChangeRoleRequest,
        user: AuthenticatedUser = Depends(require_admin),
    ):
        updated = _get_repo().set_user_role(target_email, body.role)
        _get_repo().log_audit(
            user.email,
            user.role,
            "admin_change_user_role",
            "user",
            target_email.lower(),
            True,
            {"new_role": body.role, "reason": body.reason},
        )
        return updated

    @app.get("/api/admin/audit-log")
    def admin_audit_log(limit: int = 100, user: AuthenticatedUser = Depends(require_admin)):
        return {"entries": _get_repo().list_audit_log(limit=max(1, min(500, limit)))}

    return app


app = create_app()
