import React, { useState, useMemo, useCallback, lazy, Suspense } from "react";
import {
  Plus,
  ThumbsUp,
  ThumbsDown,
  UtensilsCrossed,
  Sparkles,
  GripVertical,
  UserCheck,
  UserPlus,
  Check,
  ArrowRight
} from "lucide-react";

const ProposeModal = lazy(() => import("./ProposeModal"));
const ActivityDrawer = lazy(() => import("./ActivityDrawer"));

class PlanChunkErrorBoundary extends React.Component {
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
          <div className="modal-panel" style={{ maxWidth: 340, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: "1rem" }}>No se pudo cargar este panel</h3>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 10 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => this.setState({ hasError: false })}>
                Reintentar
              </button>
              <button type="button" className="btn btn-sm" onClick={this.props.onClose}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function PlanLazyFallback({ label, isDrawer = false }) {
  return (
    <div className={isDrawer ? "drawer-backdrop" : "overlay-backdrop"} role="status" aria-live="polite" aria-label={label}>
      <div className="modal-panel" style={{ maxWidth: 220, textAlign: "center", margin: "auto" }}>
        <span className="mono" style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>{label}</span>
      </div>
    </div>
  );
}

const STAGES = [
  { key: "stage0", label: "Sábado Mediodía", sub: "Llegada", defaultTime: "12:30" },
  { key: "stage1", label: "Sábado Tarde", sub: "Playa", defaultTime: "16:00" },
  { key: "stage2", label: "Sábado Noche", sub: "Cena & Juegos", defaultTime: "19:30" },
  { key: "stage2b", label: "Sábado Madrugada", sub: "After", defaultTime: "23:30" },
  { key: "stage3", label: "Domingo Mañana", sub: "Desayuno", defaultTime: "10:00" }
];

function isFoodActivity(act) {
  const cat = (act?.category || "").toLowerCase();
  return cat.includes("comida") || cat.includes("bebida") || cat.includes("cena") || cat.includes("desayun");
}

function sortConfirmedFirst(list) {
  return [...list].sort((a, b) => {
    const ca = a.decision_status === "confirmed" ? 0 : 1;
    const cb = b.decision_status === "confirmed" ? 0 : 1;
    if (ca !== cb) return ca - cb;
    const ta = a.approx_time || "99:99";
    const tb = b.approx_time || "99:99";
    if (ta !== tb) return ta.localeCompare(tb);
    return (a.id || 0) - (b.id || 0);
  });
}

const ActivityCard = React.memo(
  function ActivityCard({
    act,
    isFood,
    canMove,
    isAdmin,
    myEmail,
    isRestricted,
    onDragStart,
    onDragEnd,
    onSelect,
    onVote,
    onToggleResponsible,
    onDeleteActivity,
    onRestrictedAttempt
  }) {
    const isConfirmed = act.decision_status === "confirmed";
    const hasResponsible = Boolean(act.responsible_name);
    const isMyResp = Boolean(act.responsible_email && act.responsible_email.toLowerCase() === myEmail);

    const hasUp = (act.votes || []).some((em) => String(em).toLowerCase() === myEmail);
    const hasDown = (act.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
    const netVotes = Math.max(0, (act.votes || []).length - (act.downvotes || []).length);
    const quorumTarget = act.quorum_target || 5;

    // 3 clear visual states:
    // 1. Confirmed + Responsible -> solid green, 100% bar
    // 2. Confirmed + Missing Responsible -> solid amber, 50% bar
    // 3. Proposed -> soft dashed card, vote progress bar
    const stateClass = isConfirmed
      ? hasResponsible
        ? "plan-card-ready"
        : "plan-card-needs-owner"
      : "plan-card-proposed";

    const barPct = isConfirmed
      ? hasResponsible
        ? 100
        : 50
      : netVotes <= 0
      ? 0
      : Math.min(100, Math.round((netVotes / quorumTarget) * 100));

    const barTier = isConfirmed
      ? hasResponsible
        ? "green"
        : "mandarin"
      : act.chromatic_tier || "stone";

    const barLabel = isConfirmed
      ? hasResponsible
        ? `Encargado: ${act.responsible_name}`
        : "Falta encargado"
      : `${netVotes} de ${quorumTarget} votos`;

    return (
      <article
        role="button"
        tabIndex={0}
        aria-label={act.title}
        className={`activity-card ${stateClass} ${isFood && isConfirmed ? "is-food-confirmed" : ""} ${canMove ? "is-draggable" : ""}`}
        draggable={canMove}
        onDragStart={(e) => {
          if (!canMove) return;
          onDragStart(act.id);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(act.id));
        }}
        onDragEnd={onDragEnd}
        onClick={() => onSelect(act.id)}
        onKeyDown={(e) => {
          if (
            e.target !== e.currentTarget &&
            e.target.closest("button, a, input, select, textarea, summary")
          ) {
            return;
          }
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(act.id);
          }
        }}
      >
        <div className="activity-card-top">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {canMove && (
                <GripVertical
                  size={14}
                  style={{ color: "var(--ink-muted)", flexShrink: 0 }}
                  aria-hidden="true"
                />
              )}
              <h4 className="activity-title">{act.title}</h4>
            </div>
            <div className="activity-meta">
              <span className="mono">{act.approx_time}</span>
              {isConfirmed ? (
                hasResponsible ? (
                  <span className="status-badge is-confirmed">Lista</span>
                ) : (
                  <span className="status-badge is-needs-owner">Confirmada</span>
                )
              ) : (
                <span className="status-badge is-proposed">En votación</span>
              )}
              {isAdmin && (
                <button
                  type="button"
                  className="text-danger-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`¿Eliminar "${act.title}" y sus insumos?`)) {
                      onDeleteActivity(act.id);
                    }
                  }}
                >
                  Eliminar
                </button>
              )}
            </div>
          </div>

          <div
            className="vote-pair"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {isConfirmed ? (
              hasResponsible ? (
                isMyResp ? (
                  <button
                    type="button"
                    className="responsible-pill is-me"
                    onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleResponsible(act.id))}
                    title="Toca para soltar"
                  >
                    <span>A cargo: {act.responsible_name}</span>
                  </button>
                ) : (
                  <span className="responsible-pill">
                    <span>A cargo: {act.responsible_name}</span>
                  </span>
                )
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleResponsible(act.id))}
                >
                  Encargarme
                </button>
              )
            ) : (
              <>
                <button
                  type="button"
                  className={`vote-btn ${hasUp ? "is-up" : ""}`}
                  onClick={() => onVote(act.id, "up")}
                  aria-pressed={hasUp}
                  aria-label={`Votar a favor de ${act.title}`}
                >
                  <span>Sí</span>
                  <span className="mono">{(act.votes || []).length}</span>
                </button>
                <button
                  type="button"
                  className={`vote-btn ${hasDown ? "is-down" : ""}`}
                  onClick={() => onVote(act.id, "down")}
                  aria-pressed={hasDown}
                  aria-label={`Votar en contra de ${act.title}`}
                >
                  <span>No</span>
                  <span className="mono">{(act.downvotes || []).length}</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              fontSize: "0.73rem",
              color: "var(--ink-secondary)"
            }}
          >
            <span>{barLabel}</span>
            <span className="mono" style={{ fontWeight: 600 }}>
              {barPct}%
            </span>
          </div>
          <div className="chromatic-track">
            <div
              className={`chromatic-fill tier-${barTier}`}
              style={{ width: `${barPct}%` }}
            />
          </div>
        </div>
      </article>
    );
  },
  (prev, next) =>
    prev.act === next.act &&
    prev.isFood === next.isFood &&
    prev.canMove === next.canMove &&
    prev.isAdmin === next.isAdmin &&
    prev.myEmail === next.myEmail &&
    prev.isRestricted === next.isRestricted &&
    prev.onVote === next.onVote &&
    prev.onSelect === next.onSelect &&
    prev.onToggleResponsible === next.onToggleResponsible &&
    prev.onDragStart === next.onDragStart &&
    prev.onDragEnd === next.onDragEnd
);

function getSmartGridClass(count) {
  if (count === 1) return "bento-grid plan-smart-grid is-count-1";
  if (count === 3) return "bento-grid plan-smart-grid is-count-3";
  if (count >= 5 && count % 2 === 1) return "bento-grid plan-smart-grid is-count-odd";
  return "bento-grid plan-smart-grid is-count-even";
}

export default function PlanView({
  bootstrap,
  onVoteActivity,
  onCreateActivity,
  onAdminSetStatus,
  onUpdateSchedule,
  onToggleResponsible,
  onDeleteActivity,
  onToggleSupplyClaim,
  onCreateBasicSupply,
  onUpdateSupply,
  onDeleteSupply,
  onAddBoardGame,
  onToggleBoardGameVote,
  onToggleBoardGameOwner,
  onDeleteBoardGame,
  onSuggestSupplies,
  onNavigateTab,
  onRestrictedAttempt
}) {
  const [boardFilter, setBoardFilter] = useState("all"); // 'all' | 'confirmed' | 'proposed'
  const [proposeOpen, setProposeOpen] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState(null);
  const [draggedId, setDraggedId] = useState(null);
  const [dropStageKey, setDropStageKey] = useState(null);

  const handleCardDragStart = useCallback((id) => setDraggedId(id), []);
  const handleCardDragEnd = useCallback(() => {
    setDraggedId(null);
    setDropStageKey(null);
  }, []);
  const handleCardSelect = useCallback((id) => setSelectedActivityId(id), []);

  const me = bootstrap.me;
  const myEmail = (me?.email || "").toLowerCase();
  const isAdmin = me?.role === "admin";
  const isRestricted = me?.role === "restricted_voter";

  const users = bootstrap.users || [];
  const confirmedGuestCount = useMemo(
    () => users.filter((u) => u.attendance === "confirmed").length,
    [users]
  );

  const activities = bootstrap.activities || [];
  const activeActivities = useMemo(() => activities.filter((a) => a.decision_status !== "cancelled"), [activities]);
  const cancelledActivities = useMemo(() => activities.filter((a) => a.decision_status === "cancelled"), [activities]);

  const confirmedCount = useMemo(
    () => activeActivities.filter((a) => a.decision_status === "confirmed").length,
    [activeActivities]
  );
  const proposedCount = useMemo(
    () => activeActivities.filter((a) => a.decision_status === "proposed").length,
    [activeActivities]
  );

  const filteredActivities = useMemo(() => {
    if (boardFilter === "confirmed") return activeActivities.filter((a) => a.decision_status === "confirmed");
    if (boardFilter === "proposed") return activeActivities.filter((a) => a.decision_status === "proposed");
    return activeActivities;
  }, [activeActivities, boardFilter]);

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) || null,
    [activities, selectedActivityId]
  );

  return (
    <section>
      <div className="view-header-row">
        <div className="pill-bar">
          {[
            { id: "all", label: `Todo (${activeActivities.length})` },
            { id: "confirmed", label: `Confirmadas (${confirmedCount})` },
            { id: "proposed", label: `Por votar (${proposedCount})` }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`filter-chip ${boardFilter === f.id ? "is-active" : ""}`}
              onClick={() => setBoardFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isAdmin && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setProposeOpen(true)}
          >
            + Proponer
          </button>
        )}
      </div>

      {STAGES.map((st) => {
        const list = filteredActivities.filter((a) => (a.stage || "stage2") === st.key);
        const foodList = sortConfirmedFirst(list.filter(isFoodActivity));
        const activityList = sortConfirmedFirst(list.filter((a) => !isFoodActivity(a)));
        if (!list.length && !draggedId) return null;

        const renderCard = (act, isFood) => {
          const canMove = isAdmin || (!isRestricted && (act.author_email || "").toLowerCase() === myEmail);
          return (
            <ActivityCard
              key={act.id}
              act={act}
              isFood={isFood}
              canMove={canMove}
              isAdmin={isAdmin}
              myEmail={myEmail}
              isRestricted={isRestricted}
              onDragStart={handleCardDragStart}
              onDragEnd={handleCardDragEnd}
              onSelect={handleCardSelect}
              onVote={onVoteActivity}
              onToggleResponsible={onToggleResponsible}
              onDeleteActivity={onDeleteActivity}
              onRestrictedAttempt={onRestrictedAttempt}
            />
          );
        };

        return (
          <div
            key={st.key}
            className={`stage-group ${dropStageKey === st.key ? "is-drop-over" : ""}`}
            onDragOver={(e) => {
              if (!draggedId) return;
              e.preventDefault();
              setDropStageKey(st.key);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget) && dropStageKey === st.key) {
                setDropStageKey(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const idNum = Number(e.dataTransfer.getData("text/plain") || draggedId);
              setDraggedId(null);
              setDropStageKey(null);
              if (!idNum) return;
              const targetAct = activities.find((a) => a.id === idNum);
              if (!targetAct || targetAct.stage === st.key) return;
              onUpdateSchedule(idNum, { stage: st.key, approx_time: st.defaultTime });
            }}
          >
            <div className="stage-header">
              <div className="stage-title-wrap">
                <span className="stage-time-badge mono">{st.defaultTime}</span>
                <span className="stage-title">{st.label}</span>
                <span className="stage-sub">&middot; {st.sub}</span>
              </div>
            </div>

            {foodList.length > 0 && (
              <div className="food-priority-band plan-band-lite">
                <div className="food-priority-head">
                  <span className="food-priority-label">
                    <UtensilsCrossed size={13} /> Comida
                  </span>
                </div>
                <div className={getSmartGridClass(foodList.length)}>
                  {foodList.map((act) => renderCard(act, true))}
                </div>
              </div>
            )}

            {activityList.length > 0 && (
              <div className="activities-sub-band plan-band-lite">
                <span className="activities-sub-label">
                  <Sparkles size={13} /> Actividades
                </span>
                <div className={getSmartGridClass(activityList.length)}>
                  {activityList.map((act) => renderCard(act, false))}
                </div>
              </div>
            )}

            {!list.length && draggedId && (
              <div style={{ textAlign: "center", padding: "12px 8px", fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                Suelta aquí para mover a {st.label}
              </div>
            )}
          </div>
        );
      })}

      {filteredActivities.length === 0 && !draggedId && (
        <div className="empty-state-card" style={{ marginBottom: 20 }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>
            {boardFilter === "confirmed"
              ? "Sin actividades confirmadas todavía"
              : "No hay propuestas pendientes"}
          </h3>
          <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setBoardFilter("all")}>
            Ver todo ({activeActivities.length})
          </button>
        </div>
      )}

      {cancelledActivities.length > 0 && (
        <details className="sub-disclosure" style={{ marginTop: 16 }}>
          <summary>Descartadas ({cancelledActivities.length})</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
            {cancelledActivities.map((c) => (
              <div key={c.id} className="supply-row" style={{ padding: "8px 10px" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600, flex: 1 }}>{c.title}</span>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onAdminSetStatus(c.id, "proposed")}
                  >
                    Reactivar
                  </button>
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      {proposeOpen && (
        <PlanChunkErrorBoundary onClose={() => setProposeOpen(false)}>
          <Suspense fallback={<PlanLazyFallback label="Cargando..." />}>
            <ProposeModal
              open={proposeOpen}
              onClose={() => setProposeOpen(false)}
              onSubmit={onCreateActivity}
              onSuggestSupplies={onSuggestSupplies}
              confirmedCount={confirmedGuestCount}
            />
          </Suspense>
        </PlanChunkErrorBoundary>
      )}

      {Boolean(selectedActivity) && (
        <PlanChunkErrorBoundary onClose={() => setSelectedActivityId(null)}>
          <Suspense fallback={<PlanLazyFallback label="Cargando..." isDrawer />}>
            <ActivityDrawer
              activity={selectedActivity}
              me={me}
              users={users}
              onClose={() => setSelectedActivityId(null)}
              onVote={onVoteActivity}
              onToggleSupplyClaim={onToggleSupplyClaim}
              onCreateSupply={onCreateBasicSupply}
              onUpdateSupply={onUpdateSupply}
              onDeleteSupply={onDeleteSupply}
              onAddBoardGame={onAddBoardGame}
              onToggleBoardGameVote={onToggleBoardGameVote}
              onToggleBoardGameOwner={onToggleBoardGameOwner}
              onDeleteBoardGame={onDeleteBoardGame}
              onAdminSetStatus={onAdminSetStatus}
              onUpdateSchedule={onUpdateSchedule}
              onToggleResponsible={onToggleResponsible}
              onDeleteActivity={onDeleteActivity}
              onRestrictedAttempt={onRestrictedAttempt}
            />
          </Suspense>
        </PlanChunkErrorBoundary>
      )}
      {onNavigateTab && (
        <div className="flow-next-strip">
          <button type="button" className="btn btn-primary flow-next-cta" onClick={() => onNavigateTab("logistics")}>
            Continuar a 2 · Logística →
          </button>
        </div>
      )}
    </section>
  );
}
