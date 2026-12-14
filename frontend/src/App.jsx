import React, { useEffect, useState, useCallback, useRef } from "react";
import { ShieldAlert } from "lucide-react";
import { supabase, signOut } from "./lib/supabase";
import { apiRequest } from "./lib/api";
import { applyTheme, getInitialTheme } from "./lib/theme";
import { fetchChelemWeather } from "./lib/weather";
import {
  applyOptimisticVote,
  applyOptimisticSupplyClaim,
  applyOptimisticResponsible,
  applyOptimisticBoardGameVote,
  applyOptimisticBoardGameOwner,
  applyOptimisticCarPassenger,
  applyOptimisticAttendance,
  applyOptimisticContestVote
} from "./lib/optimistic";
import LoginGate from "./components/LoginGate";
import TopBar from "./components/TopBar";
import MobileBottomNav from "./components/MobileBottomNav";
import PlanView from "./components/PlanView";
import LogisticsView from "./components/LogisticsView";
import GroupView from "./components/GroupView";
import ProfileAdminModal from "./components/ProfileAdminModal";
import RobotStudioModal from "./components/RobotStudioModal";
import WelcomeModal from "./components/WelcomeModal";

const WELCOME_STORAGE_KEY = "p26_welcome_seen_v1";

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [bootstrap, setBootstrap] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [activeTab, setActiveTab] = useState("plan");
  const [profileOpen, setProfileOpen] = useState(false);
  const [robotStudioOpen, setRobotStudioOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [weather, setWeather] = useState(null);
  const [toast, setToast] = useState("");
  const lastLoadedTokenRef = useRef("");
  const toastTimerRef = useRef(null);
  const mutationSeqRef = useRef(0);

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast("");
      toastTimerRef.current = null;
    }, 4200);
  }, []);

  useEffect(() => {
    applyTheme(theme, false);
  }, [theme]);

  useEffect(() => {
    fetchChelemWeather().then((w) => {
      if (w) setWeather(w);
    });
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const forceLogout = params.get("logout") === "1";

    async function initAuth() {
      if (forceLogout) {
        try {
          await signOut();
        } catch {
          // ignore
        }
        try {
          window.localStorage.removeItem(WELCOME_STORAGE_KEY);
          Object.keys(window.localStorage).forEach((k) => {
            if (k.startsWith("sb-")) window.localStorage.removeItem(k);
          });
        } catch {
          // ignore
        }
        params.delete("logout");
        const cleanSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", cleanUrl);
        if (active) {
          setSession(null);
          setBootstrap(null);
          setAuthReady(true);
        }
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (active) {
        setSession(data?.session || null);
        setAuthReady(true);
      }
    }

    initAuth();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession || null);
      setAuthReady(true);
    });
    return () => {
      active = false;
      sub?.subscription?.unsubscribe();
    };
  }, []);

  const loadBootstrap = useCallback(async (accessToken, { silent = false, expectedSeq = null } = {}) => {
    if (!accessToken) return;
    if (!silent) {
      setLoadingData(true);
      setAuthError("");
    }
    try {
      const data = await apiRequest("/api/bootstrap", { token: accessToken });
      if (expectedSeq !== null && expectedSeq !== mutationSeqRef.current) {
        return;
      }
      setBootstrap(data);
    } catch (err) {
      const msg = err.detail || "No se pudo verificar tu sesión en el servidor.";
      if (err.status === 401 || err.status === 403) {
        setBootstrap(null);
        setAuthError(msg);
        await signOut();
      } else {
        setBootstrap((prev) => {
          if (!prev) setAuthError(msg);
          return prev;
        });
        if (!silent) showToast(msg);
      }
    } finally {
      if (!silent) setLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    const tok = session?.access_token || "";
    if (tok) {
      if (tok !== lastLoadedTokenRef.current) {
        lastLoadedTokenRef.current = tok;
        loadBootstrap(tok);
      }
    } else {
      lastLoadedTokenRef.current = "";
      setBootstrap(null);
    }
  }, [session, loadBootstrap]);

  useEffect(() => {
    if (bootstrap && !localStorage.getItem(WELCOME_STORAGE_KEY)) {
      setWelcomeOpen(true);
    }
  }, [bootstrap]);

  function handleCloseWelcome() {
    localStorage.setItem(WELCOME_STORAGE_KEY, "1");
    setWelcomeOpen(false);
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next, true);
  }

  async function handleSignOut() {
    await signOut();
    setBootstrap(null);
  }

  if (!authReady) {
    return (
      <div className="login-gate-wrap">
        <span className="mono" style={{ fontSize: "0.85rem", color: "var(--ink-muted)" }}>
          Cargando Pusio.26...
        </span>
      </div>
    );
  }

  // Sin sesión -> Login Gate (Pase de Evento), 0 interactividad ni datos internos
  if (!session || !bootstrap) {
    if (session && loadingData) {
      return (
        <div className="login-gate-wrap">
          <span className="mono" style={{ fontSize: "0.85rem", color: "var(--ink-muted)" }}>
            Conectando con Pusio.26...
          </span>
        </div>
      );
    }
    if (session && authError) {
      return (
        <div className="login-gate-wrap">
          <div className="modal-panel" style={{ maxWidth: 420, textAlign: "center" }}>
            <span className="bento-eyebrow">Conexión temporal</span>
            <h3 style={{ margin: "4px 0 0", fontSize: "1.12rem" }}>El servidor está despertando</h3>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--ink-secondary)" }}>{authError}</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
              <button type="button" className="btn btn-primary" onClick={() => loadBootstrap(session.access_token)}>
                Reintentar
              </button>
              <button type="button" className="btn" onClick={handleSignOut}>
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      );
    }
    return <LoginGate theme={theme} onToggleTheme={toggleTheme} errorMessage={authError} />;
  }

  const me = bootstrap.me;
  const myUserRow = (bootstrap.users || []).find(
    (u) => (u.email || "").toLowerCase() === (me.email || "").toLowerCase()
  );
  const isRestricted = me.role === "restricted_voter";
  const token = session.access_token;

  async function runApi(fn, successMsg, optimisticUpdater = null) {
    const seq = ++mutationSeqRef.current;
    if (typeof optimisticUpdater === "function") {
      setBootstrap((prev) => optimisticUpdater(prev));
    }
    try {
      const res = await fn();
      if (successMsg) showToast(successMsg);
      // Reconciliación silenciosa en segundo plano sin bloquear el feedback visual
      if (typeof optimisticUpdater === "function") {
        loadBootstrap(token, { silent: true, expectedSeq: seq });
      } else {
        await loadBootstrap(token, { silent: true, expectedSeq: seq });
      }
      return res ?? true;
    } catch (err) {
      if (typeof optimisticUpdater === "function") {
        await loadBootstrap(token, { silent: true });
      }
      showToast(err.detail || "No se pudo completar la acción.");
      return false;
    }
  }

  return (
    <>
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        weather={weather}
        theme={theme}
        onToggleTheme={toggleTheme}
        me={me}
        onOpenHelp={() => setWelcomeOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="app-shell">
        {isRestricted && (
          <div className="restricted-banner" role="status">
            <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Modo solo lectura y votación:</strong> {me.restricted_message}
            </div>
          </div>
        )}

        {activeTab === "plan" && (
          <PlanView
            bootstrap={bootstrap}
            onVoteActivity={(id, vote_type) =>
              runApi(
                () => apiRequest(`/api/activities/${id}/vote`, { method: "POST", body: { vote_type }, token }),
                null,
                (prev) => applyOptimisticVote(prev, id, vote_type)
              )
            }
            onCreateActivity={(payload) =>
              runApi(() => apiRequest("/api/activities", { method: "POST", body: payload, token }), "Propuesta publicada")
            }
            onAdminSetStatus={(id, decision_status) =>
              runApi(
                () => apiRequest(`/api/activities/${id}/status`, { method: "PATCH", body: { decision_status }, token }),
                "Estado actualizado"
              )
            }
            onUpdateSchedule={(id, payload) =>
              runApi(
                () => apiRequest(`/api/activities/${id}/schedule`, { method: "PATCH", body: payload, token }),
                "Horario actualizado"
              )
            }
            onToggleResponsible={(id) =>
              runApi(
                () => apiRequest(`/api/activities/${id}/responsible`, { method: "POST", token }),
                "Responsable actualizado",
                (prev) => applyOptimisticResponsible(prev, id)
              )
            }
            onDeleteActivity={(id) =>
              runApi(() => apiRequest(`/api/activities/${id}`, { method: "DELETE", token }), "Actividad eliminada")
            }
            onToggleSupplyClaim={(id) =>
              runApi(
                () => apiRequest(`/api/supplies/${id}/claim`, { method: "POST", token }),
                null,
                (prev) => applyOptimisticSupplyClaim(prev, id)
              )
            }
            onCreateBasicSupply={(payload) =>
              runApi(() => apiRequest("/api/supplies", { method: "POST", body: payload, token }), "Insumo agregado")
            }
            onUpdateSupply={(id, payload) =>
              runApi(() => apiRequest(`/api/supplies/${id}`, { method: "PATCH", body: payload, token }), "Insumo actualizado")
            }
            onDeleteSupply={(id) =>
              runApi(() => apiRequest(`/api/supplies/${id}`, { method: "DELETE", token }), "Insumo eliminado")
            }
            onAddBoardGame={(activityId, payload) =>
              runApi(() => apiRequest(`/api/activities/${activityId}/boardgames`, { method: "POST", body: payload, token }), "Juego agregado")
            }
            onToggleBoardGameVote={(activityId, gameId) =>
              runApi(
                () => apiRequest(`/api/activities/${activityId}/boardgames/${encodeURIComponent(gameId)}/vote`, { method: "POST", token }),
                null,
                (prev) => applyOptimisticBoardGameVote(prev, activityId, gameId)
              )
            }
            onToggleBoardGameOwner={(activityId, gameId) =>
              runApi(
                () => apiRequest(`/api/activities/${activityId}/boardgames/${encodeURIComponent(gameId)}/owner`, { method: "POST", token }),
                null,
                (prev) => applyOptimisticBoardGameOwner(prev, activityId, gameId)
              )
            }
            onDeleteBoardGame={(activityId, gameId) =>
              runApi(() => apiRequest(`/api/activities/${activityId}/boardgames/${encodeURIComponent(gameId)}`, { method: "DELETE", token }), "Juego quitado")
            }
            onRestrictedAttempt={() => showToast(me.restricted_message)}
          />
        )}

        {activeTab === "logistics" && (
          <LogisticsView
            bootstrap={bootstrap}
            onUpsertCar={(payload) =>
              runApi(() => apiRequest("/api/cars", { method: "PUT", body: payload, token }), "Coche guardado")
            }
            onToggleCarPassenger={(carId) =>
              runApi(
                () => apiRequest(`/api/cars/${carId}/passengers`, { method: "POST", token }),
                "Asiento actualizado",
                (prev) => applyOptimisticCarPassenger(prev, carId)
              )
            }
            onCreateExpense={(payload) =>
              runApi(() => apiRequest("/api/expenses", { method: "POST", body: payload, token }), "Gasto registrado")
            }
            onDeleteExpense={(expId) =>
              runApi(() => apiRequest(`/api/expenses/${expId}`, { method: "DELETE", token }), "Gasto eliminado")
            }
            onRestrictedAttempt={() => showToast(me.restricted_message)}
            onCopySuccess={(msg) => showToast(msg)}
          />
        )}

        {activeTab === "group" && (
          <GroupView
            bootstrap={bootstrap}
            onOpenMyProfile={() => setProfileOpen(true)}
            onUpdateAttendance={(attendance) =>
              runApi(
                () => apiRequest("/api/group/attendance", { method: "PATCH", body: { attendance }, token }),
                "Asistencia actualizada",
                (prev) => applyOptimisticAttendance(prev, attendance)
              )
            }
            onSaveRobot={(payload) =>
              runApi(
                () => apiRequest("/api/group/robot", { method: "PATCH", body: payload, token }),
                payload?.robot_config ? "Avatar guardado" : "Perfil actualizado"
              )
            }
            onSubmitContest={(payload) =>
              runApi(() => apiRequest("/api/contest/submissions", { method: "PUT", body: payload, token }), "Pus.io postulado al concurso")
            }
            onVoteContest={(submission_id) =>
              runApi(
                () => apiRequest("/api/contest/vote", { method: "POST", body: { submission_id }, token }),
                "Voto registrado",
                (prev) => applyOptimisticContestVote(prev, submission_id)
              )
            }
            onRestrictedAttempt={() => showToast(me.restricted_message)}
          />
        )}
      </main>

      <WelcomeModal
        open={welcomeOpen}
        onClose={handleCloseWelcome}
      />

      <ProfileAdminModal
        open={profileOpen}
        bootstrap={bootstrap}
        onClose={() => setProfileOpen(false)}
        onUpdateAttendance={(attendance) =>
          runApi(
            () => apiRequest("/api/group/attendance", { method: "PATCH", body: { attendance }, token }),
            "Asistencia actualizada",
            (prev) => applyOptimisticAttendance(prev, attendance)
          )
        }
        onSaveCustomTitle={(payload) =>
          runApi(() => apiRequest("/api/group/robot", { method: "PATCH", body: payload, token }), "Título actualizado")
        }
        onOpenRobotStudio={() => {
          setProfileOpen(false);
          setRobotStudioOpen(true);
        }}
        onAdminChangeRole={(email, role, reason) =>
          runApi(
            () => apiRequest(`/api/admin/users/${encodeURIComponent(email)}/role`, { method: "PATCH", body: { role, reason }, token }),
            `Rol de ${email} actualizado a ${role}`
          )
        }
        onFetchAuditLog={() => apiRequest("/api/admin/audit-log?limit=30", { token })}
        onRestrictedAttempt={() => showToast(me.restricted_message)}
        onCopySuccess={(msg) => showToast(msg)}
      />

      <RobotStudioModal
        open={robotStudioOpen}
        mode="avatar"
        initialConfig={myUserRow?.robot_config}
        seed={(me.email || "").toLowerCase()}
        onClose={() => setRobotStudioOpen(false)}
        onSave={({ config }) =>
          runApi(() => apiRequest("/api/group/robot", { method: "PATCH", body: { robot_config: config }, token }), "Avatar guardado")
        }
      />

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      {toast && (
        <div className="toast-bar" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}
