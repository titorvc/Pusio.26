# Pusio.26

Plataforma web full-stack para organizar la Posada 2026 en Chelem Puerto, Yucatán.

- **Frontend:** React + Vite (`frontend/`, despliegue en GitHub Pages) con diseño **Editorial Neo-Grotesque / Bento**, 3 vistas ultra-enfocadas (`Plan`, `Logística`, `El Grupo`) y tema Claro/Oscuro automático por hora.
- **Backend:** FastAPI (`backend/`, despliegue en Render / Cloud Run) con **PostgreSQL relacional atómico en Supabase** (11 tablas `p26_*`), verificación criptográfica de JWT, **RBAC dinámico** (`admin` | `member` | `restricted_voter`), rate-limiting, `audit_log`, Splitwise y sugeridor de insumos con Gemini API.

## Puesta en marcha del Backend (Paso 1)

```bash
cd /home/titorvc/Pusio.26/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Correr suite automatizada pytest (RBAC, restricted_voter, quórum, Splitwise, Gemini fallback)
pytest -v

# Levantar servidor local con Swagger docs en http://localhost:8000/docs
cp .env.example .env
uvicorn app.main:app --reload
```

## Migración a Supabase Postgres

1. Ejecuta `backend/sql/supabase_schema_p26.sql` una vez en tu **Supabase SQL Editor**.
2. Migra los datos del snapshot real (primero en dry-run):

```bash
python3 backend/scripts/migrate_from_snapshot.py /home/titorvc/Posada_Chelem_2026/data/backups/supabase_live_20261208_053531.json
python3 backend/scripts/migrate_from_snapshot.py /home/titorvc/Posada_Chelem_2026/data/backups/supabase_live_20261208_053531.json --apply
```
