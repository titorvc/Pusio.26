"""Escáner de tickets de supermercado con Gemini Vision (multimodal) para Pusio.26."""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from ..config import Settings

logger = logging.getLogger("pusio26.receipt")


def _extract_json_obj(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        text = text[start : end + 1]
    parsed = json.loads(text or "{}")
    return parsed if isinstance(parsed, dict) else {}


def scan_receipt_with_gemini(
    image_base64: str,
    mime_type: str,
    supplies_catalog: list[dict[str, Any]],
    settings: Settings,
) -> dict[str, Any]:
    api_key = (settings.gemini_api_key or "").strip()
    if not api_key:
        return {
            "source": "fallback",
            "store": "Súper",
            "total_mxn": 0.0,
            "items": [],
            "matched_supply_ids": [],
            "reason": "GEMINI_API_KEY no configurada en el servidor. Puedes registrar el gasto manualmente.",
        }

    # Limpiar prefijo data:image/...;base64, si viene incluido
    clean_b64 = image_base64.strip()
    if "," in clean_b64 and clean_b64.startswith("data:"):
        header, clean_b64 = clean_b64.split(",", 1)
        if not mime_type and ";" in header:
            mime_type = header.split(":", 1)[1].split(";", 1)[0]
    clean_mime = mime_type or "image/jpeg"

    catalog_text = "\n".join(
        f"- id={s['id']}: {s['name']}" for s in supplies_catalog[:80]
    )

    prompt = (
        "Analiza esta foto de un ticket o lista de compras de supermercado en México.\n"
        "Devuelve SOLO un objeto JSON válido con esta estructura exacta (sin markdown ni texto extra):\n"
        "{\n"
        '  "store": "Nombre de la tienda o Súper",\n'
        '  "total_mxn": 0.0,\n'
        '  "items": [{"name": "Nombre limpio del producto", "amount_mxn": 0.0, "matched_supply_id": null}],\n'
        '  "matched_supply_ids": []\n'
        "}\n"
        "Reglas:\n"
        "- total_mxn debe ser el total pagado en pesos MXN (número).\n"
        "- Si un producto comprado corresponde a alguno de los insumos de la lista de la posada, pon su id entero en matched_supply_id y agrégalo a matched_supply_ids.\n"
        f"Lista actual de insumos de la posada:\n{catalog_text or '(vacía)'}"
    )

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": clean_mime, "data": clean_b64}},
                ]
            }
        ],
        "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
    }

    try:
        with httpx.Client(timeout=25.0) as client:
            resp = client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
        candidates = data.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        raw_text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        parsed = _extract_json_obj(raw_text)

        valid_ids = {int(s["id"]) for s in supplies_catalog if "id" in s}
        raw_items = parsed.get("items") if isinstance(parsed.get("items"), list) else []
        clean_items: list[dict[str, Any]] = []
        matched_set: set[int] = set()

        for it in raw_items[:50]:
            if not isinstance(it, dict) or not it.get("name"):
                continue
            mid = it.get("matched_supply_id")
            try:
                mid_int = int(mid) if mid is not None else None
            except (TypeError, ValueError):
                mid_int = None
            if mid_int not in valid_ids:
                mid_int = None
            if mid_int is not None:
                matched_set.add(mid_int)
            try:
                amt = round(max(0.0, float(it.get("amount_mxn") or 0.0)), 2)
            except (TypeError, ValueError):
                amt = 0.0
            clean_items.append(
                {
                    "name": str(it["name"]).strip()[:100],
                    "amount_mxn": amt,
                    "matched_supply_id": mid_int,
                }
            )

        for mid in parsed.get("matched_supply_ids") or []:
            try:
                mid_int = int(mid)
                if mid_int in valid_ids:
                    matched_set.add(mid_int)
            except (TypeError, ValueError):
                continue

        try:
            total_mxn = round(max(0.0, float(parsed.get("total_mxn") or 0.0)), 2)
        except (TypeError, ValueError):
            total_mxn = 0.0
        if total_mxn <= 0 and clean_items:
            total_mxn = round(sum(i["amount_mxn"] for i in clean_items), 2)

        return {
            "source": "gemini",
            "store": str(parsed.get("store") or "Súper").strip()[:60],
            "total_mxn": total_mxn,
            "items": clean_items,
            "matched_supply_ids": sorted(matched_set),
            "reason": "",
        }
    except Exception as exc:
        logger.warning("Gemini receipt scan failed: %s", exc)
        return {
            "source": "fallback",
            "store": "Súper",
            "total_mxn": 0.0,
            "items": [],
            "matched_supply_ids": [],
            "reason": f"No se pudo leer el ticket automáticamente ({type(exc).__name__}). Registra el total manualmente.",
        }
