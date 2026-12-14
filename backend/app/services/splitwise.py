"""Calculadora Splitwise (liquidación mínima) y equidad cromática para Pusio.26."""

from __future__ import annotations

from typing import Any

from ..config import chromatic_progress_tier, is_non_edible_supply


def compute_settlement_and_equity(
    users: list[dict[str, Any]],
    expenses: list[dict[str, Any]],
    supplies: list[dict[str, Any]],
    activities: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Calcula:
    - Total comunitario real + estimado por persona (SOLO básicos + actividades confirmadas)
    - Balance neto por participante y lista de transferencias mínimas (Splitwise)
    - Avance cromático de equidad por usuario
    """
    active_users = [u for u in users if u.get("attendance") != "declined"]
    if not active_users:
        active_users = list(users)
    active_count = max(1, len(active_users))

    community_expenses = [e for e in expenses if e.get("expense_type", "community") == "community"]
    total_community_real = round(sum(float(e.get("amount_mxn") or 0) for e in community_expenses), 2)
    real_per_person = round(total_community_real / active_count, 2)

    activity_title_by_id = {
        a.get("id"): a.get("title") or "Actividad"
        for a in (activities or [])
    }
    user_name_by_email = {
        str(u["email"]).lower(): u.get("name") or u["email"]
        for u in users
    }
    confirmed_activity_ids = {
        a.get("id")
        for a in (activities or [])
        if a.get("decision_status") == "confirmed"
    }
    eligible_supplies = [
        s for s in supplies
        if s.get("activity_id") is None or s.get("activity_id") in confirmed_activity_ids
    ]

    estimated_items = []
    for s in eligible_supplies:
        if is_non_edible_supply(s.get("name", ""), bool(s.get("is_non_edible"))):
            continue
        cost = int(s.get("estimated_cost_mxn") or 0)
        if cost <= 0:
            continue
        claimers_list = [str(em).lower() for em in (s.get("claimers") or [])]
        estimated_items.append({
            "id": s.get("id"),
            "name": s.get("name") or "Insumo",
            "qty_hint": s.get("qty_hint") or "",
            "estimated_cost_mxn": cost,
            "source_label": activity_title_by_id.get(s.get("activity_id"), "Básico de casa") if s.get("activity_id") is not None else "Básico de casa",
            "claimers": [user_name_by_email.get(em, em) for em in claimers_list],
            "claimer_emails": claimers_list,
        })

    estimated_total = sum(it["estimated_cost_mxn"] for it in estimated_items)
    estimated_per_person = round(estimated_total / active_count, 2)

    paid_by_email: dict[str, float] = {str(u["email"]).lower(): 0.0 for u in active_users}
    for exp in community_expenses:
        em = str(exp.get("paid_by_email") or "").lower()
        if em in paid_by_email:
            paid_by_email[em] = round(paid_by_email[em] + float(exp.get("amount_mxn") or 0), 2)

    claimed_est_by_email: dict[str, float] = {str(u["email"]).lower(): 0.0 for u in active_users}
    for s in eligible_supplies:
        if is_non_edible_supply(s.get("name", ""), bool(s.get("is_non_edible"))):
            continue
        claimers = s.get("claimers") or []
        if not claimers:
            continue
        share = float(s.get("estimated_cost_mxn") or 0) / max(1, len(claimers))
        for em in claimers:
            em_l = str(em).lower()
            if em_l in claimed_est_by_email:
                claimed_est_by_email[em_l] += share

    reference_share = real_per_person if total_community_real > 0 else estimated_per_person

    balances = []
    creditors = []
    debtors = []
    for u in active_users:
        em = str(u["email"]).lower()
        paid = round(paid_by_email.get(em, 0.0), 2)
        net = round(paid - real_per_person, 2)
        claimed_est = round(claimed_est_by_email.get(em, 0.0), 2)
        effective_contrib = paid if total_community_real > 0 else claimed_est
        equity_pct = (
            min(100.0, round((effective_contrib / reference_share) * 100.0, 1))
            if reference_share > 0
            else (100.0 if effective_contrib > 0 else 0.0)
        )
        balances.append({
            "email": em,
            "name": u["name"],
            "paid_mxn": paid,
            "claimed_estimated_mxn": claimed_est,
            "fair_share_mxn": real_per_person,
            "net_balance_mxn": net,
            "equity_pct": equity_pct,
            "chromatic_tier": chromatic_progress_tier(equity_pct),
        })
        if net > 0.5:
            creditors.append([em, u["name"], net])
        elif net < -0.5:
            debtors.append([em, u["name"], -net])

    creditors.sort(key=lambda x: x[2], reverse=True)
    debtors.sort(key=lambda x: x[2], reverse=True)

    transfers = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        d_em, d_name, d_amt = debtors[i]
        c_em, c_name, c_amt = creditors[j]
        pay = round(min(d_amt, c_amt), 2)
        if pay >= 1.0:
            transfers.append({
                "from_email": d_em,
                "from_name": d_name,
                "to_email": c_em,
                "to_name": c_name,
                "amount_mxn": pay,
            })
        debtors[i][2] = round(d_amt - pay, 2)
        creditors[j][2] = round(c_amt - pay, 2)
        if debtors[i][2] < 0.5:
            i += 1
        if creditors[j][2] < 0.5:
            j += 1

    return {
        "active_count": active_count,
        "total_community_real_mxn": total_community_real,
        "real_per_person_mxn": real_per_person,
        "estimated_total_mxn": estimated_total,
        "estimated_per_person_mxn": estimated_per_person,
        "estimated_items": estimated_items,
        "balances": balances,
        "transfers": transfers,
    }
