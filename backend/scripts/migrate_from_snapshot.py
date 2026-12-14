#!/usr/bin/env python3
"""
Migra los datos reales desde el snapshot de posada_sync (supabase_live_*.json)
a las 11 tablas relacionales p26_* de Supabase PostgreSQL.

- Por defecto corre en --dry-run (solo muestra qué se migrará).
- Con --apply inserta/actualiza de forma idempotente usando DATABASE_URL.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

ADMIN_EMAILS = {"titorvc08@gmail.com", "roberto.vargas99@outlook.com"}
RESTRICTED_EMAILS = {"ayorasuasteandresmiguel@gmail.com"}


def resolve_role(email: str) -> str:
    em = email.strip().lower()
    if em in ADMIN_EMAILS:
        return "admin"
    if em in RESTRICTED_EMAILS:
        return "restricted_voter"
    return "member"


def normalize_attendance(val: str | None) -> str:
    v = (val or "pending").strip().lower()
    if v in ("confirmed", "going", "yes"):
        return "confirmed"
    if v in ("seen", "declined", "pending"):
        return v
    return "pending"


def main() -> int:
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
    parser = argparse.ArgumentParser(description="Migra snapshot de posada_sync a tablas p26_*")
    parser.add_argument(
        "snapshot_path",
        type=Path,
        help="Ruta al archivo supabase_live_*.json",
    )
    parser.add_argument("--apply", action="store_true", help="Escribir en Postgres (sin este flag es solo dry-run)")
    args = parser.parse_args()

    if not args.snapshot_path.exists():
        print(f"Snapshot no encontrado: {args.snapshot_path}", file=sys.stderr)
        return 1

    raw = json.loads(args.snapshot_path.read_text(encoding="utf-8"))
    data = raw.get("data") if isinstance(raw.get("data"), dict) else raw

    attendees = data.get("attendees") or []
    cars = data.get("cars") or []
    collabs = data.get("collabs") or []
    additionals = data.get("additionals") or []
    expenses = data.get("expenses") or []

    print("\n================ RESUMEN DE MIGRACIÓN A PUSIO.26 ================")
    print(f"Usuarios     : {len(attendees)}")
    for u in attendees:
        em = (u.get("email") or "").strip().lower()
        print(f"  - {u.get('name'):<14} | {em:<36} | rol={resolve_role(em)}")
    print(f"Coches       : {len(cars)}")
    print(f"Actividades  : {len(collabs)}")
    print(f"Básicos casa : {len(additionals)}")
    print(f"Gastos       : {len(expenses)}")
    print("=================================================================\n")

    if not args.apply:
        print("Modo DRY-RUN: no se escribió nada en Postgres. Usa --apply para migrar.")
        return 0

    db_url = os.getenv("DATABASE_URL", "").strip()
    if not db_url:
        print("Falta DATABASE_URL en backend/.env", file=sys.stderr)
        return 2

    import psycopg

    with psycopg.connect(db_url, autocommit=False) as conn, conn.cursor() as cur:
        unique_palette = [
            "#1F5E43", "#E11D48", "#2563EB", "#D97706", "#7C3AED", "#0D9488",
            "#EA580C", "#4F46E5", "#BE185D", "#0284C7", "#15803D", "#B45309",
            "#9333EA", "#0F766E",
        ]
        known_emails: set[str] = set()
        for idx, u in enumerate(attendees):
            em = (u.get("email") or "").strip().lower()
            if not em:
                continue
            known_emails.add(em)
            cur.execute(
                """
                INSERT INTO public.p26_users (email, name, role, attendance, robot_config, aura_color)
                VALUES (%s, %s, %s, %s, %s::jsonb, %s)
                ON CONFLICT (email) DO UPDATE
                  SET name = EXCLUDED.name,
                      role = EXCLUDED.role,
                      attendance = EXCLUDED.attendance,
                      updated_at = NOW()
                """,
                (
                    em,
                    u.get("name") or em.split("@")[0],
                    resolve_role(em),
                    normalize_attendance(u.get("attendance")),
                    json.dumps(u.get("robot") or {}),
                    u.get("auraColor") or unique_palette[idx % len(unique_palette)],
                ),
            )

        otis_email = "albertocarlos34188@gmail.com"
        known_emails.add(otis_email)
        cur.execute(
            """
            INSERT INTO public.p26_users (email, name, role, attendance, robot_config, aura_color)
            VALUES (%s, 'Otis', 'member', 'confirmed', '{}'::jsonb, '#1F5E43')
            ON CONFLICT (email) DO UPDATE SET name = 'Otis', attendance = 'confirmed', updated_at = NOW()
            """,
            (otis_email,),
        )

        fallback_author = "titorvc08@gmail.com"

        for c in collabs:
            author_em = (c.get("authorEmail") or "").strip().lower()
            if author_em not in known_emails:
                author_em = fallback_author
            stage = c.get("stage") if c.get("stage") in ("stage0", "stage1", "stage2", "stage2b", "stage3") else "stage2"
            st = c.get("decisionStatus") if c.get("decisionStatus") in ("proposed", "confirmed", "cancelled") else "proposed"
            cur.execute(
                """
                INSERT INTO public.p26_activities
                  (legacy_id, title, category, stage, approx_time, decision_status, author_email, sort_order, special_type, metadata)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)
                ON CONFLICT (legacy_id) DO UPDATE
                  SET title = EXCLUDED.title,
                      category = EXCLUDED.category,
                      sort_order = EXCLUDED.sort_order,
                      special_type = EXCLUDED.special_type,
                      metadata = CASE
                        WHEN public.p26_activities.metadata = '{}'::jsonb THEN EXCLUDED.metadata
                        ELSE public.p26_activities.metadata
                      END
                RETURNING id
                """,
                (
                    str(c.get("id")),
                    c.get("title") or "Actividad",
                    c.get("category") or "Dinámica y Juegos",
                    stage,
                    c.get("approxTime") or "19:00",
                    st,
                    author_em,
                    int(c.get("sortOrder") or 100),
                    c.get("specialType") or "",
                    json.dumps({"boardGames": c.get("boardGames") or [], "reels": c.get("reels") or []}),
                ),
            )
            act_id = cur.fetchone()[0]

            for v_em in c.get("votes") or []:
                em_l = str(v_em).strip().lower()
                if em_l in known_emails:
                    cur.execute(
                        "INSERT INTO public.p26_activity_votes (activity_id, user_email, vote_type) VALUES (%s, %s, 'up') ON CONFLICT DO NOTHING",
                        (act_id, em_l),
                    )
            for v_em in c.get("downvotes") or []:
                em_l = str(v_em).strip().lower()
                if em_l in known_emails:
                    cur.execute(
                        "INSERT INTO public.p26_activity_votes (activity_id, user_email, vote_type) VALUES (%s, %s, 'down') ON CONFLICT DO NOTHING",
                        (act_id, em_l),
                    )

            for it in c.get("items") or []:
                leg_id = f"act_{c.get('id')}_{it.get('id') or it.get('name')}"
                cur.execute(
                    """
                    INSERT INTO public.p26_supplies
                      (legacy_id, activity_id, name, qty_hint, target_qty, is_non_edible, estimated_cost_mxn, added_by_email)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (legacy_id) DO NOTHING
                    RETURNING id
                    """,
                    (
                        leg_id,
                        act_id,
                        it.get("name") or "Insumo",
                        it.get("qtyHint") or "",
                        max(1, int(it.get("targetQty") or 1)),
                        bool(it.get("nonEdible") or it.get("isNonEdible")),
                        0 if (it.get("nonEdible") or it.get("isNonEdible")) else 150,
                        author_em,
                    ),
                )
                row_s = cur.fetchone()
                if row_s:
                    sup_id = row_s[0]
                    for cl in it.get("claimers") or []:
                        cl_em = (cl.get("email") if isinstance(cl, dict) else str(cl)).strip().lower()
                        if cl_em in known_emails:
                            cur.execute(
                                "INSERT INTO public.p26_supply_claims (supply_id, user_email) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                                (sup_id, cl_em),
                            )

        for add in additionals:
            leg_id = f"basic_{add.get('id') or add.get('name')}"
            cur.execute(
                """
                INSERT INTO public.p26_supplies
                  (legacy_id, activity_id, name, qty_hint, target_qty, is_non_edible, estimated_cost_mxn, added_by_email)
                VALUES (%s, NULL, %s, %s, %s, FALSE, 150, %s)
                ON CONFLICT (legacy_id) DO NOTHING
                RETURNING id
                """,
                (
                    leg_id,
                    add.get("name") or "Básico",
                    add.get("qtyHint") or "",
                    max(1, int(add.get("targetQty") or 1)),
                    fallback_author,
                ),
            )
            row_s = cur.fetchone()
            if row_s:
                sup_id = row_s[0]
                for cl in add.get("claimers") or []:
                    cl_em = (cl.get("email") if isinstance(cl, dict) else str(cl)).strip().lower()
                    if cl_em in known_emails:
                        cur.execute(
                            "INSERT INTO public.p26_supply_claims (supply_id, user_email) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                            (sup_id, cl_em),
                        )

        for car in cars:
            d_em = (car.get("driverEmail") or "").strip().lower()
            if d_em == "alberto34188@gmail.com" or (car.get("driver") or "").strip().lower() in ("otis", "beto", "carlos alberto"):
                d_em = otis_email
            if d_em not in known_emails:
                continue
            is_otis = d_em == otis_email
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
                RETURNING id
                """,
                (
                    d_em,
                    "Otis" if is_otis else (car.get("driver") or car.get("driverName") or d_em.split("@")[0]),
                    5 if is_otis else max(1, int(car.get("seats") or 4)),
                    "Dayana (Camioneta)" if is_otis else (car.get("model") or "Auto"),
                    car.get("zone") or car.get("route") or car.get("departureZone") or "Mérida",
                    car.get("time") or "Por confirmar",
                    "Conductor VIP · 6 espacios totales" if is_otis else (car.get("notes") or ""),
                ),
            )
            car_id = cur.fetchone()[0]
            for p in car.get("passengers") or []:
                p_em = (p.get("email") if isinstance(p, dict) else str(p)).strip().lower()
                if p_em in known_emails and p_em != d_em:
                    cur.execute(
                        "INSERT INTO public.p26_car_passengers (car_id, user_email) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                        (car_id, p_em),
                    )

        for exp in expenses:
            paid_em = (exp.get("paidByEmail") or exp.get("paid_by_email") or "").strip().lower()
            if paid_em not in known_emails:
                paid_em = fallback_author
            amt = float(exp.get("amount") or exp.get("amount_mxn") or 0)
            if amt <= 0:
                continue
            cur.execute(
                """
                INSERT INTO public.p26_expenses (title, amount_mxn, expense_type, category, paid_by_email, notes)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    (exp.get("title") or "Gasto").strip(),
                    round(amt, 2),
                    exp.get("expenseType") or exp.get("expense_type") or "community",
                    exp.get("category") or "basics",
                    paid_em,
                    exp.get("notes") or "",
                ),
            )

        conn.commit()
    print("Migración aplicada correctamente en Supabase Postgres (tablas p26_*).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
