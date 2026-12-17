import React, { useEffect, useState, useCallback, useRef, lazy, Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { supabase, signOut } from "./lib/supabase";
import { apiRequest, warmUpServer } from "./lib/api";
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

const AdminSuperModal = lazy(() => import("./components/AdminSuperModal"));

class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="overlay-backdrop" role="alertdialog" aria-modal="true" onClick={this.props.onClose}>
          <div className="modal-panel" style={{ maxWidth: 380, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <span className="bento-eyebrow">Error de carga</span>
            <h3 style={{ margin: "2px 0 0", fontSize: "1.05rem" }}>No se pudo cargar este módulo</h3>
            <p className="helper-text">Verifica tu conexión o recarga la página para obtener la última versión.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => this.setState({ hasError: false })}>
                Reintentar
              </button>
              <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
                Recargar
              </button>
              {this.props.onClose && (
                <button type="button" className="btn btn-sm" onClick={this.props.onClose}>
                  Cerrar
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ModalSuspenseFallback({ label = "Cargando..." }) {
  return (
    <div className="overlay-backdrop" role="status" aria-live="polite" aria-label={label}>
      <div className="modal-panel" style={{ maxWidth: 260, textAlign: "center" }}>
        <span className="mono" style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>{label}</span>
      </div>
    </div>
  );
}

const WELCOME_STORAGE_KEY = "p26_welcome_seen_v1";
const BOOTSTRAP_CACHE_PREFIX = "p26_bootstrap_cache_v1:";

function readBootstrapCache(email) {
  if (!email) return null;
  try {
    const raw = window.localStorage.getItem(`${BOOTSTRAP_CACHE_PREFIX}${email.toLowerCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && parsed.me ? parsed : null;
  } catch {
    return null;
  }
}

function writeBootstrapCache(data) {
  const email = data?.me?.email;
  if (!email) return;
  try {
    window.localStorage.setItem(`${BOOTSTRAP_CACHE_PREFIX}${email.toLowerCase()}`, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

function clearBootstrapCache() {
  try {
    Object.keys(window.localStorage).forEach((k) => {
      if (k.startsWith(BOOTSTRAP_CACHE_PREFIX)) window.localStorage.removeItem(k);
    });
  } catch {
    // ignore
  }
}

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [bootstrap, setBootstrap] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [wakingServer, setWakingServer] = useState(false);
  const [activeTab, setActiveTab] = useState("plan");
  const [adminSuperOpen, setAdminSuperOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [weather, setWeather] = useState(null);
  const [toast, setToast] = useState("");
  const lastLoadedTokenRef = useRef("");
  const bootstrapRef = useRef(null);
  bootstrapRef.current = bootstrap;
  const tokenRef = useRef("");
  tokenRef.current = session?.access_token || "";
  const toastTimerRef = useRef(null);
  const mutationSeqRef = useRef(0);
  const inFlightMutationsRef = useRef(0);
  const needsReconcileRef = useRef(false);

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
    warmUpServer();
  }, []);

  const isAuthenticated = Boolean(session && bootstrap);
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    fetchChelemWeather().then((w) => {
      if (active && w) setWeather(w);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const clearLocalAuthSession = useCallback(async () => {
    lastLoadedTokenRef.current = "";
    clearBootstrapCache();
    try {
      Object.keys(window.localStorage).forEach((k) => {
        if (k.startsWith("sb-")) window.localStorage.removeItem(k);
      });
    } catch {
      // ignore
    }
    try {
      await Promise.race([
        supabase.auth.signOut({ scope: "local" }),
        new Promise((resolve) => setTimeout(resolve, 1200))
      ]);
    } catch {
      // ignore offline/network signOut failures
    }
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const forceLogout = params.get("logout") === "1";

    async function initAuth() {
      if (forceLogout) {
        await clearLocalAuthSession();
        try {
          window.localStorage.removeItem(WELCOME_STORAGE_KEY);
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

      try {
        const { data } = await supabase.auth.getSession();
        if (active) {
          setSession(data?.session || null);
        }
      } catch {
        if (active) {
          setSession(null);
        }
      } finally {
        if (active) setAuthReady(true);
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
    let wakeTimer = null;
    if (!silent) {
      setLoadingData(true);
      setWakingServer(false);
      setAuthError("");
      wakeTimer = setTimeout(() => setWakingServer(true), 3500);
    }
    try {
      const data = await apiRequest("/api/bootstrap", {
        token: accessToken,
        timeoutMs: 45000,
        retries: 2,
        retryDelayMs: 2000,
        onRetry: () => {
          if (!silent) setWakingServer(true);
        }
      });
      if (
        expectedSeq !== null &&
        (expectedSeq !== mutationSeqRef.current || inFlightMutationsRef.current > 0)
      ) {
        return;
      }
      setBootstrap(data);
      writeBootstrapCache(data);
    } catch (err) {
      const msg = err.detail || "No se pudo verificar tu sesión en el servidor.";
      if (err.status === 401 || err.status === 403) {
        setBootstrap(null);
        setAuthError(msg);
        await clearLocalAuthSession();
        setSession(null);
      } else {
        setBootstrap((prev) => {
          if (!prev) setAuthError(msg);
          return prev;
        });
        if (!silent) showToast(msg);
      }
    } finally {
      if (wakeTimer) clearTimeout(wakeTimer);
      if (!silent) {
        setLoadingData(false);
        setWakingServer(false);
      }
    }
  }, [clearLocalAuthSession, showToast]);

  useEffect(() => {
    const tok = session?.access_token || "";
    const sessionEmail = session?.user?.email || "";
    if (tok) {
      if (tok !== lastLoadedTokenRef.current) {
        lastLoadedTokenRef.current = tok;
        let hasBootstrap = Boolean(bootstrapRef.current);
        if (!hasBootstrap && sessionEmail) {
          const cached = readBootstrapCache(sessionEmail);
          if (cached) {
            setBootstrap(cached);
            bootstrapRef.current = cached;
            hasBootstrap = true;
          }
        }
        loadBootstrap(
          tok,
          hasBootstrap
            ? { silent: true, expectedSeq: mutationSeqRef.current }
            : undefined
        );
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
    setProfileOpen(false);
    setRobotStudioOpen(false);
    setWelcomeOpen(false);
    setAuthError("");
    setBootstrap(null);
    setSession(null);
    await clearLocalAuthSession();
    try {
      await Promise.race([
        signOut(),
        new Promise((resolve) => setTimeout(resolve, 1200))
      ]);
    } catch {
      // ignore offline/network signOut failures
    }
  }

  const runApi = useCallback(async (fn, successMsg, optimisticUpdater = null) => {
    mutationSeqRef.current += 1;
    inFlightMutationsRef.current += 1;
    if (typeof optimisticUpdater === "function") {
      setBootstrap((prev) => optimisticUpdater(prev));
    }
    let decremented = false;
    const finishMutation = () => {
      if (decremented) return;
      decremented = true;
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
    };
    try {
      const res = await fn();
      finishMutation();
      if (successMsg) showToast(successMsg);
      const currentTok = tokenRef.current;
      if (inFlightMutationsRef.current > 0) {
        needsReconcileRef.current = true;
      } else if (currentTok) {
        needsReconcileRef.current = false;
        const reconcileSeq = mutationSeqRef.current;
        if (typeof optimisticUpdater === "function") {
          loadBootstrap(currentTok, { silent: true, expectedSeq: reconcileSeq });
        } else {
          await loadBootstrap(currentTok, { silent: true, expectedSeq: reconcileSeq });
        }
      }
      return res ?? true;
    } catch (err) {
      finishMutation();
      if (err?.status === 401) {
        setBootstrap(null);
        setAuthError(err.detail || "Tu sesión expiró. Vuelve a entrar con Google.");
        await clearLocalAuthSession();
        setSession(null);
        return false;
      }
      showToast(err.detail || "No se pudo completar la acción.");
      const shouldReconcile = typeof optimisticUpdater === "function" || needsReconcileRef.current;
      const currentTok = tokenRef.current;
      if (inFlightMutationsRef.current > 0) {
        if (typeof optimisticUpdater === "function") needsReconcileRef.current = true;
      } else if (shouldReconcile && currentTok) {
        needsReconcileRef.current = false;
        await loadBootstrap(currentTok, { silent: true, expectedSeq: mutationSeqRef.current });
      }
      return false;
    }
  }, [clearLocalAuthSession, loadBootstrap, showToast]);

  const handleVoteActivity = useCallback(
    (id, vote_type) =>
      runApi(
        () => apiRequest(`/api/activities/${id}/vote`, { method: "POST", body: { vote_type }, token: tokenRef.current }),
        null,
        (prev) => applyOptimisticVote(prev, id, vote_type)
      ),
    [runApi]
  );

  const handleToggleSupplyClaim = useCallback(
    (id) =>
      runApi(
        () => apiRequest(`/api/supplies/${id}/claim`, { method: "POST", token: tokenRef.current }),
        null,
        (prev) => applyOptimisticSupplyClaim(prev, id)
      ),
    [runApi]
  );

  const handleToggleResponsible = useCallback(
    (id) =>
      runApi(
        () => apiRequest(`/api/activities/${id}/responsible`, { method: "POST", token: tokenRef.current }),
        "Responsable actualizado",
        (prev) => applyOptimisticResponsible(prev, id)
      ),
    [runApi]
  );

  const handleUpdateSchedule = useCallback(
    (id, payload) =>
      runApi(
        () => apiRequest(`/api/activities/${id}/schedule`, { method: "PATCH", body: payload, token: tokenRef.current }),
        "Horario actualizado"
      ),
    [runApi]
  );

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
          <div style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="mono" style={{ fontSize: "0.86rem", color: "var(--ink)" }}>
              {wakingServer ? "Despertando servidor..." : "Conectando con Pusio.26..."}
            </span>
            {wakingServer && (
              <span style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                Tarda ~20 s tras estar en reposo
              </span>
            )}
          </div>
        </div>
      );
    }
    if (session && authError) {
      return (
        <div className="login-gate-wrap">
          <div className="modal-panel" style={{ maxWidth: 420, textAlign: "center" }}>
            <span className="bento-eyebrow">Conexión temporal</span>
            <h3 style={{ margin: "4px 0 0", fontSize: "1.12rem" }}>No se pudo conectar con Pusio.26</h3>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--ink-secondary)" }}>
              Si el servidor estaba en reposo, tarda unos segundos en despertar. Intenta de nuevo.
            </p>
            {authError && (
              <p className="helper-text" style={{ margin: 0 }}>{authError}</p>
            )}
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

  const handleSelectOwnTransport = async (transportTime) => {
    const existingCfg = myUserRow?.robot_config || {};
    const nextCfg = {
      ...existingCfg,
      _meta: {
        ...(existingCfg._meta || {}),
        transport_mode: "own",
        transport_time: transportTime || ""
      }
    };
    await runApi(async () => {
      await apiRequest("/api/cars/my-seat", { method: "DELETE", token: tokenRef.current });
      return apiRequest("/api/group/robot", {
        method: "PATCH",
        body: { robot_config: nextCfg },
        token: tokenRef.current
      });
    }, "Transporte guardado: llegas por tu cuenta");
  };

  const handleUpdateEventConfig = (payload) =>
    runApi(
      () => apiRequest("/api/admin/event-config", { method: "PATCH", body: payload, token: tokenRef.current }),
      null,
      (prev) => ({
        ...prev,
        event_config: {
          ...(prev.event_config || {}),
          ...payload,
          ...(payload.voting_override === "open"
            ? { is_voting_open: true }
            : payload.voting_override === "closed"
            ? { is_voting_open: false }
            : {})
        }
      })
    );

  const handleMarkSuperBought = (supplyIds, bought = true) =>
    runApi(
      () =>
        apiRequest("/api/super/mark-bought", {
          method: "POST",
          body: { supply_ids: supplyIds, bought },
          token: tokenRef.current
        }),
      bought ? "Marcado como comprado" : "Devuelto a pendientes",
      (prev) => {
        const cur = new Set((prev.event_config?.super_checked_ids || []).map(Number));
        supplyIds.forEach((id) => {
          if (bought) cur.add(Number(id));
          else cur.delete(Number(id));
        });
        return {
          ...prev,
          event_config: {
            ...(prev.event_config || {}),
            super_checked_ids: Array.from(cur)
          }
        };
      }
    );

  const handleScanReceipt = async (payload) => {
    try {
      const res = await apiRequest("/api/expenses/scan-receipt", {
        method: "POST",
        body: payload,
        token: tokenRef.current,
        timeoutMs: 30000
      });
      if (res?.source === "gemini") {
        showToast(`Ticket leído: ${res.store} ($${res.total_mxn})`);
      } else if (res?.reason) {
        showToast(res.reason);
      }
      return res;
    } catch (err) {
      showToast(err.detail || "No se pudo escanear el ticket.");
      return null;
    }
  };

  return (
    <>
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        eventConfig={bootstrap.event_config}
        theme={theme}
        onToggleTheme={toggleTheme}
        isAdmin={me.role === "admin"}
        onOpenAdmin={() => setAdminSuperOpen(true)}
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
            onVoteActivity={handleVoteActivity}
            onCreateActivity={(payload) =>
              runApi(() => apiRequest("/api/activities", { method: "POST", body: payload, token: tokenRef.current }), "Propuesta publicada")
            }
            onAdminSetStatus={(id, decision_status) =>
              runApi(
                () => apiRequest(`/api/activities/${id}/status`, { method: "PATCH", body: { decision_status }, token: tokenRef.current }),
                "Estado actualizado"
              )
            }
            onUpdateSchedule={handleUpdateSchedule}
            onToggleResponsible={handleToggleResponsible}
            onDeleteActivity={(id) =>
              runApi(() => apiRequest(`/api/activities/${id}`, { method: "DELETE", token: tokenRef.current }), "Actividad eliminada")
            }
            onToggleSupplyClaim={handleToggleSupplyClaim}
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
            onSuggestSupplies={async (payload) => {
              try {
                return await apiRequest("/api/activities/suggest-supplies", { method: "POST", body: payload, token });
              } catch (err) {
                showToast(err.detail || "No se pudieron generar sugerencias.");
                return null;
              }
            }}
            onNavigateTab={setActiveTab}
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
            onSelectOwnTransport={handleSelectOwnTransport}
            onToggleSupplyClaim={handleToggleSupplyClaim}
            onDeleteSupply={(supId) =>
              runApi(() => apiRequest(`/api/supplies/${supId}`, { method: "DELETE", token }), "Insumo eliminado")
            }
            onToggleBoardGameOwner={(activityId, gameId) =>
              runApi(
                () => apiRequest(`/api/activities/${activityId}/boardgames/${encodeURIComponent(gameId)}/owner`, { method: "POST", token }),
                null,
                (prev) => applyOptimisticBoardGameOwner(prev, activityId, gameId)
              )
            }
            onAddBoardGame={(activityId, name, bring_it = true) =>
              runApi(
                () => apiRequest(`/api/activities/${activityId}/boardgames`, { method: "POST", body: { name, bring_it }, token }),
                "Juego agregado"
              )
            }
            onDeleteBoardGame={(activityId, gameId) =>
              runApi(() => apiRequest(`/api/activities/${activityId}/boardgames/${encodeURIComponent(gameId)}`, { method: "DELETE", token }), "Juego eliminado")
            }
            onCreateBasicSupply={(payload) =>
              runApi(() => apiRequest("/api/supplies", { method: "POST", body: payload, token }), "Agregado a la Lista del Súper")
            }
            onUpdateEventConfig={handleUpdateEventConfig}
            onMarkSuperBought={handleMarkSuperBought}
            onCreateExpense={(payload) =>
              runApi(() => apiRequest("/api/expenses", { method: "POST", body: payload, token }), "Gasto registrado")
            }
            onDeleteExpense={(expId) =>
              runApi(() => apiRequest(`/api/expenses/${expId}`, { method: "DELETE", token }), "Gasto eliminado")
            }
            onScanReceipt={handleScanReceipt}
            onNavigateTab={setActiveTab}
            onRestrictedAttempt={() => showToast(me.restricted_message)}
            onCopySuccess={(msg) => showToast(msg)}
          />
        )}

        {activeTab === "group" && (
          <GroupView
            bootstrap={bootstrap}
            theme={theme}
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
                null
              )
            }
            onSubmitContest={(payload) =>
              runApi(() => apiRequest("/api/contest/submissions", { method: "PUT", body: payload, token }), "¡Tu Pus.io ya está arriba!")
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

      {me.role === "admin" && adminSuperOpen && (
        <ChunkErrorBoundary onClose={() => setAdminSuperOpen(false)}>
          <Suspense fallback={<ModalSuspenseFallback label="Cargando control..." />}>
            <AdminSuperModal
              open={adminSuperOpen}
              bootstrap={bootstrap}
              onClose={() => setAdminSuperOpen(false)}
              onUpdateEventConfig={handleUpdateEventConfig}
              onAddSuperSupply={(payload) =>
                runApi(() => apiRequest("/api/supplies", { method: "POST", body: payload, token }), "Agregado a la Lista del Súper")
              }
              onSetActivityStatus={(id, decision_status) =>
                runApi(
                  () => apiRequest(`/api/activities/${id}/status`, { method: "PATCH", body: { decision_status }, token }),
                  "Estado actualizado"
                )
              }
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      {toast && (
        <div className="toast-bar" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}
