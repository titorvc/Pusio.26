"""Sugeridor inteligente de insumos usando Gemini Interactions API (gemini-3.8-flash) con fallback local."""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from ..config import Settings, is_non_edible_supply

logger = logging.getLogger("pusio26.gemini")

FALLBACK_PRESETS: list[tuple[tuple[str, ...], list[dict[str, Any]]]] = [
    (
        ("taco", "pastor", "taquiza", "asada", "carne", "parrilla"),
        [
            {"name": "Carne para asar / pastor", "qty_hint": "2.5 kg", "target_qty": 2, "is_non_edible": False, "estimated_cost_mxn": 650},
            {"name": "Tortillas, limones y cilantro", "qty_hint": "2 kg + limones", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 180},
            {"name": "Carbón e iniciador", "qty_hint": "2 bolsas", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 160},
            {"name": "Salsas y guacamole", "qty_hint": "Para 12 pers.", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 200},
        ],
    ),
    (
        ("hamburguesa", "burger"),
        [
            {"name": "Carne para hamburguesa y tocino", "qty_hint": "15 piezas", "target_qty": 2, "is_non_edible": False, "estimated_cost_mxn": 500},
            {"name": "Pan brioche y queso americano", "qty_hint": "2 paquetes", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 240},
            {"name": "Verduras, aderezos y papas", "qty_hint": "Para 12 pers.", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 220},
        ],
    ),
    (
        ("xbox", "playstation", "ps5", "smash", "mario", "switch", "consola", "fifa", "retas"),
        [
            {"name": "Consola con juegos instalados + cables", "qty_hint": "1 equipo", "target_qty": 1, "is_non_edible": True, "estimated_cost_mxn": 0},
            {"name": "Controles extra (mín. 4 mandos)", "qty_hint": "4 controles", "target_qty": 2, "is_non_edible": True, "estimated_cost_mxn": 0},
            {"name": "Cable HDMI + extensión eléctrica", "qty_hint": "1 set", "target_qty": 1, "is_non_edible": True, "estimated_cost_mxn": 0},
            {"name": "Botanas para las retas", "qty_hint": "3 bolsas", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 180},
        ],
    ),
    (
        ("peli", "cine", "terror", "proyec"),
        [
            {"name": "Proyector + cable HDMI / bocina", "qty_hint": "1 equipo", "target_qty": 1, "is_non_edible": True, "estimated_cost_mxn": 0},
            {"name": "Laptop o reproductor con la película", "qty_hint": "1 equipo", "target_qty": 1, "is_non_edible": True, "estimated_cost_mxn": 0},
            {"name": "Palomitas y dulces", "qty_hint": "Para 12 pers.", "target_qty": 2, "is_non_edible": False, "estimated_cost_mxn": 220},
        ],
    ),
    (
        ("dj", "musica", "música", "set", "karaoke"),
        [
            {"name": "Controladora DJ / laptop / cables", "qty_hint": "1 equipo", "target_qty": 1, "is_non_edible": True, "estimated_cost_mxn": 0},
            {"name": "Bocina amplificada y extensión", "qty_hint": "1 set", "target_qty": 1, "is_non_edible": True, "estimated_cost_mxn": 0},
        ],
    ),
]


def _local_fallback(title: str, category: str, guest_count: int) -> list[dict[str, Any]]:
    lower = title.lower()
    for keywords, items in FALLBACK_PRESETS:
        if any(k in lower for k in keywords):
            return [dict(item) for item in items]

    is_food = "comida" in category.lower() or "bebida" in category.lower()
    if is_food:
        return [
            {"name": f"Ingrediente principal ({title})", "qty_hint": f"Para {guest_count} pers.", "target_qty": 2, "is_non_edible": False, "estimated_cost_mxn": 400},
            {"name": "Salsas y acompañamientos", "qty_hint": f"Para {guest_count} pers.", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 180},
        ]
    return [
        {"name": f"Material / equipo para {title}", "qty_hint": "1 set", "target_qty": 1, "is_non_edible": True, "estimated_cost_mxn": 0},
        {"name": "Premio o botana ligera", "qty_hint": "Opcional", "target_qty": 1, "is_non_edible": False, "estimated_cost_mxn": 150},
    ]


def _clean_items(parsed: Any) -> list[dict[str, Any]]:
    if not isinstance(parsed, list):
        return []
    cleaned = []
    for item in parsed[:7]:
        if not isinstance(item, dict) or not item.get("name"):
            continue
        item_name = str(item["name"]).strip()[:120]
        is_non_edible = is_non_edible_supply(item_name, bool(item.get("is_non_edible", False)))
        cleaned.append({
            "name": item_name,
            "qty_hint": str(item.get("qty_hint", "")).strip()[:80],
            "target_qty": max(1, min(10, int(item.get("target_qty", 1) or 1))),
            "is_non_edible": is_non_edible,
            "estimated_cost_mxn": 0 if is_non_edible else max(0, int(item.get("estimated_cost_mxn", 150) or 0)),
        })
    return cleaned


def _extract_json_array(raw_text: str) -> list[dict[str, Any]]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    start = text.find("[")
    end = text.rfind("]")
    if start != -1 and end != -1 and end > start:
        text = text[start : end + 1]
    return _clean_items(json.loads(text or "[]"))


def _extract_interaction_text(data: dict[str, Any]) -> str:
    if isinstance(data.get("output_text"), str) and data["output_text"].strip():
        return data["output_text"]
    parts: list[str] = []
    for step in data.get("steps") or []:
        if not isinstance(step, dict):
            continue
        content = step.get("content")
        if isinstance(content, str):
            parts.append(content)
        elif isinstance(content, list):
            for c in content:
                if isinstance(c, dict) and isinstance(c.get("text"), str):
                    parts.append(c["text"])
        if isinstance(step.get("text"), str):
            parts.append(step["text"])
    for out in data.get("outputs") or []:
        if isinstance(out, dict) and isinstance(out.get("text"), str):
            parts.append(out["text"])
    return "\n".join(parts).strip()


def _call_gemini_api(api_key: str, model: str, prompt: str) -> list[dict[str, Any]]:
    if api_key.startswith("AQ."):
        # Clave AQ. (Vertex AI Express / Auth key)
        url = f"https://aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        }
        payload = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json"},
        }
        resp = httpx.post(url, headers=headers, json=payload, timeout=20.0)
        if resp.status_code >= 400:
            try:
                err_msg = resp.json().get("error", {}).get("message") or resp.text[:160]
            except Exception:
                err_msg = resp.text[:160]
            raise RuntimeError(f"HTTP {resp.status_code}: {err_msg}")
        data = resp.json()
        text = (
            data.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
        )
        return _extract_json_array(text)

    url = "https://generativelanguage.googleapis.com/v1beta/interactions"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
        "Api-Revision": "2026-05-20",
    }
    payload = {
        "model": model,
        "input": prompt,
        "store": False,
        "response_mime_type": "application/json",
    }
    resp = httpx.post(url, headers=headers, json=payload, timeout=20.0)
    if resp.status_code >= 400:
        try:
            err_msg = resp.json().get("error", {}).get("message") or resp.text[:160]
        except Exception:
            err_msg = resp.text[:160]
        raise RuntimeError(f"HTTP {resp.status_code}: {err_msg}")
    text = _extract_interaction_text(resp.json())
    return _extract_json_array(text)


def suggest_supplies_with_gemini(
    title: str,
    category: str,
    guest_count: int,
    settings: Settings,
) -> tuple[str, list[dict[str, Any]], str]:
    """
    Devuelve (source, items, reason) donde source es 'gemini' o 'fallback'.
    Usa Gemini Interactions API (claves AIza) o Vertex AI Express (claves AQ.).
    """
    api_key = (settings.gemini_api_key or "").strip()
    if not api_key:
        return "fallback", _local_fallback(title, category, guest_count), "GEMINI_API_KEY vacía"

    prompt = (
        f"Eres el coordinador de logística de una posada en la playa (Chelem, Yucatán, México) para {guest_count} personas.\n"
        f"Genera una lista práctica de entre 4 y 7 insumos CONCRETOS necesarios para realizar exactamente: '{title}' "
        f"(etiqueta de categoría sugerida: '{category}', pero prioriza siempre el sentido real del título).\n"
        "Reglas estrictas:\n"
        "- Si el título es una comida o bebida: desglosa los ingredientes reales y específicos para prepararla y servirla. "
        "PROHIBIDO responder genéricos como 'Ingrediente principal', 'Complementos' o 'Desechables' (platos, vasos, servilletas, hielo y agua ya existen aparte).\n"
        "- Si el título es un deporte, pesca, juego, videojuego, música, película o dinámica: lista cada equipo físico o material específico necesario para realizarlo.\n"
        "- Marca is_non_edible=true y estimated_cost_mxn=0 para cualquier equipo prestado (cañas, balones, consolas, controles, laptop, proyector, bocina, cables, juegos, coordinación).\n"
        "- Para consumibles, estima el costo total realista en pesos mexicanos (MXN) para el grupo.\n"
        "Responde ÚNICAMENTE con un JSON array de objetos con las llaves exactas: "
        "name (string corto y claro), qty_hint (string breve), target_qty (int 1-3), is_non_edible (bool), estimated_cost_mxn (int)."
    )

    last_err = ""
    models = ("gemini-2.5-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite") if api_key.startswith("AQ.") else ("gemini-3.8-flash", "gemini-3.5-flash-lite")
    for model in models:
        try:
            items = _call_gemini_api(api_key, model, prompt)
            if items:
                return "gemini", items, ""
        except Exception as exc:
            last_err = f"{model}: {exc}"
            logger.warning("Gemini (%s) falló: %s", model, exc)

    return "fallback", _local_fallback(title, category, guest_count), last_err
