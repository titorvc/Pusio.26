#!/usr/bin/env python3
"""
Verificador Pre-Despliegue para Pusio.26.
Valida:
1. Consistencia de columnas SQL (supabase_schema_p26.sql vs migrate_from_snapshot.py)
2. Suite completa de pruebas backend (pytest)
3. Build de producción del frontend y ausencia de localhost:8000 en dist/
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"


def check_sql_and_migrator() -> list[str]:
    errors: list[str] = []
    schema = (BACKEND / "sql" / "supabase_schema_p26.sql").read_text(encoding="utf-8")
    migrator = (BACKEND / "scripts" / "migrate_from_snapshot.py").read_text(encoding="utf-8")
    for col in ("aura_color", "auto_confirm_locked", "responsible_email", "vehicle_name", "departure_time"):
        if col not in schema:
            errors.append(f"Columna faltante en supabase_schema_p26.sql: {col}")
    for token in ("vehicle_name", "departure_time", "p26_expenses"):
        if token not in migrator:
            errors.append(f"Token faltante en migrate_from_snapshot.py: {token}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Verificador pre-despliegue de Pusio.26")
    parser.add_argument("--prod-api-url", default="", help="URL real de Render para compilar y verificar dist/")
    parser.add_argument("--skip-build", action="store_true", help="Omitir npm run build")
    args = parser.parse_args()

    print("=== [1/3] Validando esquema SQL y migrador ===")
    errs = check_sql_and_migrator()
    if errs:
        for e in errs:
            print(f"  [FAIL] {e}")
        return 1
    print("  [OK] Columnas SQL y migrador alineados.")

    print("\n=== [2/3] Ejecutando pytest backend ===")
    pytest_bin = BACKEND / ".venv" / "bin" / "pytest"
    cmd = [str(pytest_bin) if pytest_bin.exists() else "pytest", "-v"]
    res = subprocess.run(cmd, cwd=BACKEND)
    if res.returncode != 0:
        print("  [FAIL] pytest falló.")
        return res.returncode

    if not args.skip_build:
        print("\n=== [3/3] Compilando frontend (npm run build) ===")
        env = os.environ.copy()
        if args.prod_api_url:
            env["VITE_API_URL"] = args.prod_api_url.rstrip("/")
        res_b = subprocess.run(["npm", "run", "build"], cwd=FRONTEND, env=env)
        if res_b.returncode != 0:
            print("  [FAIL] npm run build falló.")
            return res_b.returncode
        if args.prod_api_url:
            dist_assets = FRONTEND / "dist" / "assets"
            for js_file in dist_assets.glob("*.js"):
                txt = js_file.read_text(encoding="utf-8", errors="ignore")
                if "localhost:8000" in txt or "127.0.0.1:8000" in txt:
                    print(f"  [FAIL] {js_file.name} contiene referencia a localhost:8000")
                    return 1
            print(f"  [OK] Bundle listo apuntando a {args.prod_api_url} (0 refs a localhost).")

    print("\n[OK] Pre-despliegue verificado sin errores.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
