"""Capa de persistencia atómica para Pusio.26 (MemoryRepository para pruebas/dev y PostgresRepository para Supabase)."""

from __future__ import annotations

import contextvars
import json
import os
import queue
import threading
import time
import uuid
from contextlib import contextmanager
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, TypeVar

from fastapi import HTTPException, status

from .config import (
    DEFAULT_ADMIN_EMAILS,
    DEFAULT_RESTRICTED_EMAILS,
    FIXED_REJECT_VOTES,
    chromatic_progress_tier,
    compute_quorum_threshold,
    is_non_edible_supply,
    vote_progress_tier,
)

T = TypeVar("T")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


DEFAULT_EVENT_CONFIG: dict[str, Any] = {
    "voting_deadline_iso": "2026-12-17T23:59:59-06:00",
    "event_start_iso": "2026-12-19T10:00:00-06:00",
    "voting_override": "auto",  # "auto" | "open" | "closed"
    "super_checked_ids": [],
}


def normalize_event_config(raw: dict[str, Any] | None) -> dict[str, Any]:
    cfg = dict(DEFAULT_EVENT_CONFIG)
    if isinstance(raw, dict):
        if isinstance(raw.get("voting_deadline_iso"), str) and raw["voting_deadline_iso"].strip():
            cfg["voting_deadline_iso"] = raw["voting_deadline_iso"].strip()
        if isinstance(raw.get("event_start_iso"), str) and raw["event_start_iso"].strip():
            cfg["event_start_iso"] = raw["event_start_iso"].strip()
        if raw.get("voting_override") in ("auto", "open", "closed"):
            cfg["voting_override"] = raw["voting_override"]
        if isinstance(raw.get("super_checked_ids"), list):
            seen: set[int] = set()
            clean_ids: list[int] = []
            for x in raw["super_checked_ids"]:
                try:
                    ix = int(x)
                except (TypeError, ValueError):
                    continue
                if ix not in seen:
                    seen.add(ix)
                    clean_ids.append(ix)
            cfg["super_checked_ids"] = sorted(clean_ids)
    return cfg


def compute_event_status(raw: dict[str, Any] | None) -> dict[str, Any]:
    cfg = normalize_event_config(raw)
    override = cfg["voting_override"]
    now_utc = datetime.now(timezone.utc)
    if override == "open":
        is_open = True
    elif override == "closed":
        is_open = False
    else:
        try:
            deadline = datetime.fromisoformat(cfg["voting_deadline_iso"])
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            is_open = now_utc <= deadline.astimezone(timezone.utc)
        except Exception:
            is_open = True
    return {
        **cfg,
        "is_voting_open": is_open,
        "server_now_iso": now_utc.isoformat(),
    }


def _serialize_supply_row(sup: dict[str, Any], claimers: list[str]) -> dict[str, Any]:
    cl_list = sorted(str(em).lower() for em in claimers)
    target = max(1, int(sup.get("target_qty") or 1))
    pct = min(100.0, round((len(cl_list) / target) * 100.0, 1))
    return {
        **deepcopy(sup),
        "claimers": cl_list,
        "coverage_pct": pct,
        "chromatic_tier": chromatic_progress_tier(pct),
    }


def _serialize_activity_row(
    act: dict[str, Any],
    up_votes: list[str],
    down_votes: list[str],
    act_supplies: list[dict[str, Any]],
    confirmed_count: int,
    users_by_email: dict[str, str],
) -> dict[str, Any]:
    quorum = compute_quorum_threshold(confirmed_count)
    up = sorted(str(em).lower() for em in up_votes)
    down = sorted(str(em).lower() for em in down_votes)
    net = max(0, len(up) - len(down))
    pct = min(100.0, round((net / quorum) * 100.0, 1)) if quorum > 0 else 0.0
    if act_supplies:
        total_slots = sum(max(1, int(s.get("target_qty") or 1)) for s in act_supplies)
        covered_slots = sum(
            min(len(s.get("claimers") or []), max(1, int(s.get("target_qty") or 1)))
            for s in act_supplies
        )
        supply_pct = min(100.0, round((covered_slots / total_slots) * 100.0, 1))
    else:
        supply_pct = 100.0 if act["decision_status"] == "confirmed" else 0.0
    is_confirmed = act["decision_status"] == "confirmed"
    progress_phase = "supplies" if is_confirmed else "votes"
    tier = chromatic_progress_tier(supply_pct) if is_confirmed else vote_progress_tier(net)
    resp_em = (act.get("responsible_email") or "").lower()
    resp_name = users_by_email.get(resp_em, "") if resp_em else ""
    return {
        **deepcopy(act),
        "auto_confirm_locked": bool(act.get("auto_confirm_locked", False)),
        "responsible_email": resp_em or None,
        "responsible_name": resp_name,
        "votes": up,
        "downvotes": down,
        "quorum_target": quorum,
        "quorum_pct": pct,
        "supply_coverage_pct": supply_pct,
        "progress_phase": progress_phase,
        "chromatic_tier": tier,
        "supplies": act_supplies,
    }


def _serialize_car_row(car: dict[str, Any], passengers: list[dict[str, str]]) -> dict[str, Any]:
    return {
        **deepcopy(car),
        "passengers": [{"email": str(p["email"]).lower(), "name": p["name"]} for p in passengers],
    }


def _serialize_expense_row(exp: dict[str, Any]) -> dict[str, Any]:
    out = deepcopy(exp)
    if out.get("amount_mxn") is not None:
        out["amount_mxn"] = round(float(out["amount_mxn"]), 2)
    return out


def _serialize_contest_submission_row(sub: dict[str, Any], voters: list[str]) -> dict[str, Any]:
    v_sorted = sorted(str(em).lower() for em in voters)
    return {
        **deepcopy(sub),
        "votes_count": len(v_sorted),
        "voters": v_sorted,
    }


class MemoryRepository:
    """Repositorio atómico thread-safe en memoria (ideal para pytest y pruebas locales sin DB externa)."""

    def __init__(self, state_file: str | None = None) -> None:
        self.state_file = Path(state_file) if state_file else None
        self._lock = threading.RLock()
        self.users: dict[str, dict[str, Any]] = {}
        self.activities: dict[int, dict[str, Any]] = {}
        self.activity_votes: dict[tuple[int, str], str] = {}  # (act_id, email) -> 'up' | 'down'
        self.supplies: dict[int, dict[str, Any]] = {}
        self.supply_claims: set[tuple[int, str]] = set()
        self.cars: dict[int, dict[str, Any]] = {}
        self.car_passengers: dict[str, int] = {}  # email -> car_id
        self.expenses: dict[int, dict[str, Any]] = {}
        self.contest_submissions: dict[int, dict[str, Any]] = {}
        self.contest_votes: dict[str, int] = {}  # voter_email -> submission_id
        self.audit_log: list[dict[str, Any]] = []
        self.event_config: dict[str, Any] = dict(DEFAULT_EVENT_CONFIG)
        self._seq = 100

    @contextmanager
    def request_scope(self):
        yield None

    def close(self) -> None:
        return None

    def load_persisted_state(self) -> bool:
        """Carga el estado persistido en disco local si existe."""
        with self._lock:
            if not self.state_file or not self.state_file.exists():
                return False
            try:
                raw = json.loads(self.state_file.read_text(encoding="utf-8"))
                self.users = raw.get("users") or {}
                self.activities = {int(k): v for k, v in (raw.get("activities") or {}).items()}
                self.activity_votes = {
                    (int(item[0]), str(item[1]).lower()): str(item[2])
                    for item in (raw.get("activity_votes") or [])
                }
                self.supplies = {int(k): v for k, v in (raw.get("supplies") or {}).items()}
                for sup in self.supplies.values():
                    if is_non_edible_supply(sup.get("name", ""), bool(sup.get("is_non_edible"))):
                        sup["is_non_edible"] = True
                        sup["estimated_cost_mxn"] = 0
                self.supply_claims = {
                    (int(item[0]), str(item[1]).lower())
                    for item in (raw.get("supply_claims") or [])
                }
                self.cars = {int(k): v for k, v in (raw.get("cars") or {}).items()}
                self.car_passengers = {str(k).lower(): int(v) for k, v in (raw.get("car_passengers") or {}).items()}
                self.expenses = {int(k): v for k, v in (raw.get("expenses") or {}).items()}
                self.contest_submissions = {int(k): v for k, v in (raw.get("contest_submissions") or {}).items()}
                self.contest_votes = {str(k).lower(): int(v) for k, v in (raw.get("contest_votes") or {}).items()}
                self.audit_log = raw.get("audit_log") or []
                self.event_config = normalize_event_config(raw.get("event_config"))
                self._seq = int(raw.get("_seq") or 100)
                return True
            except Exception as exc:
                raise RuntimeError(f"Error al cargar estado persistido {self.state_file}: {exc}") from exc

    def ping(self) -> bool:
        return True

    def _save_state(self) -> None:
        """Guarda atómicamente el estado completo en disco local (lock + tmp único + os.replace)."""
        if not self.state_file:
            return
        with self._lock:
            payload = {
                "users": self.users,
                "activities": {str(k): v for k, v in self.activities.items()},
                "activity_votes": [[a, em, vt] for (a, em), vt in self.activity_votes.items()],
                "supplies": {str(k): v for k, v in self.supplies.items()},
                "supply_claims": [[s, em] for (s, em) in self.supply_claims],
                "cars": {str(k): v for k, v in self.cars.items()},
                "car_passengers": self.car_passengers,
                "expenses": {str(k): v for k, v in self.expenses.items()},
                "contest_submissions": {str(k): v for k, v in self.contest_submissions.items()},
                "contest_votes": self.contest_votes,
                "audit_log": self.audit_log[-500:],
                "event_config": self.event_config,
                "_seq": self._seq,
            }
            self.state_file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.state_file.with_name(f"{self.state_file.name}.{uuid.uuid4().hex[:8]}.tmp")
            tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, self.state_file)

    def _next_id(self) -> int:
        self._seq += 1
        return self._seq

    def seed_user(
        self,
        email: str,
        name: str,
        role: str | None = None,
        attendance: str = "pending",
        robot_config: dict[str, Any] | None = None,
        aura_color: str = "#0EA5E9",
    ) -> dict[str, Any]:
        with self._lock:
            em = email.strip().lower()
            resolved_role = role
            if not resolved_role:
                if em in DEFAULT_ADMIN_EMAILS:
                    resolved_role = "admin"
                elif em in DEFAULT_RESTRICTED_EMAILS:
                    resolved_role = "restricted_voter"
                else:
                    resolved_role = "member"
            user = {
                "id": self._next_id(),
                "email": em,
                "name": name,
                "role": resolved_role,
                "attendance": attendance,
                "robot_config": deepcopy(robot_config or {}),
                "custom_title": "",
                "aura_color": aura_color,
            }
            self.users[em] = user
            return deepcopy(user)

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        with self._lock:
            u = self.users.get(email.strip().lower())
            return deepcopy(u) if u else None

    def list_users(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(u) for u in self.users.values()]

    def log_audit(
        self,
        actor_email: str,
        actor_role: str,
        action: str,
        target_type: str = "",
        target_id: str = "",
        allowed: bool = True,
        detail: dict[str, Any] | None = None,
    ) -> None:
        with self._lock:
            self.audit_log.append({
                "id": len(self.audit_log) + 1,
                "actor_email": actor_email.lower(),
                "actor_role": actor_role,
                "action": action,
                "target_type": target_type,
                "target_id": str(target_id),
                "allowed": allowed,
                "detail": deepcopy(detail or {}),
                "created_at": _now_iso(),
            })
            self._save_state()

    def list_audit_log(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            return deepcopy(list(reversed(self.audit_log[-limit:])))

    def _confirmed_count(self) -> int:
        c = sum(1 for u in self.users.values() if u.get("attendance") == "confirmed")
        return c if c > 0 else len(self.users)

    def _serialize_activity(self, act: dict[str, Any]) -> dict[str, Any]:
        aid = act["id"]
        up = [em for (a, em), vt in self.activity_votes.items() if a == aid and vt == "up"]
        down = [em for (a, em), vt in self.activity_votes.items() if a == aid and vt == "down"]
        act_supplies = [self._serialize_supply(s) for s in self.supplies.values() if s["activity_id"] == aid]
        users_by_email = {em.lower(): u.get("name", "") for em, u in self.users.items()}
        return _serialize_activity_row(
            act=act,
            up_votes=up,
            down_votes=down,
            act_supplies=act_supplies,
            confirmed_count=self._confirmed_count(),
            users_by_email=users_by_email,
        )

    def _serialize_supply(self, sup: dict[str, Any]) -> dict[str, Any]:
        sid = sup["id"]
        claimers = [em for (s, em) in self.supply_claims if s == sid]
        return _serialize_supply_row(sup, claimers)

    def _car_passengers_list(self, car_id: int) -> list[dict[str, str]]:
        return [
            {"email": em, "name": self.users[em]["name"]}
            for em, c_id in self.car_passengers.items()
            if c_id == car_id and em in self.users
        ]

    def get_bootstrap_state(self) -> dict[str, Any]:
        with self._lock:
            activities = [
                self._serialize_activity(a)
                for a in sorted(self.activities.values(), key=lambda x: (x["stage"], x["sort_order"], x["id"]))
            ]
            supplies = [self._serialize_supply(s) for s in self.supplies.values()]
            cars = [
                _serialize_car_row(car, self._car_passengers_list(car["id"]))
                for car in self.cars.values()
            ]
            subs = []
            for sub in self.contest_submissions.values():
                sid = sub["id"]
                voters = [em for em, s_id in self.contest_votes.items() if s_id == sid]
                subs.append(_serialize_contest_submission_row(sub, voters))
            subs.sort(key=lambda s: s["votes_count"], reverse=True)
            expenses = sorted(
                (_serialize_expense_row(e) for e in self.expenses.values()),
                key=lambda e: (e.get("created_at") or "", e.get("id") or 0),
                reverse=True,
            )
            return {
                "users": self.list_users(),
                "activities": activities,
                "supplies": supplies,
                "cars": cars,
                "expenses": expenses,
                "contest_submissions": subs,
                "quorum_threshold": compute_quorum_threshold(self._confirmed_count()),
                "event_config": compute_event_status(self.event_config),
            }

    def get_event_config(self) -> dict[str, Any]:
        with self._lock:
            return compute_event_status(self.event_config)

    def update_event_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            merged = dict(self.event_config)
            for key in ("voting_deadline_iso", "event_start_iso", "voting_override", "super_checked_ids"):
                if key in payload and payload[key] is not None:
                    merged[key] = payload[key]
            self.event_config = normalize_event_config(merged)
            self._save_state()
            return compute_event_status(self.event_config)

    # --- Activities ---
    def create_activity(self, author_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            aid = self._next_id()
            act = {
                "id": aid,
                "title": payload["title"].strip(),
                "category": payload.get("category", "Dinámica y Juegos"),
                "stage": payload.get("stage", "stage2"),
                "approx_time": payload.get("approx_time", "19:00"),
                "decision_status": "proposed",
                "auto_confirm_locked": False,
                "author_email": author_email.lower(),
                "sort_order": len(self.activities) * 10 + 10,
                "special_type": "",
                "metadata": {},
                "created_at": _now_iso(),
            }
            self.activities[aid] = act
            self.activity_votes[(aid, author_email.lower())] = "up"
            for sup in payload.get("supplies") or []:
                self.create_supply(author_email, {**sup, "activity_id": aid})
            self._save_state()
            return self._serialize_activity(act)

    def vote_activity(self, activity_id: int, user_email: str, vote_type: str) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            key = (activity_id, user_email.lower())
            if self.activity_votes.get(key) == vote_type:
                del self.activity_votes[key]
            else:
                self.activity_votes[key] = vote_type

            up = sum(1 for (a, _), vt in self.activity_votes.items() if a == activity_id and vt == "up")
            down = sum(1 for (a, _), vt in self.activity_votes.items() if a == activity_id and vt == "down")
            # Descarte automático con 5 votos negativos
            if down >= FIXED_REJECT_VOTES and act["decision_status"] != "cancelled":
                act["decision_status"] = "cancelled"
            # Promoción automática por quórum si sigue en 'proposed' y no fue desconfirmada manualmente
            elif act["decision_status"] == "proposed" and not act.get("auto_confirm_locked"):
                if (up - down) >= compute_quorum_threshold(self._confirmed_count()):
                    act["decision_status"] = "confirmed"
            self._save_state()
            return self._serialize_activity(act)

    def set_activity_status(self, activity_id: int, decision_status: str) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            act["decision_status"] = decision_status
            if decision_status == "proposed":
                act["auto_confirm_locked"] = True
            elif decision_status == "confirmed":
                act["auto_confirm_locked"] = False
            self._save_state()
            return self._serialize_activity(act)

    def toggle_activity_responsible(self, activity_id: int, user_email: str) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            em = user_email.lower()
            if (act.get("responsible_email") or "").lower() == em:
                act["responsible_email"] = None
            else:
                act["responsible_email"] = em
            self._save_state()
            return self._serialize_activity(act)

    def update_activity_schedule(
        self,
        activity_id: int,
        stage: str | None,
        approx_time: str | None,
        sort_order: int | None,
        actor_email: str,
        is_admin: bool,
    ) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            if not is_admin and act["author_email"].lower() != actor_email.lower():
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Solo el organizador (Admin) o el creador de esta actividad puede reacomodarla en el horario.",
                )
            if stage is not None:
                act["stage"] = stage
            if approx_time is not None:
                act["approx_time"] = approx_time
            if sort_order is not None:
                act["sort_order"] = sort_order
            self._save_state()
            return self._serialize_activity(act)

    def delete_activity(self, activity_id: int, actor_email: str, is_admin: bool) -> None:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            if not is_admin:
                if act["author_email"].lower() != actor_email.lower():
                    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo el creador o el organizador puede eliminar esta actividad.")
                third_party_votes = [
                    em for (a, em) in self.activity_votes.keys()
                    if a == activity_id and em != actor_email.lower()
                ]
                if third_party_votes:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Esta actividad ya tiene votos de otros amigos y no se puede borrar; solo el organizador puede gestionarla.",
                    )
            del self.activities[activity_id]
            for k in [k for k in self.activity_votes if k[0] == activity_id]:
                del self.activity_votes[k]
            for sid in [sid for sid, s in self.supplies.items() if s["activity_id"] == activity_id]:
                del self.supplies[sid]
                self.supply_claims = {c for c in self.supply_claims if c[0] != sid}
            self._save_state()

    # --- Supplies ---
    def create_supply(self, added_by_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            sid = self._next_id()
            name = payload["name"].strip()
            is_non_edible = is_non_edible_supply(name, bool(payload.get("is_non_edible", False)))
            sup = {
                "id": sid,
                "activity_id": payload.get("activity_id"),
                "name": name,
                "qty_hint": payload.get("qty_hint", ""),
                "target_qty": int(payload.get("target_qty") or 1),
                "is_non_edible": is_non_edible,
                "estimated_cost_mxn": 0 if is_non_edible else int(payload.get("estimated_cost_mxn") or 150),
                "added_by_email": added_by_email.lower(),
            }
            self.supplies[sid] = sup
            self._save_state()
            return self._serialize_supply(sup)

    def toggle_supply_claim(self, supply_id: int, user_email: str) -> dict[str, Any]:
        with self._lock:
            sup = self.supplies.get(supply_id)
            if not sup:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
            key = (supply_id, user_email.lower())
            if key in self.supply_claims:
                self.supply_claims.remove(key)
            else:
                self.supply_claims.add(key)
            self._save_state()
            return self._serialize_supply(sup)

    def _can_edit_supply(self, sup: dict[str, Any], actor_email: str, is_admin: bool) -> bool:
        if is_admin:
            return True
        em = actor_email.lower()
        if (sup.get("added_by_email") or "").lower() == em:
            return True
        aid = sup.get("activity_id")
        if aid and aid in self.activities:
            if (self.activities[aid].get("author_email") or "").lower() == em:
                return True
        return False

    def update_supply(self, supply_id: int, payload: dict[str, Any], actor_email: str, is_admin: bool) -> dict[str, Any]:
        with self._lock:
            sup = self.supplies.get(supply_id)
            if not sup:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
            if not self._can_edit_supply(sup, actor_email, is_admin):
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien creó este insumo o el organizador puede editarlo.")

            next_name = payload["name"].strip() if payload.get("name") is not None else sup["name"]
            if payload.get("is_non_edible") is not None:
                next_non_edible = is_non_edible_supply(next_name, bool(payload["is_non_edible"]))
            elif payload.get("name") is not None:
                next_non_edible = is_non_edible_supply(next_name, bool(sup.get("is_non_edible", False)))
            else:
                next_non_edible = bool(sup.get("is_non_edible", False))

            if next_non_edible:
                next_cost = 0
            elif payload.get("estimated_cost_mxn") is not None:
                next_cost = max(0, int(payload["estimated_cost_mxn"]))
            elif int(sup.get("estimated_cost_mxn") or 0) == 0 and payload.get("is_non_edible") is False:
                next_cost = 150
            else:
                next_cost = int(sup.get("estimated_cost_mxn") or 0)

            sup["name"] = next_name
            if payload.get("qty_hint") is not None:
                sup["qty_hint"] = payload["qty_hint"].strip()
            if payload.get("target_qty") is not None:
                sup["target_qty"] = max(1, int(payload["target_qty"]))
            sup["is_non_edible"] = next_non_edible
            sup["estimated_cost_mxn"] = next_cost
            self._save_state()
            return self._serialize_supply(sup)

    def delete_supply(self, supply_id: int, actor_email: str, is_admin: bool) -> None:
        with self._lock:
            sup = self.supplies.get(supply_id)
            if not sup:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
            if not self._can_edit_supply(sup, actor_email, is_admin):
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien creó este insumo o el organizador puede eliminarlo.")
            del self.supplies[supply_id]
            self.supply_claims = {c for c in self.supply_claims if c[0] != supply_id}
            self._save_state()

    # --- Board Games Hub ---
    def add_board_game(self, activity_id: int, user_email: str, user_name: str, name: str, bring_it: bool = True) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            em = user_email.lower()
            meta = act.setdefault("metadata", {})
            games = list(meta.get("boardGames") or [])
            clean_name = name.strip()
            if any((g.get("name") or "").strip().lower() == clean_name.lower() for g in games):
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ese juego de mesa ya está en la lista.")
            games.append({
                "id": f"bg_{uuid.uuid4().hex[:8]}",
                "name": clean_name,
                "votes": [em],
                "ownerEmail": em if bring_it else "",
                "ownerName": user_name if bring_it else "",
                "addedByEmail": em,
            })
            meta["boardGames"] = games
            self._save_state()
            return self._serialize_activity(act)

    def toggle_board_game_vote(self, activity_id: int, game_id: str, user_email: str) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            em = user_email.lower()
            games = list((act.get("metadata") or {}).get("boardGames") or [])
            target = next((g for g in games if str(g.get("id")) == str(game_id)), None)
            if not target:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Juego de mesa no encontrado.")
            votes = [str(v).lower() for v in (target.get("votes") or [])]
            if em in votes:
                votes = [v for v in votes if v != em]
            else:
                votes.append(em)
            target["votes"] = votes
            act.setdefault("metadata", {})["boardGames"] = games
            self._save_state()
            return self._serialize_activity(act)

    def toggle_board_game_owner(self, activity_id: int, game_id: str, user_email: str, user_name: str) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            em = user_email.lower()
            games = list((act.get("metadata") or {}).get("boardGames") or [])
            target = next((g for g in games if str(g.get("id")) == str(game_id)), None)
            if not target:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Juego de mesa no encontrado.")
            if (target.get("ownerEmail") or "").lower() == em:
                target["ownerEmail"] = ""
                target["ownerName"] = ""
            else:
                target["ownerEmail"] = em
                target["ownerName"] = user_name
            act.setdefault("metadata", {})["boardGames"] = games
            self._save_state()
            return self._serialize_activity(act)

    def delete_board_game(self, activity_id: int, game_id: str, actor_email: str, is_admin: bool) -> dict[str, Any]:
        with self._lock:
            act = self.activities.get(activity_id)
            if not act:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            em = actor_email.lower()
            games = list((act.get("metadata") or {}).get("boardGames") or [])
            target = next((g for g in games if str(g.get("id")) == str(game_id)), None)
            if not target:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Juego de mesa no encontrado.")
            added_by = (target.get("addedByEmail") or "").lower()
            owner_em = (target.get("ownerEmail") or "").lower()
            if not is_admin and added_by != em and not (not added_by and owner_em == em):
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien agregó este juego o el organizador puede eliminarlo.")
            act.setdefault("metadata", {})["boardGames"] = [g for g in games if str(g.get("id")) != str(game_id)]
            self._save_state()
            return self._serialize_activity(act)

    # --- Cars ---
    def upsert_car(self, driver_email: str, driver_name: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            em = driver_email.lower()
            existing = next((c for c in self.cars.values() if c["driver_email"] == em), None)
            if existing:
                current_p = sum(
                    1 for p_em, cid in self.car_passengers.items() if cid == existing["id"] and p_em != em
                )
                if int(payload["seats"]) < current_p:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"Ya tienes {current_p} pasajero(s) asignados; no puedes bajar el cupo a {payload['seats']}.",
                    )
                # Si era pasajero de otro coche, se libera su asiento al volverse conductor
                self.car_passengers.pop(em, None)
                existing.update({
                    "seats": payload["seats"],
                    "vehicle_name": payload.get("vehicle_name", existing.get("vehicle_name", "Auto")),
                    "departure_zone": payload.get("departure_zone", "Mérida"),
                    "departure_time": payload.get("departure_time", existing.get("departure_time", "Por confirmar")),
                    "notes": payload.get("notes", ""),
                })
                self._save_state()
                return _serialize_car_row(existing, self._car_passengers_list(existing["id"]))

            self.car_passengers.pop(em, None)
            cid = self._next_id()
            car = {
                "id": cid,
                "driver_email": em,
                "driver_name": driver_name,
                "seats": payload["seats"],
                "vehicle_name": payload.get("vehicle_name", "Auto"),
                "departure_zone": payload.get("departure_zone", "Mérida"),
                "departure_time": payload.get("departure_time", "Por confirmar"),
                "notes": payload.get("notes", ""),
            }
            self.cars[cid] = car
            self._save_state()
            return _serialize_car_row(car, [])

    def toggle_car_passenger(self, car_id: int, user_email: str) -> dict[str, Any]:
        with self._lock:
            car = self.cars.get(car_id)
            if not car:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coche no encontrado.")
            em = user_email.lower()
            if car["driver_email"] == em:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ya eres el conductor de este coche.")
            if any(c["driver_email"] == em for c in self.cars.values()):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ya estás registrado como conductor de tu propio coche.")
            if self.car_passengers.get(em) == car_id:
                del self.car_passengers[em]
            else:
                current_p = sum(1 for cid in self.car_passengers.values() if cid == car_id)
                if current_p >= car["seats"]:
                    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este coche ya no tiene asientos disponibles.")
                self.car_passengers[em] = car_id
            passengers = self._car_passengers_list(car_id)
            self._save_state()
            return _serialize_car_row(car, passengers)

    def leave_car_passenger(self, user_email: str) -> dict[str, Any]:
        with self._lock:
            em = user_email.lower()
            removed = self.car_passengers.pop(em, None)
            if removed is not None:
                self._save_state()
            return {"left_car_id": removed}

    # --- Expenses ---
    def create_expense(self, paid_by_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            eid = self._next_id()
            exp = {
                "id": eid,
                "title": payload["title"].strip(),
                "amount_mxn": round(float(payload["amount_mxn"]), 2),
                "expense_type": payload.get("expense_type", "community"),
                "category": payload.get("category", "basics"),
                "linked_supply_id": payload.get("linked_supply_id"),
                "paid_by_email": paid_by_email.lower(),
                "notes": payload.get("notes", ""),
                "created_at": _now_iso(),
            }
            self.expenses[eid] = exp
            self._save_state()
            return _serialize_expense_row(exp)

    def delete_expense(self, expense_id: int, actor_email: str, is_admin: bool) -> None:
        with self._lock:
            exp = self.expenses.get(expense_id)
            if not exp:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gasto no encontrado.")
            if not is_admin and exp["paid_by_email"] != actor_email.lower():
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien registró el gasto o el organizador puede eliminarlo.")
            del self.expenses[expense_id]
            self._save_state()

    # --- Group & Contest ---
    def update_attendance(self, user_email: str, attendance: str) -> dict[str, Any]:
        with self._lock:
            u = self.users.get(user_email.lower())
            if not u:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
            u["attendance"] = attendance
            self._save_state()
            return deepcopy(u)

    def update_robot(
        self,
        user_email: str,
        robot_config: dict[str, Any] | None,
        custom_title: str | None,
        aura_color: str | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            u = self.users.get(user_email.lower())
            if not u:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
            if robot_config is not None:
                u["robot_config"] = deepcopy(robot_config)
            if custom_title is not None:
                u["custom_title"] = custom_title.strip()
            if aura_color is not None and aura_color.strip().startswith("#"):
                u["aura_color"] = aura_color.strip()
            self._save_state()
            return deepcopy(u)

    def upsert_contest_submission(self, author_email: str, name: str, robot_config: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            em = author_email.lower()
            existing = next((s for s in self.contest_submissions.values() if s["author_email"] == em), None)
            if existing:
                existing["name"] = name.strip()
                existing["robot_config"] = deepcopy(robot_config)
                voters = [v for v, sid in self.contest_votes.items() if sid == existing["id"]]
                self._save_state()
                return _serialize_contest_submission_row(existing, voters)
            sid = self._next_id()
            sub = {
                "id": sid,
                "author_email": em,
                "name": name.strip(),
                "robot_config": deepcopy(robot_config),
                "created_at": _now_iso(),
            }
            self.contest_submissions[sid] = sub
            self._save_state()
            return _serialize_contest_submission_row(sub, [])

    def vote_contest(self, voter_email: str, submission_id: int) -> dict[str, Any]:
        with self._lock:
            sub = self.contest_submissions.get(submission_id)
            if not sub:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diseño no encontrado.")
            if sub["author_email"].lower() == voter_email.lower():
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No puedes votar por tu propio diseño de Pus.io.")
            self.contest_votes[voter_email.lower()] = submission_id
            voters = [em for em, sid in self.contest_votes.items() if sid == submission_id]
            self._save_state()
            return _serialize_contest_submission_row(sub, voters)

    # --- Admin ---
    def set_user_role(self, target_email: str, new_role: str) -> dict[str, Any]:
        with self._lock:
            u = self.users.get(target_email.strip().lower())
            if not u:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
            u["role"] = new_role
            self._save_state()
            return deepcopy(u)

    def seed_from_snapshot_file(self, snapshot_path: str) -> bool:
        """Precarga los datos reales del snapshot local en modo memory (solo para desarrollo local)."""
        with self._lock:
            p = Path(snapshot_path)
            if not p.exists():
                return False
            raw = json.loads(p.read_text(encoding="utf-8"))
            data = raw.get("data") if isinstance(raw.get("data"), dict) else raw

            unique_palette = [
                "#1F5E43", "#E11D48", "#2563EB", "#D97706", "#7C3AED", "#0D9488",
                "#EA580C", "#4F46E5", "#BE185D", "#0284C7", "#15803D", "#B45309",
                "#9333EA", "#0F766E",
            ]
            for idx, u in enumerate(data.get("attendees") or []):
                em = (u.get("email") or "").strip().lower()
                if not em:
                    continue
                att = (u.get("attendance") or "pending").strip().lower()
                if att in ("going", "yes"):
                    att = "confirmed"
                elif att not in ("confirmed", "seen", "pending", "declined"):
                    att = "pending"
                self.seed_user(
                    email=em,
                    name=u.get("name") or em.split("@")[0],
                    attendance=att,
                    robot_config=u.get("robot") or {},
                    aura_color=unique_palette[idx % len(unique_palette)],
                )

            # Garantizar presencia de Otis (Beto / Carlos Alberto) con su correo activo
            otis_email = "albertocarlos34188@gmail.com"
            if otis_email not in self.users:
                self.seed_user(
                    email=otis_email,
                    name="Otis",
                    role="member",
                    attendance="confirmed",
                    aura_color="#1F5E43",
                )
            else:
                self.users[otis_email]["name"] = "Otis"
                self.users[otis_email]["attendance"] = "confirmed"

            fallback_author = "titorvc08@gmail.com" if "titorvc08@gmail.com" in self.users else next(iter(self.users), "titorvc08@gmail.com")
            for c in data.get("collabs") or []:
                author_em = (c.get("authorEmail") or "").strip().lower()
                if author_em not in self.users:
                    author_em = fallback_author
                stage = c.get("stage") if c.get("stage") in ("stage0", "stage1", "stage2", "stage2b", "stage3") else "stage2"
                st = c.get("decisionStatus") if c.get("decisionStatus") in ("proposed", "confirmed", "cancelled") else "proposed"
                aid = self._next_id()
                self.activities[aid] = {
                    "id": aid,
                    "title": c.get("title") or "Actividad",
                    "category": c.get("category") or "Dinámica y Juegos",
                    "stage": stage,
                    "approx_time": c.get("approxTime") or "19:00",
                    "decision_status": st,
                    "author_email": author_em,
                    "sort_order": int(c.get("sortOrder") or 100),
                    "special_type": c.get("specialType") or "",
                    "metadata": {"boardGames": c.get("boardGames") or [], "reels": c.get("reels") or []},
                    "created_at": _now_iso(),
                }
                for v in c.get("votes") or []:
                    em_l = str(v).strip().lower()
                    if em_l in self.users:
                        self.activity_votes[(aid, em_l)] = "up"
                for v in c.get("downvotes") or []:
                    em_l = str(v).strip().lower()
                    if em_l in self.users:
                        self.activity_votes[(aid, em_l)] = "down"
                for it in c.get("items") or []:
                    sup = self.create_supply(author_em, {
                        "activity_id": aid,
                        "name": it.get("name") or "Insumo",
                        "qty_hint": it.get("qtyHint") or "",
                        "target_qty": max(1, int(it.get("targetQty") or 1)),
                        "is_non_edible": bool(it.get("nonEdible") or it.get("isNonEdible")),
                        "estimated_cost_mxn": 0 if (it.get("nonEdible") or it.get("isNonEdible")) else 150,
                    })
                    for cl in it.get("claimers") or []:
                        cl_em = (cl.get("email") if isinstance(cl, dict) else str(cl)).strip().lower()
                        if cl_em in self.users:
                            self.supply_claims.add((sup["id"], cl_em))

            for add in data.get("additionals") or []:
                sup = self.create_supply(fallback_author, {
                    "activity_id": None,
                    "name": add.get("name") or "Básico",
                    "qty_hint": add.get("qtyHint") or "",
                    "target_qty": max(1, int(add.get("targetQty") or 1)),
                    "is_non_edible": False,
                    "estimated_cost_mxn": 150,
                })
                for cl in add.get("claimers") or []:
                    cl_em = (cl.get("email") if isinstance(cl, dict) else str(cl)).strip().lower()
                    if cl_em in self.users:
                        self.supply_claims.add((sup["id"], cl_em))

            for car in data.get("cars") or []:
                d_em = (car.get("driverEmail") or "").strip().lower()
                # Unificar correo legado de Otis (alberto34188@gmail.com -> albertocarlos34188@gmail.com)
                if d_em == "alberto34188@gmail.com" or (car.get("driver") or "").strip().lower() in ("otis", "beto", "carlos alberto"):
                    d_em = otis_email
                if d_em not in self.users:
                    continue
                is_otis = d_em == otis_email
                created_car = self.upsert_car(d_em, "Otis" if is_otis else (car.get("driver") or self.users[d_em]["name"]), {
                    "seats": 5 if is_otis else max(1, int(car.get("seats") or 4)),
                    "vehicle_name": "Dayana (Camioneta)" if is_otis else (car.get("model") or "Auto"),
                    "departure_zone": car.get("zone") or car.get("route") or car.get("departureZone") or "Por confirmar",
                    "departure_time": car.get("time") or "Por confirmar",
                    "notes": "Conductor VIP · 6 espacios totales" if is_otis else (car.get("notes") or ""),
                })
                for p in car.get("passengers") or []:
                    p_em = (p.get("email") if isinstance(p, dict) else str(p)).strip().lower()
                    if p_em in self.users and p_em != d_em:
                        self.car_passengers[p_em] = created_car["id"]

            # Registrar participación de Otis en DJ Set B2B (toca junto con Tito)
            for aid, act in self.activities.items():
                if "dj set b2b" in (act.get("title") or "").lower():
                    self.activity_votes[(aid, otis_email)] = "up"
                    for sid, sup in self.supplies.items():
                        if sup.get("activity_id") == aid and "equipo" in (sup.get("name") or "").lower():
                            self.supply_claims.add((sid, otis_email))
                            break
                    break
            self._save_state()
            return True


class _RequestConnScope:
    """Contenedor mutable por petición HTTP compartido entre hilos AnyIO vía ContextVar."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.conn_entry: tuple[Any, float] | None = None


class _PsycopgConnectionPool:
    """Pool lazy y acotado basado en queue.Queue para psycopg v3 (sin psycopg-pool)."""

    def __init__(
        self,
        database_url: str,
        *,
        max_size: int = 10,
        checkout_timeout: float = 10.0,
        max_lifetime: float = 300.0,
        connect_timeout: int = 8,
    ) -> None:
        self.database_url = database_url
        self.max_size = max(1, int(max_size))
        self.checkout_timeout = max(0.5, float(checkout_timeout))
        self.max_lifetime = max(10.0, float(max_lifetime))
        self.connect_timeout = max(1, int(connect_timeout))
        self._idle: queue.Queue[tuple[Any, float]] = queue.Queue(maxsize=self.max_size)
        self._slots = threading.Semaphore(self.max_size)
        self._close_lock = threading.Lock()
        self._closed = False

    def _open_connection(self) -> tuple[Any, float]:
        import psycopg
        from psycopg.rows import dict_row

        conn = psycopg.connect(
            self.database_url,
            row_factory=dict_row,
            autocommit=True,
            prepare_threshold=None,
            connect_timeout=self.connect_timeout,
        )
        return conn, time.monotonic()

    def _safe_close(self, conn: Any) -> None:
        try:
            if conn is not None and not conn.closed:
                conn.close()
        except Exception:
            pass

    def _is_usable(self, conn: Any, created_at: float) -> bool:
        if conn is None or conn.closed or getattr(conn, "broken", False):
            return False
        if (time.monotonic() - created_at) > self.max_lifetime:
            return False
        return True

    def acquire(self) -> tuple[Any, float]:
        if self._closed:
            raise RuntimeError("El pool de conexiones PostgreSQL ya fue cerrado.")
        if not self._slots.acquire(timeout=self.checkout_timeout):
            import psycopg

            raise psycopg.OperationalError(
                f"Timeout ({self.checkout_timeout}s) esperando conexión disponible en el pool."
            )
        try:
            while True:
                try:
                    conn, created_at = self._idle.get_nowait()
                except queue.Empty:
                    return self._open_connection()
                if self._is_usable(conn, created_at) and not self._closed:
                    return conn, created_at
                self._safe_close(conn)
        except Exception:
            self._slots.release()
            raise

    def release(self, conn: Any, created_at: float) -> None:
        try:
            if conn is None:
                return
            if not self._is_usable(conn, created_at):
                self._safe_close(conn)
                return
            try:
                import psycopg

                if conn.info.transaction_status != psycopg.pq.TransactionStatus.IDLE:
                    conn.rollback()
                if not conn.autocommit:
                    conn.autocommit = True
            except Exception:
                self._safe_close(conn)
                return
            with self._close_lock:
                if self._closed:
                    self._safe_close(conn)
                    return
                try:
                    self._idle.put_nowait((conn, created_at))
                except queue.Full:
                    self._safe_close(conn)
        finally:
            self._slots.release()

    def discard(self, conn: Any) -> None:
        try:
            self._safe_close(conn)
        finally:
            self._slots.release()

    def close(self) -> None:
        with self._close_lock:
            self._closed = True
            while True:
                try:
                    conn, _created_at = self._idle.get_nowait()
                except queue.Empty:
                    break
                self._safe_close(conn)


class PostgresRepository:
    """Repositorio PostgreSQL atómico sobre Supabase (psycopg v3 + pool thread-safe y reutilización por petición)."""

    def __init__(
        self,
        database_url: str,
        max_pool_size: int = 10,
        checkout_timeout: float = 10.0,
    ) -> None:
        if not database_url:
            raise RuntimeError("DATABASE_URL es obligatorio cuando STORAGE_BACKEND=postgres")
        self.database_url = database_url
        self._pool = _PsycopgConnectionPool(
            database_url,
            max_size=max_pool_size,
            checkout_timeout=checkout_timeout,
        )
        self._scope_var: contextvars.ContextVar[_RequestConnScope | None] = contextvars.ContextVar(
            f"p26_pg_scope_{id(self)}",
            default=None,
        )

    @contextmanager
    def request_scope(self):
        existing = self._scope_var.get()
        if existing is not None:
            yield existing
            return
        scope = _RequestConnScope()
        token = self._scope_var.set(scope)
        try:
            yield scope
        finally:
            self._scope_var.reset(token)
            if scope.conn_entry is not None:
                conn, created_at = scope.conn_entry
                scope.conn_entry = None
                self._pool.release(conn, created_at)

    def close(self) -> None:
        self._pool.close()

    def _prepare_conn(self, conn: Any, autocommit: bool) -> None:
        import psycopg

        if conn.info.transaction_status != psycopg.pq.TransactionStatus.IDLE:
            conn.rollback()
        if conn.autocommit != autocommit:
            conn.autocommit = autocommit

    def _finish_scoped_conn(self, conn: Any) -> None:
        import psycopg

        if conn is None or conn.closed or getattr(conn, "broken", False):
            return
        if conn.info.transaction_status != psycopg.pq.TransactionStatus.IDLE:
            conn.rollback()
        if not conn.autocommit:
            conn.autocommit = True

    def _run_db(
        self,
        fn: Callable[[Any], T],
        *,
        autocommit: bool = True,
        readonly: bool = False,
    ) -> T:
        import psycopg

        scope = self._scope_var.get()
        if scope is not None:
            with scope.lock:
                for attempt in (0, 1):
                    if scope.conn_entry is None:
                        scope.conn_entry = self._pool.acquire()
                    conn, created_at = scope.conn_entry
                    if conn.closed or getattr(conn, "broken", False):
                        scope.conn_entry = None
                        self._pool.discard(conn)
                        conn, created_at = self._pool.acquire()
                        scope.conn_entry = (conn, created_at)
                    try:
                        self._prepare_conn(conn, autocommit)
                    except (psycopg.OperationalError, psycopg.InterfaceError):
                        scope.conn_entry = None
                        self._pool.discard(conn)
                        if attempt == 0:
                            continue
                        raise

                    try:
                        result = fn(conn)
                        if not autocommit and conn.info.transaction_status == psycopg.pq.TransactionStatus.INTRANS:
                            conn.commit()
                    except (psycopg.OperationalError, psycopg.InterfaceError):
                        scope.conn_entry = None
                        self._pool.discard(conn)
                        if readonly and attempt == 0:
                            continue
                        raise
                    except Exception:
                        try:
                            self._finish_scoped_conn(conn)
                        except Exception:
                            scope.conn_entry = None
                            self._pool.discard(conn)
                        raise

                    try:
                        self._finish_scoped_conn(conn)
                    except Exception:
                        scope.conn_entry = None
                        self._pool.discard(conn)
                    return result

        for attempt in (0, 1):
            conn, created_at = self._pool.acquire()
            try:
                self._prepare_conn(conn, autocommit)
            except (psycopg.OperationalError, psycopg.InterfaceError):
                self._pool.discard(conn)
                if attempt == 0:
                    continue
                raise
            except Exception:
                self._pool.release(conn, created_at)
                raise

            try:
                result = fn(conn)
                if not autocommit and conn.info.transaction_status == psycopg.pq.TransactionStatus.INTRANS:
                    conn.commit()
            except (psycopg.OperationalError, psycopg.InterfaceError):
                self._pool.discard(conn)
                if readonly and attempt == 0:
                    continue
                raise
            except Exception:
                self._pool.release(conn, created_at)
                raise

            self._pool.release(conn, created_at)
            return result

        raise RuntimeError("Fallo inesperado en ejecución PostgreSQL.")

    def _fetch_and_serialize_supply(self, cur: Any, sup: dict[str, Any]) -> dict[str, Any]:
        cur.execute(
            """
            SELECT COALESCE(
              (SELECT json_agg(user_email ORDER BY user_email) FROM public.p26_supply_claims WHERE supply_id = %s),
              '[]'::json
            ) AS claimers
            """,
            (sup["id"],),
        )
        row = cur.fetchone()
        claimers = list((row or {}).get("claimers") or [])
        return _serialize_supply_row(sup, claimers)

    def _fetch_and_serialize_activity(self, cur: Any, act: dict[str, Any]) -> dict[str, Any]:
        resp_em = (act.get("responsible_email") or "").lower()
        cur.execute(
            """
            SELECT json_build_object(
              'votes', COALESCE((
                SELECT json_agg(json_build_object('user_email', v.user_email, 'vote_type', v.vote_type))
                FROM public.p26_activity_votes v WHERE v.activity_id = %s
              ), '[]'::json),
              'supplies', COALESCE((
                SELECT json_agg(s ORDER BY s.id ASC)
                FROM public.p26_supplies s WHERE s.activity_id = %s
              ), '[]'::json),
              'claims', COALESCE((
                SELECT json_agg(json_build_object('supply_id', sc.supply_id, 'user_email', sc.user_email))
                FROM public.p26_supply_claims sc
                JOIN public.p26_supplies s ON s.id = sc.supply_id
                WHERE s.activity_id = %s
              ), '[]'::json),
              'confirmed_count', (SELECT COUNT(*) FROM public.p26_users WHERE attendance = 'confirmed'),
              'total_users', (SELECT COUNT(*) FROM public.p26_users),
              'responsible_name', COALESCE((SELECT name FROM public.p26_users WHERE lower(email) = lower(%s) LIMIT 1), '')
            ) AS meta
            """,
            (act["id"], act["id"], act["id"], resp_em),
        )
        meta = (cur.fetchone() or {}).get("meta") or {}
        up_votes = [v["user_email"] for v in meta.get("votes") or [] if v.get("vote_type") == "up"]
        down_votes = [v["user_email"] for v in meta.get("votes") or [] if v.get("vote_type") == "down"]
        claims_by_sup: dict[int, list[str]] = {}
        for cl in meta.get("claims") or []:
            claims_by_sup.setdefault(cl["supply_id"], []).append(cl["user_email"])
        act_supplies = [
            _serialize_supply_row(s, claims_by_sup.get(s["id"], []))
            for s in (meta.get("supplies") or [])
        ]
        confirmed = int(meta.get("confirmed_count") or 0) or int(meta.get("total_users") or 0)
        users_by_email = {resp_em: meta.get("responsible_name", "")} if resp_em else {}
        return _serialize_activity_row(
            act=act,
            up_votes=up_votes,
            down_votes=down_votes,
            act_supplies=act_supplies,
            confirmed_count=confirmed,
            users_by_email=users_by_email,
        )

    def _fetch_car_passengers(self, cur: Any, car_id: int) -> list[dict[str, str]]:
        cur.execute(
            """
            SELECT cp.user_email AS email, u.name
            FROM public.p26_car_passengers cp
            JOIN public.p26_users u ON lower(u.email) = lower(cp.user_email)
            WHERE cp.car_id = %s
            ORDER BY cp.created_at ASC
            """,
            (car_id,),
        )
        return list(cur.fetchall())

    def _fetch_contest_voters(self, cur: Any, submission_id: int) -> list[str]:
        cur.execute(
            "SELECT voter_email FROM public.p26_contest_votes WHERE submission_id = %s",
            (submission_id,),
        )
        return [r["voter_email"] for r in cur.fetchall()]

    def ping(self) -> bool:
        def _op(conn: Any) -> bool:
            with conn.cursor() as cur:
                cur.execute("SELECT 1 AS ok")
                row = cur.fetchone()
                return bool(row and row.get("ok") == 1)

        return self._run_db(_op, autocommit=True, readonly=True)

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        def _op(conn: Any) -> dict[str, Any] | None:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_users WHERE lower(email) = lower(%s)", (email,))
                return cur.fetchone()

        return self._run_db(_op, autocommit=True, readonly=True)

    def list_users(self) -> list[dict[str, Any]]:
        def _op(conn: Any) -> list[dict[str, Any]]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_users ORDER BY id ASC")
                return list(cur.fetchall())

        return self._run_db(_op, autocommit=True, readonly=True)

    def log_audit(
        self,
        actor_email: str,
        actor_role: str,
        action: str,
        target_type: str = "",
        target_id: str = "",
        allowed: bool = True,
        detail: dict[str, Any] | None = None,
    ) -> None:
        def _op(conn: Any) -> None:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.p26_audit_log
                      (actor_email, actor_role, action, target_type, target_id, allowed, detail)
                    VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
                    """,
                    (actor_email.lower(), actor_role, action, target_type, str(target_id), allowed, json.dumps(detail or {})),
                )

        self._run_db(_op, autocommit=True)

    def list_audit_log(self, limit: int = 100) -> list[dict[str, Any]]:
        def _op(conn: Any) -> list[dict[str, Any]]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_audit_log ORDER BY id DESC LIMIT %s", (limit,))
                return list(cur.fetchall())

        return self._run_db(_op, autocommit=True, readonly=True)

    def set_user_role(self, target_email: str, new_role: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE public.p26_users SET role = %s, updated_at = NOW() WHERE lower(email) = lower(%s) RETURNING *",
                    (new_role, target_email),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
                return row

        return self._run_db(_op, autocommit=True)

    def get_bootstrap_state(self) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT json_build_object(
                      'users', COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM public.p26_users t), '[]'::json),
                      'activities', COALESCE((SELECT json_agg(t ORDER BY t.stage, t.sort_order, t.id) FROM public.p26_activities t), '[]'::json),
                      'activity_votes', COALESCE((
                        SELECT json_agg(json_build_object('activity_id', t.activity_id, 'user_email', t.user_email, 'vote_type', t.vote_type))
                        FROM public.p26_activity_votes t
                      ), '[]'::json),
                      'supplies', COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM public.p26_supplies t), '[]'::json),
                      'supply_claims', COALESCE((
                        SELECT json_agg(json_build_object('supply_id', t.supply_id, 'user_email', t.user_email))
                        FROM public.p26_supply_claims t
                      ), '[]'::json),
                      'cars', COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM public.p26_cars t), '[]'::json),
                      'car_passengers', COALESCE((
                        SELECT json_agg(json_build_object('car_id', cp.car_id, 'email', cp.user_email, 'name', u.name))
                        FROM public.p26_car_passengers cp
                        JOIN public.p26_users u ON lower(u.email) = lower(cp.user_email)
                      ), '[]'::json),
                      'expenses', COALESCE((SELECT json_agg(t ORDER BY t.created_at DESC) FROM public.p26_expenses t), '[]'::json),
                      'contest_submissions', COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM public.p26_contest_submissions t), '[]'::json),
                      'contest_votes', COALESCE((
                        SELECT json_agg(json_build_object('submission_id', t.submission_id, 'voter_email', t.voter_email))
                        FROM public.p26_contest_votes t
                      ), '[]'::json)
                    ) AS state
                    """
                )
                return (cur.fetchone() or {}).get("state") or {}

        raw = self._run_db(_op, autocommit=True, readonly=True)
        users = list(raw.get("users") or [])
        acts = list(raw.get("activities") or [])
        votes = list(raw.get("activity_votes") or [])
        supplies = list(raw.get("supplies") or [])
        claims = list(raw.get("supply_claims") or [])
        cars = list(raw.get("cars") or [])
        car_p = list(raw.get("car_passengers") or [])
        expenses = [_serialize_expense_row(e) for e in (raw.get("expenses") or [])]
        subs = list(raw.get("contest_submissions") or [])
        cvotes = list(raw.get("contest_votes") or [])

        confirmed = sum(1 for u in users if u.get("attendance") == "confirmed") or len(users)
        quorum = compute_quorum_threshold(confirmed)

        claims_by_sup: dict[int, list[str]] = {}
        for cl in claims:
            claims_by_sup.setdefault(cl["supply_id"], []).append(str(cl["user_email"]).lower())

        ser_supplies = []
        sup_by_act: dict[int, list[dict[str, Any]]] = {}
        for s in supplies:
            item = _serialize_supply_row(s, claims_by_sup.get(s["id"], []))
            ser_supplies.append(item)
            if s.get("activity_id") is not None:
                sup_by_act.setdefault(s["activity_id"], []).append(item)

        votes_by_act: dict[int, tuple[list[str], list[str]]] = {}
        for v in votes:
            up_l, dn_l = votes_by_act.setdefault(v["activity_id"], ([], []))
            (up_l if v["vote_type"] == "up" else dn_l).append(v["user_email"])

        users_by_email = {u["email"].lower(): u["name"] for u in users}
        ser_acts = []
        for a in acts:
            up_l, dn_l = votes_by_act.get(a["id"], ([], []))
            ser_acts.append(
                _serialize_activity_row(
                    act=a,
                    up_votes=up_l,
                    down_votes=dn_l,
                    act_supplies=sup_by_act.get(a["id"], []),
                    confirmed_count=confirmed,
                    users_by_email=users_by_email,
                )
            )

        p_by_car: dict[int, list[dict[str, str]]] = {}
        for p in car_p:
            p_by_car.setdefault(p["car_id"], []).append({"email": p["email"], "name": p["name"]})
        ser_cars = [_serialize_car_row(c, p_by_car.get(c["id"], [])) for c in cars]

        cv_by_sub: dict[int, list[str]] = {}
        for cv in cvotes:
            cv_by_sub.setdefault(cv["submission_id"], []).append(cv["voter_email"])
        ser_subs = [
            _serialize_contest_submission_row(s, cv_by_sub.get(s["id"], []))
            for s in subs
        ]
        ser_subs.sort(key=lambda x: x["votes_count"], reverse=True)

        event_cfg = self._load_event_config_in_cur(conn, cur)
        return {
            "users": users,
            "activities": ser_acts,
            "supplies": ser_supplies,
            "cars": ser_cars,
            "expenses": expenses,
            "contest_submissions": ser_subs,
            "quorum_threshold": quorum,
            "event_config": compute_event_status(event_cfg),
        }

    def _load_event_config_in_cur(self, conn: Any, cur: Any) -> dict[str, Any]:
        try:
            cur.execute("SELECT value FROM public.p26_settings WHERE key = 'event_config'")
            row = cur.fetchone()
            return normalize_event_config(row["value"] if row else None)
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass
            return dict(DEFAULT_EVENT_CONFIG)

    def get_event_config(self) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                return compute_event_status(self._load_event_config_in_cur(conn, cur))

        return self._run_db(_op, autocommit=True)

    def update_event_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS public.p26_settings (
                      key TEXT PRIMARY KEY,
                      value JSONB NOT NULL DEFAULT '{}'::jsonb,
                      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
                cur.execute("SELECT value FROM public.p26_settings WHERE key = 'event_config' FOR UPDATE")
                row = cur.fetchone()
                current = normalize_event_config(row["value"] if row else None)
                for key in ("voting_deadline_iso", "event_start_iso", "voting_override", "super_checked_ids"):
                    if key in payload and payload[key] is not None:
                        current[key] = payload[key]
                normalized = normalize_event_config(current)
                cur.execute(
                    """
                    INSERT INTO public.p26_settings (key, value, updated_at)
                    VALUES ('event_config', %s::jsonb, NOW())
                    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                    """,
                    (json.dumps(normalized),),
                )
                conn.commit()
                return compute_event_status(normalized)

        return self._run_db(_op, autocommit=False)

    def create_activity(self, author_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.p26_activities (title, category, stage, approx_time, author_email)
                    VALUES (%s, %s, %s, %s, %s)
                    RETURNING *
                    """,
                    (
                        payload["title"].strip(),
                        payload.get("category", "Dinámica y Juegos"),
                        payload.get("stage", "stage2"),
                        payload.get("approx_time", "19:00"),
                        author_email.lower(),
                    ),
                )
                act = cur.fetchone()
                cur.execute(
                    "INSERT INTO public.p26_activity_votes (activity_id, user_email, vote_type) VALUES (%s, %s, 'up') ON CONFLICT DO NOTHING",
                    (act["id"], author_email.lower()),
                )
                for sup in payload.get("supplies") or []:
                    sup_name = sup["name"].strip()
                    is_non_edible = is_non_edible_supply(sup_name, bool(sup.get("is_non_edible", False)))
                    cur.execute(
                        """
                        INSERT INTO public.p26_supplies
                          (activity_id, name, qty_hint, target_qty, is_non_edible, estimated_cost_mxn, added_by_email)
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                        """,
                        (
                            act["id"],
                            sup_name,
                            sup.get("qty_hint", ""),
                            int(sup.get("target_qty") or 1),
                            is_non_edible,
                            0 if is_non_edible else int(sup.get("estimated_cost_mxn") or 150),
                            author_email.lower(),
                        ),
                    )
                serialized = self._fetch_and_serialize_activity(cur, act)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def vote_activity(self, activity_id: int, user_email: str, vote_type: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                act = cur.fetchone()
                if not act:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                cur.execute(
                    "SELECT vote_type FROM public.p26_activity_votes WHERE activity_id = %s AND lower(user_email) = lower(%s)",
                    (activity_id, user_email),
                )
                existing = cur.fetchone()
                if existing and existing["vote_type"] == vote_type:
                    cur.execute(
                        "DELETE FROM public.p26_activity_votes WHERE activity_id = %s AND lower(user_email) = lower(%s)",
                        (activity_id, user_email),
                    )
                elif existing:
                    cur.execute(
                        "UPDATE public.p26_activity_votes SET vote_type = %s WHERE activity_id = %s AND lower(user_email) = lower(%s)",
                        (vote_type, activity_id, user_email),
                    )
                else:
                    cur.execute(
                        """
                        INSERT INTO public.p26_activity_votes (activity_id, user_email, vote_type)
                        VALUES (%s, %s, %s)
                        ON CONFLICT (activity_id, user_email) DO UPDATE SET vote_type = EXCLUDED.vote_type
                        """,
                        (activity_id, user_email.lower(), vote_type),
                    )
                cur.execute("SELECT COUNT(*) AS c FROM public.p26_users WHERE attendance = 'confirmed'")
                confirmed = cur.fetchone()["c"] or 11
                cur.execute(
                    """
                    SELECT
                      COUNT(*) FILTER (WHERE vote_type = 'up') AS up_c,
                      COUNT(*) FILTER (WHERE vote_type = 'down') AS dn_c
                    FROM public.p26_activity_votes WHERE activity_id = %s
                    """,
                    (activity_id,),
                )
                vc = cur.fetchone()
                if vc["dn_c"] >= FIXED_REJECT_VOTES and act["decision_status"] != "cancelled":
                    cur.execute(
                        "UPDATE public.p26_activities SET decision_status = 'cancelled', updated_at = NOW() WHERE id = %s RETURNING *",
                        (activity_id,),
                    )
                    act = cur.fetchone()
                elif (
                    act["decision_status"] == "proposed"
                    and not act.get("auto_confirm_locked", False)
                    and (vc["up_c"] - vc["dn_c"]) >= compute_quorum_threshold(confirmed)
                ):
                    cur.execute(
                        "UPDATE public.p26_activities SET decision_status = 'confirmed', updated_at = NOW() WHERE id = %s RETURNING *",
                        (activity_id,),
                    )
                    act = cur.fetchone()
                serialized = self._fetch_and_serialize_activity(cur, act)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def set_activity_status(self, activity_id: int, decision_status: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                if decision_status == "proposed":
                    cur.execute(
                        "UPDATE public.p26_activities SET decision_status = 'proposed', auto_confirm_locked = TRUE, updated_at = NOW() WHERE id = %s RETURNING *",
                        (activity_id,),
                    )
                elif decision_status == "confirmed":
                    cur.execute(
                        "UPDATE public.p26_activities SET decision_status = 'confirmed', auto_confirm_locked = FALSE, updated_at = NOW() WHERE id = %s RETURNING *",
                        (activity_id,),
                    )
                else:
                    cur.execute(
                        "UPDATE public.p26_activities SET decision_status = %s, updated_at = NOW() WHERE id = %s RETURNING *",
                        (decision_status, activity_id),
                    )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                serialized = self._fetch_and_serialize_activity(cur, row)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def update_activity_schedule(
        self,
        activity_id: int,
        stage: str | None,
        approx_time: str | None,
        sort_order: int | None,
        actor_email: str,
        is_admin: bool,
    ) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                existing = cur.fetchone()
                if not existing:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                if not is_admin and existing["author_email"].lower() != actor_email.lower():
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Solo el organizador (Admin) o el creador de esta actividad puede reacomodarla en el horario.",
                    )
                cur.execute(
                    """
                    UPDATE public.p26_activities
                    SET stage = COALESCE(%s, stage),
                        approx_time = COALESCE(%s, approx_time),
                        sort_order = COALESCE(%s, sort_order),
                        updated_at = NOW()
                    WHERE id = %s RETURNING *
                    """,
                    (stage, approx_time, sort_order, activity_id),
                )
                row = cur.fetchone()
                serialized = self._fetch_and_serialize_activity(cur, row)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def delete_activity(self, activity_id: int, actor_email: str, is_admin: bool) -> None:
        def _op(conn: Any) -> None:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                act = cur.fetchone()
                if not act:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                if not is_admin:
                    if act["author_email"].lower() != actor_email.lower():
                        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo el creador o el organizador puede eliminar esta actividad.")
                    cur.execute(
                        "SELECT COUNT(*) AS c FROM public.p26_activity_votes WHERE activity_id = %s AND lower(user_email) <> lower(%s)",
                        (activity_id, actor_email),
                    )
                    if cur.fetchone()["c"] > 0:
                        raise HTTPException(
                            status_code=status.HTTP_403_FORBIDDEN,
                            detail="Esta actividad ya tiene votos de otros amigos y no se puede borrar; solo el organizador puede gestionarla.",
                        )
                cur.execute("DELETE FROM public.p26_activities WHERE id = %s", (activity_id,))
                conn.commit()

        self._run_db(_op, autocommit=False)

    def create_supply(self, added_by_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        name = payload["name"].strip()
        is_non_edible = is_non_edible_supply(name, bool(payload.get("is_non_edible", False)))

        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.p26_supplies
                      (activity_id, name, qty_hint, target_qty, is_non_edible, estimated_cost_mxn, added_by_email)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING *
                    """,
                    (
                        payload.get("activity_id"),
                        name,
                        payload.get("qty_hint", ""),
                        int(payload.get("target_qty") or 1),
                        is_non_edible,
                        0 if is_non_edible else int(payload.get("estimated_cost_mxn") or 150),
                        added_by_email.lower(),
                    ),
                )
                row = cur.fetchone()
                conn.commit()
                return _serialize_supply_row(row, [])

        return self._run_db(_op, autocommit=False)

    def toggle_supply_claim(self, supply_id: int, user_email: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_supplies WHERE id = %s FOR UPDATE", (supply_id,))
                sup = cur.fetchone()
                if not sup:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
                cur.execute(
                    "DELETE FROM public.p26_supply_claims WHERE supply_id = %s AND lower(user_email) = lower(%s) RETURNING supply_id",
                    (supply_id, user_email),
                )
                if not cur.fetchone():
                    cur.execute(
                        """
                        INSERT INTO public.p26_supply_claims (supply_id, user_email)
                        VALUES (%s, %s)
                        ON CONFLICT (supply_id, user_email) DO NOTHING
                        """,
                        (supply_id, user_email.lower()),
                    )
                serialized = self._fetch_and_serialize_supply(cur, sup)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def update_supply(self, supply_id: int, payload: dict[str, Any], actor_email: str, is_admin: bool) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_supplies WHERE id = %s FOR UPDATE", (supply_id,))
                sup = cur.fetchone()
                if not sup:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
                allowed = is_admin or (sup.get("added_by_email") or "").lower() == actor_email.lower()
                if not allowed and sup.get("activity_id"):
                    cur.execute("SELECT author_email FROM public.p26_activities WHERE id = %s", (sup["activity_id"],))
                    act = cur.fetchone()
                    if act and (act.get("author_email") or "").lower() == actor_email.lower():
                        allowed = True
                if not allowed:
                    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien creó este insumo o el organizador puede editarlo.")

                next_name = payload["name"].strip() if payload.get("name") is not None else sup["name"]
                if payload.get("is_non_edible") is not None:
                    next_non_edible = is_non_edible_supply(next_name, bool(payload["is_non_edible"]))
                elif payload.get("name") is not None:
                    next_non_edible = is_non_edible_supply(next_name, bool(sup.get("is_non_edible", False)))
                else:
                    next_non_edible = bool(sup.get("is_non_edible", False))

                if next_non_edible:
                    next_cost = 0
                elif payload.get("estimated_cost_mxn") is not None:
                    next_cost = max(0, int(payload["estimated_cost_mxn"]))
                elif int(sup.get("estimated_cost_mxn") or 0) == 0 and payload.get("is_non_edible") is False:
                    next_cost = 150
                else:
                    next_cost = int(sup.get("estimated_cost_mxn") or 0)

                cur.execute(
                    """
                    UPDATE public.p26_supplies
                    SET name = %s,
                        qty_hint = COALESCE(%s, qty_hint),
                        target_qty = COALESCE(%s, target_qty),
                        is_non_edible = %s,
                        estimated_cost_mxn = %s
                    WHERE id = %s RETURNING *
                    """,
                    (
                        next_name,
                        payload["qty_hint"].strip() if payload.get("qty_hint") is not None else None,
                        max(1, int(payload["target_qty"])) if payload.get("target_qty") is not None else None,
                        next_non_edible,
                        next_cost,
                        supply_id,
                    ),
                )
                row = cur.fetchone()
                serialized = self._fetch_and_serialize_supply(cur, row)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def delete_supply(self, supply_id: int, actor_email: str, is_admin: bool) -> None:
        def _op(conn: Any) -> None:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_supplies WHERE id = %s FOR UPDATE", (supply_id,))
                sup = cur.fetchone()
                if not sup:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
                allowed = is_admin or (sup.get("added_by_email") or "").lower() == actor_email.lower()
                if not allowed and sup.get("activity_id"):
                    cur.execute("SELECT author_email FROM public.p26_activities WHERE id = %s", (sup["activity_id"],))
                    act = cur.fetchone()
                    if act and (act.get("author_email") or "").lower() == actor_email.lower():
                        allowed = True
                if not allowed:
                    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien creó este insumo o el organizador puede eliminarlo.")
                cur.execute("DELETE FROM public.p26_supplies WHERE id = %s", (supply_id,))
                conn.commit()

        self._run_db(_op, autocommit=False)

    def add_board_game(self, activity_id: int, user_email: str, user_name: str, name: str, bring_it: bool = True) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                act = cur.fetchone()
                if not act:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                meta = dict(act.get("metadata") or {})
                games = list(meta.get("boardGames") or [])
                clean_name = name.strip()
                if any((g.get("name") or "").strip().lower() == clean_name.lower() for g in games):
                    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ese juego de mesa ya está en la lista.")
                em = user_email.lower()
                games.append({
                    "id": f"bg_{uuid.uuid4().hex[:8]}",
                    "name": clean_name,
                    "votes": [em],
                    "ownerEmail": em if bring_it else "",
                    "ownerName": user_name if bring_it else "",
                    "addedByEmail": em,
                })
                meta["boardGames"] = games
                cur.execute(
                    "UPDATE public.p26_activities SET metadata = %s::jsonb, updated_at = NOW() WHERE id = %s RETURNING *",
                    (json.dumps(meta), activity_id),
                )
                row = cur.fetchone()
                serialized = self._fetch_and_serialize_activity(cur, row)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def toggle_board_game_vote(self, activity_id: int, game_id: str, user_email: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                act = cur.fetchone()
                if not act:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                meta = dict(act.get("metadata") or {})
                games = list(meta.get("boardGames") or [])
                target = next((g for g in games if str(g.get("id")) == str(game_id)), None)
                if not target:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Juego de mesa no encontrado.")
                em = user_email.lower()
                votes = [str(v).lower() for v in (target.get("votes") or [])]
                target["votes"] = [v for v in votes if v != em] if em in votes else [*votes, em]
                meta["boardGames"] = games
                cur.execute(
                    "UPDATE public.p26_activities SET metadata = %s::jsonb, updated_at = NOW() WHERE id = %s RETURNING *",
                    (json.dumps(meta), activity_id),
                )
                row = cur.fetchone()
                serialized = self._fetch_and_serialize_activity(cur, row)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def toggle_board_game_owner(self, activity_id: int, game_id: str, user_email: str, user_name: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                act = cur.fetchone()
                if not act:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                meta = dict(act.get("metadata") or {})
                games = list(meta.get("boardGames") or [])
                target = next((g for g in games if str(g.get("id")) == str(game_id)), None)
                if not target:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Juego de mesa no encontrado.")
                em = user_email.lower()
                if (target.get("ownerEmail") or "").lower() == em:
                    target["ownerEmail"] = ""
                    target["ownerName"] = ""
                else:
                    target["ownerEmail"] = em
                    target["ownerName"] = user_name
                meta["boardGames"] = games
                cur.execute(
                    "UPDATE public.p26_activities SET metadata = %s::jsonb, updated_at = NOW() WHERE id = %s RETURNING *",
                    (json.dumps(meta), activity_id),
                )
                row = cur.fetchone()
                serialized = self._fetch_and_serialize_activity(cur, row)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def delete_board_game(self, activity_id: int, game_id: str, actor_email: str, is_admin: bool) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                act = cur.fetchone()
                if not act:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                meta = dict(act.get("metadata") or {})
                games = list(meta.get("boardGames") or [])
                target = next((g for g in games if str(g.get("id")) == str(game_id)), None)
                if not target:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Juego de mesa no encontrado.")
                em = actor_email.lower()
                added_by = (target.get("addedByEmail") or "").lower()
                owner_em = (target.get("ownerEmail") or "").lower()
                if not is_admin and added_by != em and not (not added_by and owner_em == em):
                    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien agregó este juego o el organizador puede eliminarlo.")
                meta["boardGames"] = [g for g in games if str(g.get("id")) != str(game_id)]
                cur.execute(
                    "UPDATE public.p26_activities SET metadata = %s::jsonb, updated_at = NOW() WHERE id = %s RETURNING *",
                    (json.dumps(meta), activity_id),
                )
                row = cur.fetchone()
                serialized = self._fetch_and_serialize_activity(cur, row)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def toggle_activity_responsible(self, activity_id: int, user_email: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT responsible_email FROM public.p26_activities WHERE id = %s FOR UPDATE", (activity_id,))
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
                next_em = None if (row.get("responsible_email") or "").lower() == user_email.lower() else user_email.lower()
                cur.execute(
                    "UPDATE public.p26_activities SET responsible_email = %s, updated_at = NOW() WHERE id = %s RETURNING *",
                    (next_em, activity_id),
                )
                updated = cur.fetchone()
                serialized = self._fetch_and_serialize_activity(cur, updated)
                conn.commit()
                return serialized

        return self._run_db(_op, autocommit=False)

    def upsert_car(self, driver_email: str, driver_name: str, payload: dict[str, Any]) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM public.p26_cars WHERE lower(driver_email) = lower(%s) FOR UPDATE", (driver_email,))
                existing = cur.fetchone()
                if existing:
                    cur.execute(
                        "SELECT COUNT(*) AS c FROM public.p26_car_passengers WHERE car_id = %s AND lower(user_email) <> lower(%s)",
                        (existing["id"], driver_email),
                    )
                    current_p = cur.fetchone()["c"]
                    if int(payload["seats"]) < current_p:
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail=f"Ya tienes {current_p} pasajero(s) asignados; no puedes bajar el cupo a {payload['seats']}.",
                        )
                cur.execute("DELETE FROM public.p26_car_passengers WHERE lower(user_email) = lower(%s)", (driver_email,))
                cur.execute(
                    """
                    INSERT INTO public.p26_cars (driver_email, driver_name, seats, vehicle_name, departure_zone, departure_time, notes)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (driver_email) DO UPDATE
                      SET seats = EXCLUDED.seats,
                          vehicle_name = EXCLUDED.vehicle_name,
                          departure_zone = EXCLUDED.departure_zone,
                          departure_time = EXCLUDED.departure_time,
                          notes = EXCLUDED.notes
                    RETURNING *
                    """,
                    (
                        driver_email.lower(),
                        driver_name,
                        payload["seats"],
                        payload.get("vehicle_name", "Auto"),
                        payload.get("departure_zone", "Mérida"),
                        payload.get("departure_time", "Por confirmar"),
                        payload.get("notes", ""),
                    ),
                )
                car = cur.fetchone()
                passengers = self._fetch_car_passengers(cur, car["id"])
                conn.commit()
                return _serialize_car_row(car, passengers)

        return self._run_db(_op, autocommit=False)

    def toggle_car_passenger(self, car_id: int, user_email: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_cars WHERE id = %s FOR UPDATE", (car_id,))
                car = cur.fetchone()
                if not car:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coche no encontrado.")
                if car["driver_email"].lower() == user_email.lower():
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ya eres el conductor de este coche.")
                cur.execute("SELECT id FROM public.p26_cars WHERE lower(driver_email) = lower(%s)", (user_email,))
                if cur.fetchone():
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ya estás registrado como conductor de tu propio coche.")
                cur.execute(
                    "DELETE FROM public.p26_car_passengers WHERE car_id = %s AND lower(user_email) = lower(%s) RETURNING car_id",
                    (car_id, user_email),
                )
                if not cur.fetchone():
                    cur.execute("SELECT COUNT(*) AS c FROM public.p26_car_passengers WHERE car_id = %s", (car_id,))
                    if cur.fetchone()["c"] >= car["seats"]:
                        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este coche ya no tiene asientos disponibles.")
                    cur.execute("DELETE FROM public.p26_car_passengers WHERE lower(user_email) = lower(%s)", (user_email,))
                    cur.execute(
                        """
                        INSERT INTO public.p26_car_passengers (car_id, user_email)
                        VALUES (%s, %s)
                        ON CONFLICT (user_email) DO UPDATE SET car_id = EXCLUDED.car_id
                        """,
                        (car_id, user_email.lower()),
                    )
                passengers = self._fetch_car_passengers(cur, car_id)
                conn.commit()
                return _serialize_car_row(car, passengers)

        return self._run_db(_op, autocommit=False)

    def leave_car_passenger(self, user_email: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM public.p26_car_passengers WHERE lower(user_email) = lower(%s) RETURNING car_id",
                    (user_email,),
                )
                row = cur.fetchone()
                conn.commit()
                return {"left_car_id": row["car_id"] if row else None}

        return self._run_db(_op, autocommit=False)

    def create_expense(self, paid_by_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.p26_expenses
                      (title, amount_mxn, expense_type, category, linked_supply_id, paid_by_email, notes)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING *
                    """,
                    (
                        payload["title"].strip(),
                        round(float(payload["amount_mxn"]), 2),
                        payload.get("expense_type", "community"),
                        payload.get("category", "basics"),
                        payload.get("linked_supply_id"),
                        paid_by_email.lower(),
                        payload.get("notes", ""),
                    ),
                )
                row = cur.fetchone()
                conn.commit()
                return _serialize_expense_row(row)

        return self._run_db(_op, autocommit=False)

    def delete_expense(self, expense_id: int, actor_email: str, is_admin: bool) -> None:
        def _op(conn: Any) -> None:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_expenses WHERE id = %s FOR UPDATE", (expense_id,))
                exp = cur.fetchone()
                if not exp:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gasto no encontrado.")
                if not is_admin and exp["paid_by_email"].lower() != actor_email.lower():
                    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien registró el gasto o el organizador puede eliminarlo.")
                cur.execute("DELETE FROM public.p26_expenses WHERE id = %s", (expense_id,))
                conn.commit()

        self._run_db(_op, autocommit=False)

    def update_attendance(self, user_email: str, attendance: str) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE public.p26_users SET attendance = %s, updated_at = NOW() WHERE lower(email) = lower(%s) RETURNING *",
                    (attendance, user_email),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
                conn.commit()
                return row

        return self._run_db(_op, autocommit=False)

    def update_robot(
        self,
        user_email: str,
        robot_config: dict[str, Any] | None,
        custom_title: str | None,
        aura_color: str | None = None,
    ) -> dict[str, Any]:
        clean_robot = json.dumps(robot_config) if robot_config is not None else None
        clean_title = custom_title.strip() if custom_title is not None else None
        clean_aura = aura_color.strip() if (aura_color is not None and aura_color.strip().startswith("#")) else None

        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.p26_users
                    SET robot_config = COALESCE(%s::jsonb, robot_config),
                        custom_title = COALESCE(%s, custom_title),
                        aura_color = COALESCE(%s, aura_color),
                        updated_at = NOW()
                    WHERE lower(email) = lower(%s) RETURNING *
                    """,
                    (clean_robot, clean_title, clean_aura, user_email),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
                conn.commit()
                return row

        return self._run_db(_op, autocommit=False)

    def upsert_contest_submission(self, author_email: str, name: str, robot_config: dict[str, Any]) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.p26_contest_submissions (author_email, name, robot_config)
                    VALUES (%s, %s, %s::jsonb)
                    ON CONFLICT (author_email) DO UPDATE
                      SET name = EXCLUDED.name, robot_config = EXCLUDED.robot_config
                    RETURNING *
                    """,
                    (author_email.lower(), name.strip(), json.dumps(robot_config)),
                )
                sub = cur.fetchone()
                voters = self._fetch_contest_voters(cur, sub["id"])
                conn.commit()
                return _serialize_contest_submission_row(sub, voters)

        return self._run_db(_op, autocommit=False)

    def vote_contest(self, voter_email: str, submission_id: int) -> dict[str, Any]:
        def _op(conn: Any) -> dict[str, Any]:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.p26_contest_submissions WHERE id = %s FOR UPDATE", (submission_id,))
                sub = cur.fetchone()
                if not sub:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diseño no encontrado.")
                if sub["author_email"].lower() == voter_email.lower():
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No puedes votar por tu propio diseño de Pus.io.")
                cur.execute(
                    """
                    INSERT INTO public.p26_contest_votes (voter_email, submission_id)
                    VALUES (%s, %s)
                    ON CONFLICT (voter_email) DO UPDATE SET submission_id = EXCLUDED.submission_id
                    """,
                    (voter_email.lower(), submission_id),
                )
                voters = self._fetch_contest_voters(cur, submission_id)
                conn.commit()
                return _serialize_contest_submission_row(sub, voters)

        return self._run_db(_op, autocommit=False)
