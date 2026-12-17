-- ============================================================================
-- PUSIO.26 — ESQUEMA RELACIONAL ATÓMICO (11 TABLAS EN SUPABASE POSTGRES)
-- Ejecutar una sola vez en el SQL Editor de Supabase.
-- Todas las tablas tienen RLS habilitado sin políticas de escritura anon,
-- garantizando que SOLO el backend FastAPI (service/postgres role) escriba
-- tras validar JWT, lista blanca y RBAC dinámico.
-- ============================================================================

-- 1. Usuarios y roles dinámicos
CREATE TABLE IF NOT EXISTS public.p26_users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member', 'restricted_voter')),
  attendance TEXT NOT NULL DEFAULT 'pending' CHECK (attendance IN ('confirmed', 'seen', 'pending', 'declined')),
  robot_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  custom_title TEXT NOT NULL DEFAULT '',
  aura_color TEXT NOT NULL DEFAULT '#0EA5E9',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Actividades / Propuestas del itinerario
CREATE TABLE IF NOT EXISTS public.p26_activities (
  id BIGSERIAL PRIMARY KEY,
  legacy_id TEXT UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Dinámica y Juegos',
  stage TEXT NOT NULL DEFAULT 'stage2' CHECK (stage IN ('stage0', 'stage1', 'stage2', 'stage2b', 'stage3')),
  approx_time TEXT NOT NULL DEFAULT '19:00',
  decision_status TEXT NOT NULL DEFAULT 'proposed' CHECK (decision_status IN ('proposed', 'confirmed', 'cancelled')),
  auto_confirm_locked BOOLEAN NOT NULL DEFAULT FALSE,
  author_email TEXT NOT NULL REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  responsible_email TEXT REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  special_type TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Votos atómicos de actividades (+ / -)
CREATE TABLE IF NOT EXISTS public.p26_activity_votes (
  activity_id BIGINT NOT NULL REFERENCES public.p26_activities(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  vote_type TEXT NOT NULL CHECK (vote_type IN ('up', 'down')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (activity_id, user_email)
);

-- 4. Insumos (vinculados a una actividad o básicos de casa con activity_id NULL)
CREATE TABLE IF NOT EXISTS public.p26_supplies (
  id BIGSERIAL PRIMARY KEY,
  legacy_id TEXT UNIQUE,
  activity_id BIGINT REFERENCES public.p26_activities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  qty_hint TEXT NOT NULL DEFAULT '',
  target_qty INTEGER NOT NULL DEFAULT 1 CHECK (target_qty >= 1),
  is_non_edible BOOLEAN NOT NULL DEFAULT FALSE,
  estimated_cost_mxn INTEGER NOT NULL DEFAULT 150 CHECK (estimated_cost_mxn >= 0),
  added_by_email TEXT NOT NULL REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Asignaciones de insumos ("Yo lo llevo")
CREATE TABLE IF NOT EXISTS public.p26_supply_claims (
  supply_id BIGINT NOT NULL REFERENCES public.p26_supplies(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (supply_id, user_email)
);

-- 6. Coches de la caravana
CREATE TABLE IF NOT EXISTS public.p26_cars (
  id BIGSERIAL PRIMARY KEY,
  driver_email TEXT NOT NULL UNIQUE REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  driver_name TEXT NOT NULL,
  seats INTEGER NOT NULL DEFAULT 4 CHECK (seats >= 1 AND seats <= 10),
  vehicle_name TEXT NOT NULL DEFAULT 'Auto',
  departure_zone TEXT NOT NULL DEFAULT 'Mérida',
  departure_time TEXT NOT NULL DEFAULT 'Por confirmar',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Pasajeros asignados a coches
CREATE TABLE IF NOT EXISTS public.p26_car_passengers (
  car_id BIGINT NOT NULL REFERENCES public.p26_cars(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL UNIQUE REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (car_id, user_email)
);

-- 8. Gastos reales (Splitwise)
CREATE TABLE IF NOT EXISTS public.p26_expenses (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  amount_mxn NUMERIC(10, 2) NOT NULL CHECK (amount_mxn > 0),
  expense_type TEXT NOT NULL DEFAULT 'community' CHECK (expense_type IN ('community', 'personal')),
  category TEXT NOT NULL DEFAULT 'basics',
  linked_supply_id BIGINT REFERENCES public.p26_supplies(id) ON DELETE SET NULL,
  paid_by_email TEXT NOT NULL REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Concurso de Pus.io: diseños postulados (1 por persona)
CREATE TABLE IF NOT EXISTS public.p26_contest_submissions (
  id BIGSERIAL PRIMARY KEY,
  author_email TEXT NOT NULL UNIQUE REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  name TEXT NOT NULL,
  robot_config JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Concurso de Pus.io: votos (1 voto por persona, prohibido auto-voto)
CREATE TABLE IF NOT EXISTS public.p26_contest_votes (
  voter_email TEXT PRIMARY KEY REFERENCES public.p26_users(email) ON UPDATE CASCADE,
  submission_id BIGINT NOT NULL REFERENCES public.p26_contest_submissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.fn_p26_prevent_contest_self_vote()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_author TEXT;
BEGIN
  SELECT author_email INTO v_author
  FROM public.p26_contest_submissions
  WHERE id = NEW.submission_id;

  IF lower(v_author) = lower(NEW.voter_email) THEN
    RAISE EXCEPTION 'No puedes votar por tu propio diseño de Pus.io';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_p26_no_self_vote ON public.p26_contest_votes;
CREATE TRIGGER trg_p26_no_self_vote
  BEFORE INSERT OR UPDATE ON public.p26_contest_votes
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_p26_prevent_contest_self_vote();

-- 11. Bitácora append-only de auditoría y seguridad
CREATE TABLE IF NOT EXISTS public.p26_audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  allowed BOOLEAN NOT NULL DEFAULT TRUE,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_p26_audit_created ON public.p26_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_p26_votes_activity ON public.p26_activity_votes (activity_id);
CREATE INDEX IF NOT EXISTS idx_p26_supplies_activity ON public.p26_supplies (activity_id);

-- Migraciones idempotentes de columnas nuevas si las tablas p26_* ya existían
ALTER TABLE public.p26_users ADD COLUMN IF NOT EXISTS aura_color TEXT NOT NULL DEFAULT '#1F5E43';
ALTER TABLE public.p26_activities ADD COLUMN IF NOT EXISTS auto_confirm_locked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.p26_activities ADD COLUMN IF NOT EXISTS responsible_email TEXT REFERENCES public.p26_users(email) ON UPDATE CASCADE;
ALTER TABLE public.p26_cars ADD COLUMN IF NOT EXISTS vehicle_name TEXT NOT NULL DEFAULT 'Auto';
ALTER TABLE public.p26_cars ADD COLUMN IF NOT EXISTS departure_time TEXT NOT NULL DEFAULT 'Por confirmar';

-- 12. Configuración dinámica del evento (cierre de votación, fecha posada, checklist súper)
CREATE TABLE IF NOT EXISTS public.p26_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bloqueo RLS total para clientes anon/authenticated directos:
-- solo el servidor FastAPI con credenciales de Postgres/service_role accede.
ALTER TABLE public.p26_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_activity_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_supplies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_supply_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_cars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_car_passengers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_contest_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_contest_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p26_settings ENABLE ROW LEVEL SECURITY;
