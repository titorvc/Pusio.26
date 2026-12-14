"""Capa de persistencia atómica para Pusio.26 (MemoryRepository para pruebas/dev y PostgresRepository para Supabase)."""

from __future__ import annotations

import json
import os
import threading
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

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


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class MemoryRepository:
    """Repositorio atómico en memoria (ideal para pytest y pruebas locales sin DB externa)."""

    def __init__(self, state_file: str | None = None) -> None:
        self.state_file = Path(state_file) if state_file else None
        self._lock = threading.Lock()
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
        self._seq = 100

    def load_persisted_state(self) -> bool:
        """Carga el estado persistido en disco local si existe."""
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
        u = self.users.get(email.strip().lower())
        return deepcopy(u) if u else None

    def list_users(self) -> list[dict[str, Any]]:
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
        return deepcopy(list(reversed(self.audit_log[-limit:])))

    def _confirmed_count(self) -> int:
        c = sum(1 for u in self.users.values() if u.get("attendance") == "confirmed")
        return c if c > 0 else len(self.users)

    def _serialize_activity(self, act: dict[str, Any]) -> dict[str, Any]:
        aid = act["id"]
        up = sorted([em for (a, em), vt in self.activity_votes.items() if a == aid and vt == "up"])
        down = sorted([em for (a, em), vt in self.activity_votes.items() if a == aid and vt == "down"])
        quorum = compute_quorum_threshold(self._confirmed_count())
        net = max(0, len(up) - len(down))
        pct = min(100.0, round((net / quorum) * 100.0, 1)) if quorum > 0 else 0.0
        act_supplies = [self._serialize_supply(s) for s in self.supplies.values() if s["activity_id"] == aid]
        if act_supplies:
            total_slots = sum(max(1, int(s.get("target_qty") or 1)) for s in act_supplies)
            covered_slots = sum(min(len(s.get("claimers") or []), max(1, int(s.get("target_qty") or 1))) for s in act_supplies)
            supply_pct = min(100.0, round((covered_slots / total_slots) * 100.0, 1))
        else:
            supply_pct = 100.0 if act["decision_status"] == "confirmed" else 0.0
        is_confirmed = act["decision_status"] == "confirmed"
        progress_phase = "supplies" if is_confirmed else "votes"
        tier = chromatic_progress_tier(supply_pct) if is_confirmed else vote_progress_tier(net)
        resp_em = (act.get("responsible_email") or "").lower()
        resp_name = self.users[resp_em]["name"] if resp_em and resp_em in self.users else ""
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

    def _serialize_supply(self, sup: dict[str, Any]) -> dict[str, Any]:
        sid = sup["id"]
        claimers = sorted([em for (s, em) in self.supply_claims if s == sid])
        target = max(1, int(sup.get("target_qty") or 1))
        pct = min(100.0, round((len(claimers) / target) * 100.0, 1))
        return {
            **deepcopy(sup),
            "claimers": claimers,
            "coverage_pct": pct,
            "chromatic_tier": chromatic_progress_tier(pct),
        }

    def get_bootstrap_state(self) -> dict[str, Any]:
        activities = [
            self._serialize_activity(a)
            for a in sorted(self.activities.values(), key=lambda x: (x["stage"], x["sort_order"], x["id"]))
        ]
        supplies = [self._serialize_supply(s) for s in self.supplies.values()]
        cars = []
        for car in self.cars.values():
            cid = car["id"]
            passengers = [
                {"email": em, "name": self.users[em]["name"]}
                for em, c_id in self.car_passengers.items()
                if c_id == cid and em in self.users
            ]
            cars.append({**deepcopy(car), "passengers": passengers})
        subs = []
        for sub in self.contest_submissions.values():
            sid = sub["id"]
            voters = [em for em, s_id in self.contest_votes.items() if s_id == sid]
            subs.append({**deepcopy(sub), "votes_count": len(voters), "voters": sorted(voters)})
        subs.sort(key=lambda s: s["votes_count"], reverse=True)
        return {
            "users": self.list_users(),
            "activities": activities,
            "supplies": supplies,
            "cars": cars,
            "expenses": [deepcopy(e) for e in self.expenses.values()],
            "contest_submissions": subs,
            "quorum_threshold": compute_quorum_threshold(self._confirmed_count()),
        }

    # --- Activities ---
    def create_activity(self, author_email: str, payload: dict[str, Any]) -> dict[str, Any]:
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
        sup = self.supplies.get(supply_id)
        if not sup:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
        if not self._can_edit_supply(sup, actor_email, is_admin):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien creó este insumo o el organizador puede editarlo.")
        if payload.get("name") is not None:
            sup["name"] = payload["name"].strip()
        if payload.get("qty_hint") is not None:
            sup["qty_hint"] = payload["qty_hint"].strip()
        if payload.get("target_qty") is not None:
            sup["target_qty"] = max(1, int(payload["target_qty"]))
        if payload.get("is_non_edible") is not None:
            sup["is_non_edible"] = bool(payload["is_non_edible"])
            if sup["is_non_edible"]:
                sup["estimated_cost_mxn"] = 0
            elif sup.get("estimated_cost_mxn", 0) == 0 and payload.get("estimated_cost_mxn") is None:
                sup["estimated_cost_mxn"] = 150
        if payload.get("estimated_cost_mxn") is not None:
            sup["estimated_cost_mxn"] = 0 if sup.get("is_non_edible") else max(0, int(payload["estimated_cost_mxn"]))
        self._save_state()
        return self._serialize_supply(sup)

    def delete_supply(self, supply_id: int, actor_email: str, is_admin: bool) -> None:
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
        em = driver_email.lower()
        # Si era pasajero de otro coche, se libera su asiento al volverse conductor
        self.car_passengers.pop(em, None)
        existing = next((c for c in self.cars.values() if c["driver_email"] == em), None)
        if existing:
            current_p = sum(1 for cid in self.car_passengers.values() if cid == existing["id"])
            if int(payload["seats"]) < current_p:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Ya tienes {current_p} pasajero(s) asignados; no puedes bajar el cupo a {payload['seats']}.",
                )
            existing.update({
                "seats": payload["seats"],
                "vehicle_name": payload.get("vehicle_name", existing.get("vehicle_name", "Auto")),
                "departure_zone": payload.get("departure_zone", "Mérida"),
                "departure_time": payload.get("departure_time", existing.get("departure_time", "Por confirmar")),
                "notes": payload.get("notes", ""),
            })
            self._save_state()
            return deepcopy(existing)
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
        return deepcopy(car)

    def toggle_car_passenger(self, car_id: int, user_email: str) -> dict[str, Any]:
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
        passengers = [
            {"email": u_em, "name": self.users[u_em]["name"]}
            for u_em, cid in self.car_passengers.items()
            if cid == car_id and u_em in self.users
        ]
        self._save_state()
        return {**deepcopy(car), "passengers": passengers}

    # --- Expenses ---
    def create_expense(self, paid_by_email: str, payload: dict[str, Any]) -> dict[str, Any]:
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
        return deepcopy(exp)

    def delete_expense(self, expense_id: int, actor_email: str, is_admin: bool) -> None:
        exp = self.expenses.get(expense_id)
        if not exp:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gasto no encontrado.")
        if not is_admin and exp["paid_by_email"] != actor_email.lower():
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien registró el gasto o el organizador puede eliminarlo.")
        del self.expenses[expense_id]
        self._save_state()

    # --- Group & Contest ---
    def update_attendance(self, user_email: str, attendance: str) -> dict[str, Any]:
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
        em = author_email.lower()
        existing = next((s for s in self.contest_submissions.values() if s["author_email"] == em), None)
        if existing:
            existing["name"] = name.strip()
            existing["robot_config"] = deepcopy(robot_config)
            self._save_state()
            return deepcopy(existing)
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
        return deepcopy(sub)

    def vote_contest(self, voter_email: str, submission_id: int) -> dict[str, Any]:
        sub = self.contest_submissions.get(submission_id)
        if not sub:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diseño no encontrado.")
        if sub["author_email"].lower() == voter_email.lower():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No puedes votar por tu propio diseño de Pus.io.")
        self.contest_votes[voter_email.lower()] = submission_id
        voters = [em for em, sid in self.contest_votes.items() if sid == submission_id]
        self._save_state()
        return {**deepcopy(sub), "votes_count": len(voters), "voters": sorted(voters)}

    # --- Admin ---
    def set_user_role(self, target_email: str, new_role: str) -> dict[str, Any]:
        u = self.users.get(target_email.strip().lower())
        if not u:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
        u["role"] = new_role
        self._save_state()
        return deepcopy(u)

    def seed_from_snapshot_file(self, snapshot_path: str) -> bool:
        """Precarga los datos reales del snapshot local en modo memory (solo para desarrollo local)."""
        from pathlib import Path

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


class PostgresRepository:
    """Repositorio PostgreSQL atómico sobre Supabase (psycopg v3)."""

    def __init__(self, database_url: str) -> None:
        if not database_url:
            raise RuntimeError("DATABASE_URL es obligatorio cuando STORAGE_BACKEND=postgres")
        self.database_url = database_url

    def _connect(self, autocommit: bool = True):
        import psycopg
        from psycopg.rows import dict_row

        return psycopg.connect(
            self.database_url,
            row_factory=dict_row,
            autocommit=autocommit,
            prepare_threshold=None,
            connect_timeout=8,
        )

    def ping(self) -> bool:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT 1 AS ok")
            row = cur.fetchone()
            return bool(row and row.get("ok") == 1)

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_users WHERE lower(email) = lower(%s)", (email,))
            return cur.fetchone()

    def list_users(self) -> list[dict[str, Any]]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_users ORDER BY id ASC")
            return list(cur.fetchall())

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
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.p26_audit_log
                  (actor_email, actor_role, action, target_type, target_id, allowed, detail)
                VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
                """,
                (actor_email.lower(), actor_role, action, target_type, str(target_id), allowed, json.dumps(detail or {})),
            )

    def list_audit_log(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_audit_log ORDER BY id DESC LIMIT %s", (limit,))
            return list(cur.fetchall())

    def set_user_role(self, target_email: str, new_role: str) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "UPDATE public.p26_users SET role = %s, updated_at = NOW() WHERE lower(email) = lower(%s) RETURNING *",
                (new_role, target_email),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
            return row

    def get_bootstrap_state(self) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_users ORDER BY id ASC")
            users = list(cur.fetchall())
            cur.execute("SELECT * FROM public.p26_activities ORDER BY stage, sort_order, id")
            acts = list(cur.fetchall())
            cur.execute("SELECT activity_id, user_email, vote_type FROM public.p26_activity_votes")
            votes = list(cur.fetchall())
            cur.execute("SELECT * FROM public.p26_supplies ORDER BY id ASC")
            supplies = list(cur.fetchall())
            cur.execute("SELECT supply_id, user_email FROM public.p26_supply_claims")
            claims = list(cur.fetchall())
            cur.execute("SELECT * FROM public.p26_cars ORDER BY id ASC")
            cars = list(cur.fetchall())
            cur.execute(
                """
                SELECT cp.car_id, cp.user_email AS email, u.name
                FROM public.p26_car_passengers cp
                JOIN public.p26_users u ON lower(u.email) = lower(cp.user_email)
                """
            )
            car_p = list(cur.fetchall())
            cur.execute("SELECT * FROM public.p26_expenses ORDER BY created_at DESC")
            expenses = list(cur.fetchall())
            cur.execute("SELECT * FROM public.p26_contest_submissions ORDER BY id ASC")
            subs = list(cur.fetchall())
            cur.execute("SELECT submission_id, voter_email FROM public.p26_contest_votes")
            cvotes = list(cur.fetchall())

        confirmed = sum(1 for u in users if u.get("attendance") == "confirmed") or len(users)
        quorum = compute_quorum_threshold(confirmed)

        claims_by_sup: dict[int, list[str]] = {}
        for cl in claims:
            claims_by_sup.setdefault(cl["supply_id"], []).append(cl["user_email"])

        ser_supplies = []
        sup_by_act: dict[int, list[dict[str, Any]]] = {}
        for s in supplies:
            cl_list = sorted(claims_by_sup.get(s["id"], []))
            pct = min(100.0, round((len(cl_list) / max(1, s["target_qty"])) * 100.0, 1))
            item = {**s, "claimers": cl_list, "coverage_pct": pct, "chromatic_tier": chromatic_progress_tier(pct)}
            ser_supplies.append(item)
            if s["activity_id"] is not None:
                sup_by_act.setdefault(s["activity_id"], []).append(item)

        votes_by_act: dict[int, tuple[list[str], list[str]]] = {}
        for v in votes:
            up_l, dn_l = votes_by_act.setdefault(v["activity_id"], ([], []))
            (up_l if v["vote_type"] == "up" else dn_l).append(v["user_email"])

        users_by_email = {u["email"].lower(): u["name"] for u in users}
        ser_acts = []
        for a in acts:
            up_l, dn_l = votes_by_act.get(a["id"], ([], []))
            net = max(0, len(up_l) - len(dn_l))
            pct = min(100.0, round((net / quorum) * 100.0, 1)) if quorum > 0 else 0.0
            act_sups = sup_by_act.get(a["id"], [])
            if act_sups:
                total_slots = sum(max(1, int(s.get("target_qty") or 1)) for s in act_sups)
                covered_slots = sum(min(len(s.get("claimers") or []), max(1, int(s.get("target_qty") or 1))) for s in act_sups)
                supply_pct = min(100.0, round((covered_slots / total_slots) * 100.0, 1))
            else:
                supply_pct = 100.0 if a["decision_status"] == "confirmed" else 0.0
            is_confirmed = a["decision_status"] == "confirmed"
            resp_em = (a.get("responsible_email") or "").lower()
            ser_acts.append({
                **a,
                "auto_confirm_locked": bool(a.get("auto_confirm_locked", False)),
                "responsible_email": resp_em or None,
                "responsible_name": users_by_email.get(resp_em, ""),
                "votes": sorted(up_l),
                "downvotes": sorted(dn_l),
                "quorum_target": quorum,
                "quorum_pct": pct,
                "supply_coverage_pct": supply_pct,
                "progress_phase": "supplies" if is_confirmed else "votes",
                "chromatic_tier": chromatic_progress_tier(supply_pct) if is_confirmed else vote_progress_tier(net),
                "supplies": act_sups,
            })

        p_by_car: dict[int, list[dict[str, str]]] = {}
        for p in car_p:
            p_by_car.setdefault(p["car_id"], []).append({"email": p["email"], "name": p["name"]})
        ser_cars = [{**c, "passengers": p_by_car.get(c["id"], [])} for c in cars]

        cv_by_sub: dict[int, list[str]] = {}
        for cv in cvotes:
            cv_by_sub.setdefault(cv["submission_id"], []).append(cv["voter_email"])
        ser_subs = [
            {**s, "votes_count": len(cv_by_sub.get(s["id"], [])), "voters": sorted(cv_by_sub.get(s["id"], []))}
            for s in subs
        ]
        ser_subs.sort(key=lambda x: x["votes_count"], reverse=True)

        return {
            "users": users,
            "activities": ser_acts,
            "supplies": ser_supplies,
            "cars": ser_cars,
            "expenses": expenses,
            "contest_submissions": ser_subs,
            "quorum_threshold": quorum,
        }

    def create_activity(self, author_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._connect(autocommit=False) as conn, conn.cursor() as cur:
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
                is_non_edible = bool(sup.get("is_non_edible", False))
                cur.execute(
                    """
                    INSERT INTO public.p26_supplies
                      (activity_id, name, qty_hint, target_qty, is_non_edible, estimated_cost_mxn, added_by_email)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        act["id"],
                        sup["name"].strip(),
                        sup.get("qty_hint", ""),
                        int(sup.get("target_qty") or 1),
                        is_non_edible,
                        0 if is_non_edible else int(sup.get("estimated_cost_mxn") or 150),
                        author_email.lower(),
                    ),
                )
            conn.commit()
            return act

    def vote_activity(self, activity_id: int, user_email: str, vote_type: str) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_activities WHERE id = %s", (activity_id,))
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
            return act

    def set_activity_status(self, activity_id: int, decision_status: str) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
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
            return row

    def update_activity_schedule(
        self,
        activity_id: int,
        stage: str | None,
        approx_time: str | None,
        sort_order: int | None,
        actor_email: str,
        is_admin: bool,
    ) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_activities WHERE id = %s", (activity_id,))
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
            return cur.fetchone()

    def delete_activity(self, activity_id: int, actor_email: str, is_admin: bool) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_activities WHERE id = %s", (activity_id,))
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

    def create_supply(self, added_by_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        name = payload["name"].strip()
        is_non_edible = is_non_edible_supply(name, bool(payload.get("is_non_edible", False)))
        with self._connect() as conn, conn.cursor() as cur:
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
            return cur.fetchone()

    def toggle_supply_claim(self, supply_id: int, user_email: str) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_supplies WHERE id = %s", (supply_id,))
            sup = cur.fetchone()
            if not sup:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Insumo no encontrado.")
            cur.execute(
                "DELETE FROM public.p26_supply_claims WHERE supply_id = %s AND lower(user_email) = lower(%s) RETURNING supply_id",
                (supply_id, user_email),
            )
            if not cur.fetchone():
                cur.execute(
                    "INSERT INTO public.p26_supply_claims (supply_id, user_email) VALUES (%s, %s)",
                    (supply_id, user_email.lower()),
                )
            return sup

    def update_supply(self, supply_id: int, payload: dict[str, Any], actor_email: str, is_admin: bool) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_supplies WHERE id = %s", (supply_id,))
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
            next_non_edible = bool(payload["is_non_edible"]) if payload.get("is_non_edible") is not None else bool(sup["is_non_edible"])
            next_cost = (
                0 if next_non_edible
                else (max(0, int(payload["estimated_cost_mxn"])) if payload.get("estimated_cost_mxn") is not None else (150 if sup["estimated_cost_mxn"] == 0 and payload.get("is_non_edible") is False else sup["estimated_cost_mxn"]))
            )
            cur.execute(
                """
                UPDATE public.p26_supplies
                SET name = COALESCE(%s, name),
                    qty_hint = COALESCE(%s, qty_hint),
                    target_qty = COALESCE(%s, target_qty),
                    is_non_edible = %s,
                    estimated_cost_mxn = %s
                WHERE id = %s RETURNING *
                """,
                (
                    payload["name"].strip() if payload.get("name") is not None else None,
                    payload["qty_hint"].strip() if payload.get("qty_hint") is not None else None,
                    max(1, int(payload["target_qty"])) if payload.get("target_qty") is not None else None,
                    next_non_edible,
                    next_cost,
                    supply_id,
                ),
            )
            return cur.fetchone()

    def delete_supply(self, supply_id: int, actor_email: str, is_admin: bool) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_supplies WHERE id = %s", (supply_id,))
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

    def add_board_game(self, activity_id: int, user_email: str, user_name: str, name: str, bring_it: bool = True) -> dict[str, Any]:
        with self._connect(autocommit=False) as conn, conn.cursor() as cur:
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
            conn.commit()
            return row

    def toggle_board_game_vote(self, activity_id: int, game_id: str, user_email: str) -> dict[str, Any]:
        with self._connect(autocommit=False) as conn, conn.cursor() as cur:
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
            conn.commit()
            return row

    def toggle_board_game_owner(self, activity_id: int, game_id: str, user_email: str, user_name: str) -> dict[str, Any]:
        with self._connect(autocommit=False) as conn, conn.cursor() as cur:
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
            conn.commit()
            return row

    def delete_board_game(self, activity_id: int, game_id: str, actor_email: str, is_admin: bool) -> dict[str, Any]:
        with self._connect(autocommit=False) as conn, conn.cursor() as cur:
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
            conn.commit()
            return row

    def toggle_activity_responsible(self, activity_id: int, user_email: str) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT responsible_email FROM public.p26_activities WHERE id = %s", (activity_id,))
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Actividad no encontrada.")
            next_em = None if (row.get("responsible_email") or "").lower() == user_email.lower() else user_email.lower()
            cur.execute(
                "UPDATE public.p26_activities SET responsible_email = %s, updated_at = NOW() WHERE id = %s RETURNING *",
                (next_em, activity_id),
            )
            return cur.fetchone()

    def upsert_car(self, driver_email: str, driver_name: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT id FROM public.p26_cars WHERE lower(driver_email) = lower(%s)", (driver_email,))
            existing = cur.fetchone()
            if existing:
                cur.execute("SELECT COUNT(*) AS c FROM public.p26_car_passengers WHERE car_id = %s", (existing["id"],))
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
            return cur.fetchone()

    def toggle_car_passenger(self, car_id: int, user_email: str) -> dict[str, Any]:
        with self._connect(autocommit=False) as conn, conn.cursor() as cur:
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
                cur.execute("INSERT INTO public.p26_car_passengers (car_id, user_email) VALUES (%s, %s)", (car_id, user_email.lower()))
            conn.commit()
            return car

    def create_expense(self, paid_by_email: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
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
            return cur.fetchone()

    def delete_expense(self, expense_id: int, actor_email: str, is_admin: bool) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_expenses WHERE id = %s", (expense_id,))
            exp = cur.fetchone()
            if not exp:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gasto no encontrado.")
            if not is_admin and exp["paid_by_email"].lower() != actor_email.lower():
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Solo quien registró el gasto o el organizador puede eliminarlo.")
            cur.execute("DELETE FROM public.p26_expenses WHERE id = %s", (expense_id,))

    def update_attendance(self, user_email: str, attendance: str) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "UPDATE public.p26_users SET attendance = %s, updated_at = NOW() WHERE lower(email) = lower(%s) RETURNING *",
                (attendance, user_email),
            )
            return cur.fetchone()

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
        with self._connect() as conn, conn.cursor() as cur:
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
            return cur.fetchone()

    def upsert_contest_submission(self, author_email: str, name: str, robot_config: dict[str, Any]) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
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
            return cur.fetchone()

    def vote_contest(self, voter_email: str, submission_id: int) -> dict[str, Any]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM public.p26_contest_submissions WHERE id = %s", (submission_id,))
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
            return sub
