import React, { useState, useMemo, useCallback, lazy, Suspense } from "react";
import { Plus, ThumbsUp, ThumbsDown, UserCheck, UserPlus } from "lucide-react";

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

const STAGE_META = {
  stage0: { order: 0, short: "Sáb · Mediodía", cls: "is-morning" },
  stage1: { order: 1, short: "Sáb · Tarde", cls: "is-afternoon" },
  stage2: { order: 2, short: "Sáb · Noche", cls: "is-night" },
  stage2b: { order: 3, short: "Madrugada", cls: "is-late" },
  stage3: { order: 4, short: "Dom · Mañana", cls: "is-sunday" }
};

function sortChronologically(list) {
  return [...list].sort((a, b) => {
    const oa = STAGE_META[a.stage]?.order ?? 2;
    const ob = STAGE_META[b.stage]?.order ?? 2;
    if (oa !== ob) return oa - ob;
    const ta = a.approx_time || "99:99";
    const tb = b.approx_time || "99:99";
    if (ta !== tb) return ta.localeCompare(tb);
    return (a.id || 0) - (b.id || 0);
  });
}

const PlanRow = React.memo(
  function PlanRow({
    act,
    myEmail,
    isRestricted,
    onSelect,
    onVote,
    onToggleResponsible,
    onRestrictedAttempt
  }) {
    const isConfirmed = act.decision_status === "confirmed";
    const stageInfo = STAGE_META[act.stage] || STAGE_META.stage2;
    const hasUp = (act.votes || []).some((em) => String(em).toLowerCase() === myEmail);
    const hasDown = (act.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
    const netVotes = Math.max(0, (act.votes || []).length - (act.downvotes || []).length);
    const quorumTarget = act.quorum_target || 5;
    const isMyResp = Boolean(act.responsible_email && act.responsible_email.toLowerCase() === myEmail);

    return (
      <article
        role="button"
        tabIndex={0}
        aria-label={act.title}
        className="plan-row"
        onClick={() => onSelect(act.id)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget && e.target.closest("button, a")) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(act.id);
          }
        }}
      >
        <div className={`moment-badge ${stageInfo.cls}`}>
          <span className="moment-badge-label">{stageInfo.short}</span>
          {act.approx_time && <span className="moment-badge-time mono">{act.approx_time}</span>}
        </div>

        <div className="plan-row-main">
          <h4 className="plan-row-title">{act.title}</h4>
          {!isConfirmed && (
            <span className="plan-row-quorum mono">
              {netVotes}/{quorumTarget}
            </span>
          )}
        </div>

        <div
          className="plan-row-action"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {isConfirmed ? (
            act.responsible_name ? (
              isMyResp ? (
                <button
                  type="button"
                  className="responsible-pill is-me"
                  onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleResponsible(act.id))}
                  title="Toca para soltar"
                >
                  <UserCheck size={13} />
                  <span>{act.responsible_name}</span>
                </button>
              ) : (
                <span className="responsible-pill">
                  <UserCheck size={13} />
                  <span>{act.responsible_name}</span>
                </span>
              )
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-accent"
                onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleResponsible(act.id))}
              >
                <UserPlus size={13} /> Me encargo
              </button>
            )
          ) : (
            <div className="vote-pair">
              <button
                type="button"
                className={`vote-btn ${hasUp ? "is-up" : ""}`}
                onClick={() => onVote(act.id, "up")}
                aria-pressed={hasUp}
                aria-label={`Votar a favor de ${act.title}`}
              >
                <ThumbsUp size={13} />
                <span className="mono">{(act.votes || []).length}</span>
              </button>
              <button
                type="button"
                className={`vote-btn ${hasDown ? "is-down" : ""}`}
                onClick={() => onVote(act.id, "down")}
                aria-pressed={hasDown}
                aria-label={`Votar en contra de ${act.title}`}
              >
                <ThumbsDown size={13} />
                <span className="mono">{(act.downvotes || []).length}</span>
              </button>
            </div>
          )}
        </div>
      </article>
    );
  },
  (prev, next) =>
    prev.act === next.act &&
    prev.myEmail === next.myEmail &&
    prev.isRestricted === next.isRestricted &&
    prev.onSelect === next.onSelect &&
    prev.onVote === next.onVote &&
    prev.onToggleResponsible === next.onToggleResponsible
);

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
  onRestrictedAttempt
}) {
  const [proposeOpen, setProposeOpen] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState(null);

  const handleSelect = useCallback((id) => setSelectedActivityId(id), []);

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
  const confirmedActivities = useMemo(
    () => sortChronologically(activities.filter((a) => a.decision_status === "confirmed")),
    [activities]
  );
  const proposedActivities = useMemo(
    () => sortChronologically(activities.filter((a) => a.decision_status === "proposed")),
    [activities]
  );
  const cancelledActivities = useMemo(
    () => activities.filter((a) => a.decision_status === "cancelled"),
    [activities]
  );

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) || null,
    [activities, selectedActivityId]
  );

  return (
    <section className="plan-minimal-wrap">
      <div className="plan-block">
        <div className="plan-block-head">
          <div className="plan-block-title-wrap">
            <h2 className="plan-block-title">Agenda confirmada</h2>
            <span className="plan-block-count mono">{confirmedActivities.length}</span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => (isRestricted ? onRestrictedAttempt() : setProposeOpen(true))}
          >
            <Plus size={14} /> Proponer
          </button>
        </div>

        {confirmedActivities.length === 0 ? (
          <p className="helper-text" style={{ padding: "8px 2px" }}>
            Aún no hay actividades confirmadas.
          </p>
        ) : (
          <div className="plan-list">
            {confirmedActivities.map((act) => (
              <PlanRow
                key={act.id}
                act={act}
                myEmail={myEmail}
                isRestricted={isRestricted}
                onSelect={handleSelect}
                onVote={onVoteActivity}
                onToggleResponsible={onToggleResponsible}
                onRestrictedAttempt={onRestrictedAttempt}
              />
            ))}
          </div>
        )}
      </div>

      {proposedActivities.length > 0 && (
        <div className="plan-block">
          <div className="plan-block-head">
            <div className="plan-block-title-wrap">
              <h2 className="plan-block-title">Por votar</h2>
              <span className="plan-block-count mono">{proposedActivities.length}</span>
            </div>
          </div>

          <div className="plan-list">
            {proposedActivities.map((act) => (
              <PlanRow
                key={act.id}
                act={act}
                myEmail={myEmail}
                isRestricted={isRestricted}
                onSelect={handleSelect}
                onVote={onVoteActivity}
                onToggleResponsible={onToggleResponsible}
                onRestrictedAttempt={onRestrictedAttempt}
              />
            ))}
          </div>
        </div>
      )}

      {cancelledActivities.length > 0 && (
        <details className="sub-disclosure">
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
    </section>
  );
}
