# Checklist de Despliegue — `Pusio.26`

## 1. Base de datos en Supabase (1 sola vez)
1. Abre **Supabase → SQL Editor**, pega y ejecuta `backend/sql/supabase_schema_p26.sql`.
2. En tu terminal, configura `backend/.env` con `DATABASE_URL` (Connection Pooler de Supabase) y `SUPABASE_JWT_SECRET` (Supabase → Project Settings → API → JWT Secret).
3. Migra los datos reales del snapshot:
   ```bash
   cd /home/titorvc/Pusio.26/backend
   source .venv/bin/activate
   python3 scripts/migrate_from_snapshot.py /home/titorvc/Posada_Chelem_2026/data/backups/supabase_live_20261208_053531.json
   python3 scripts/migrate_from_snapshot.py /home/titorvc/Posada_Chelem_2026/data/backups/supabase_live_20261208_053531.json --apply
   ```

## 2. Crear el nuevo repositorio GitHub `Pusio.26`
```bash
cd /home/titorvc/Pusio.26
git init -b main
git add .
git commit -m "Initial release: Pusio.26 (FastAPI RBAC + React/Vite Bento)"
# Crea el repo 'Pusio.26' en GitHub y conecta origin:
git remote add origin https://github.com/titorvc/Pusio.26.git
git push -u origin main
```

## 3. Desplegar Backend FastAPI en Render (Gratis)
1. En [render.com](https://render.com) → **New → Blueprint** → selecciona `titorvc/Pusio.26` (detecta `render.yaml` automáticamente).
2. Llena las 3 variables secretas: `DATABASE_URL`, `SUPABASE_JWT_SECRET` y (opcional) `GEMINI_API_KEY`.
3. Copia la URL resultante (ej. `https://pusio26-api.onrender.com`) y verifica `/api/health`.

## 4. Publicar Frontend en GitHub Pages (`https://titorvc.github.io/Pusio.26/`)
1. En GitHub → `titorvc/Pusio.26` → **Settings → Secrets and variables → Actions → Variables**:
   - Agrega `VITE_API_URL` = `https://pusio26-api.onrender.com` (tu URL de Render).
2. En **Settings → Pages → Source**, selecciona **GitHub Actions**.
3. Ejecuta el workflow `Deploy Pusio.26 Frontend to GitHub Pages` (o haz un push a `main`).

## 5. Registrar Redirect URL en Supabase Auth (Obligatorio para Google Login)
- En **Supabase → Authentication → URL Configuration → Redirect URLs**, agrega:
  - `https://titorvc.github.io/Pusio.26/`
  - `http://localhost:5173/Pusio.26/`

## 6. Vaciar y desconectar la página antigua (`posada-chelem-2026`)
Cuando ya hayas verificado que `https://titorvc.github.io/Pusio.26/` funciona al 100%:
```bash
cp /home/titorvc/Pusio.26/docs/legacy_empty_page.html /home/titorvc/Posada_Chelem_2026/index.html
```
(Y si quieres, hacer commit & push en `posada-chelem-2026` para que la URL vieja quede totalmente vacía y sin ninguna credencial.)
