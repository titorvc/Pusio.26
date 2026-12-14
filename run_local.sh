#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== Pusio.26 :: Arranque Local ==="

# 1. Backend FastAPI (puerto 8000)
if [ ! -f "$ROOT/backend/.env" ]; then
  cp "$ROOT/backend/.env.example" "$ROOT/backend/.env"
fi

(
  cd "$ROOT/backend"
  source .venv/bin/activate
  exec uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload --reload-dir app
) &
BACKEND_PID=$!

# 2. Frontend React + Vite (puerto 5173)
if [ ! -f "$ROOT/frontend/.env" ]; then
  cp "$ROOT/frontend/.env.example" "$ROOT/frontend/.env"
fi

if [ ! -d "$ROOT/frontend/node_modules" ]; then
  echo "Instalando dependencias de frontend (npm install)..."
  (cd "$ROOT/frontend" && npm install)
fi

(
  cd "$ROOT/frontend"
  exec npm run dev -- --host 127.0.0.1 --port 5173
) &
FRONTEND_PID=$!

trap 'kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true' EXIT INT TERM

echo ""
echo "  Backend API : http://127.0.0.1:8000/docs"
echo "  Frontend    : http://127.0.0.1:5173/Pusio.26/"
echo ""
echo "Presiona Ctrl+C para detener ambos servidores."
wait
