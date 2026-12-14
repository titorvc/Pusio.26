#!/usr/bin/env python3
"""
Verificador Post-Despliegue y de Permanencia Real para Pusio.26 (Render + Supabase + GitHub Pages).

Uso:
  .venv/bin/python scripts/verify_postdeploy.py \
    --api-url https://pusio26-api.onrender.com \
    --web-url https://titorvc.github.io/Pusio.26/ \
    --email titorvc08@gmail.com
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

import httpx
import jwt
from dotenv import load_dotenv


def wait_for_health(client: httpx.Client, api_url: str, timeout_s: int = 60) -> dict:
    deadline = time.time() + timeout_s
    last_err = ""
    while time.time() < deadline:
        try:
            r = client.get(f"{api_url}/api/health", timeout=15)
            if r.status_code == 200:
                return r.json()
            last_err = f"HTTP {r.status_code}: {r.text[:160]}"
        except Exception as exc:
            last_err = str(exc)
        time.sleep(3)
    raise RuntimeError(f"/api/health no respondió 200 en {timeout_s}s ({last_err})")


def main() -> int:
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
    parser = argparse.ArgumentParser(description="Smoke test y verificación de permanencia post-despliegue")
    parser.add_argument("--api-url", required=True, help="URL pública del backend en Render")
    parser.add_argument("--web-url", default="https://titorvc.github.io/Pusio.26/", help="URL pública en GitHub Pages")
    parser.add_argument("--email", default="titorvc08@gmail.com", help="Correo admin para prueba de permanencia")
    parser.add_argument("--jwt", dest="token", default="", help="JWT de acceso opcional (si no, usa SUPABASE_JWT_SECRET)")
    args = parser.parse_args()

    api_url = args.api_url.rstrip("/")
    parsed_web = urlparse(args.web_url)
    origin = f"{parsed_web.scheme}://{parsed_web.netloc}"

    with httpx.Client(follow_redirects=True) as client:
        # 1. Frontend disponible
        print(f"=== [1/5] Frontend ({args.web_url}) ===")
        wr = client.get(args.web_url, timeout=20)
        assert wr.status_code == 200, f"Frontend devolvió HTTP {wr.status_code}"
        assert "Pusio.26" in wr.text, "HTML del frontend no contiene Pusio.26"
        print("  [OK] Frontend publicado y accesible.")

        # 2. Health + DB real (con retry para cold-start Render)
        print(f"\n=== [2/5] Backend Health & Postgres ({api_url}/api/health) ===")
        health = wait_for_health(client, api_url, timeout_s=60)
        assert health.get("db_ok") is True, f"db_ok no es True: {health}"
        print(f"  [OK] Health OK (storage={health.get('storage')}, db_ok={health.get('db_ok')}).")

        # 3. CORS + Seguridad Zero-Leak
        print("\n=== [3/5] CORS & Seguridad sin sesión ===")
        opt = client.options(
            f"{api_url}/api/bootstrap",
            headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
            timeout=15,
        )
        assert opt.headers.get("access-control-allow-origin") == origin, (
            f"CORS no autorizó {origin}: {opt.headers.get('access-control-allow-origin')}"
        )
        anon = client.get(f"{api_url}/api/bootstrap", timeout=15)
        assert anon.status_code == 401, f"Se esperaba 401 sin token y llegó {anon.status_code}"
        print(f"  [OK] CORS autorizado para {origin} y 401 sin sesión.")

        # 4. Resolver JWT para prueba de permanencia real
        token = args.token.strip()
        if not token:
            secret = os.getenv("SUPABASE_JWT_SECRET", "").strip()
            if secret:
                token = jwt.encode(
                    {"sub": f"qa-{args.email}", "email": args.email, "exp": int(time.time()) + 300},
                    secret,
                    algorithm="HS256",
                )
        if not token:
            print("\n[SKIP] Pasa --jwt o SUPABASE_JWT_SECRET para ejecutar la prueba real de permanencia (4/5 y 5/5).")
            return 0

        headers = {"Authorization": f"Bearer {token}"}

        # 4. Prueba de permanencia real: avatar intacto al cambiar título + CRUD de insumo temporal
        print("\n=== [4/5] Prueba real de permanencia (escritura -> recarga -> limpieza) ===")
        boot1 = client.get(f"{api_url}/api/bootstrap", headers=headers, timeout=20)
        assert boot1.status_code == 200, f"Bootstrap falló: {boot1.status_code} {boot1.text[:200]}"
        b1 = boot1.json()
        me_before = next(u for u in b1["users"] if u["email"].lower() == args.email.lower())
        orig_robot = me_before.get("robot_config")
        orig_title = me_before.get("custom_title", "")

        # 4a. Actualización parcial de título NO altera robot_config
        tmp_title = "QA Smoke Temp"
        r_t1 = client.patch(f"{api_url}/api/group/robot", json={"custom_title": tmp_title}, headers=headers, timeout=20)
        assert r_t1.status_code == 200, f"PATCH robot falló: {r_t1.status_code}"
        b2 = client.get(f"{api_url}/api/bootstrap", headers=headers, timeout=20).json()
        me_mid = next(u for u in b2["users"] if u["email"].lower() == args.email.lower())
        assert me_mid.get("custom_title") == tmp_title, "custom_title no persistió tras recarga"
        assert me_mid.get("robot_config") == orig_robot, "robot_config fue alterado al cambiar solo custom_title"
        client.patch(f"{api_url}/api/group/robot", json={"custom_title": orig_title}, headers=headers, timeout=20)
        print("  [OK] Perfil: custom_title persiste y robot_config permanece intacto.")

        # 4b. Ciclo completo de insumo temporal
        r_sup = client.post(
            f"{api_url}/api/supplies",
            json={"name": "[QA-SMOKE] Insumo temporal", "qty_hint": "1", "target_qty": 1},
            headers=headers,
            timeout=20,
        )
        assert r_sup.status_code == 201, f"POST supply falló: {r_sup.status_code}"
        sup_id = r_sup.json()["id"]
        try:
            r_upd = client.patch(
                f"{api_url}/api/supplies/{sup_id}",
                json={"name": "[QA-SMOKE] Insumo editado"},
                headers=headers,
                timeout=20,
            )
            assert r_upd.status_code == 200, f"PATCH supply falló: {r_upd.status_code}"
            b3 = client.get(f"{api_url}/api/bootstrap", headers=headers, timeout=20).json()
            found = next((s for s in b3["supplies"] if s["id"] == sup_id), None)
            assert found and found["name"] == "[QA-SMOKE] Insumo editado", "Edición de insumo no persistió"
            print("  [OK] Insumos: crear + editar + recargar persistió correctamente.")
        finally:
            r_del = client.delete(f"{api_url}/api/supplies/{sup_id}", headers=headers, timeout=20)
            assert r_del.status_code == 204, f"DELETE supply falló: {r_del.status_code}"

        # 5. Audit log
        print("\n=== [5/5] Audit log ===")
        aud = client.get(f"{api_url}/api/admin/audit-log?limit=10", headers=headers, timeout=20)
        assert aud.status_code == 200 and len(aud.json().get("entries", [])) > 0
        print("  [OK] Bitácora audit_log registrando eventos reales en producción.")

    print("\n[OK] Verificación post-despliegue y permanencia 100% EXITOSA.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
