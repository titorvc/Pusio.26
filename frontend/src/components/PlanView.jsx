import React, { useState, useMemo, useCallback, useEffect, lazy, Suspense } from "react";
import {
  Plus,
  ThumbsUp,
  ThumbsDown,
  UtensilsCrossed,
  Sparkles,
  GripVertical,
  UserCheck,
  UserPlus,
  ShoppingBag,
  Trash2,
  X
} from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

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
          <div className="modal-panel" style={{ maxWidth: 360, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: "1.02rem" }}>No se pudo cargar este panel</h3>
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
      <div className="modal-panel" style={{ maxWidth: 240, textAlign: "center", margin: "auto" }}>
        <span className="mono" style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>{label}</span>
      </div>
    </div>
  );
}

function ProgressRing({ pct, colorVar }) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = 19;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <svg className="plan-ring-svg" width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
      <circle cx="23" cy="23" r={r} fill="none" stroke="var(--border)" strokeWidth="4" />
      <circle
        cx="23"
        cy="23"
        r={r}
        fill="none"
        stroke={colorVar}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 23 23)"
      />
      <text
        x="23"
        y="23"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="10.5"
        fontWeight="700"
        fill="var(--ink)"
        className="mono"
      >
        {clamped}%
      </text>
    </svg>
  );
}

const ActivityCard = React.memo(
  function ActivityCard({
    act,
    isFood,
    canMove,
    myEmail,
    isRestricted,
    onDragStart,
    onDragEnd,
    onSelect,
    onVote,
    onToggleResponsible,
    onRestrictedAttempt
  }) {
    const hasUp = (act.votes || []).some((em) => String(em).toLowerCase() === myEmail);
    const hasDown = (act.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
    const isConfirmed = act.decision_status === "confirmed";
    const netVotes = Math.max(0, (act.votes || []).length - (act.downvotes || []).length);
    const quorumTarget = act.quorum_target || 5;
    const votePct = netVotes <= 0 ? 0 : Math.min(100, Math.round((netVotes / quorumTarget) * 100));
    const isMyResp = Boolean(act.responsible_email && act.responsible_email.toLowerCase() === myEmail);

    return (
      <article
        role="button"
        tabIndex={0}
        aria-label={act.title}
        className={`activity-card ${isFood && isConfirmed ? "is-food-confirmed" : ""} ${canMove ? "is-draggable" : ""}`}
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
                <span className="status-badge is-confirmed">Confirmada</span>
              ) : (
                <span className="status-badge is-proposed">
                  {netVotes}/{quorumTarget} votos
                </span>
              )}
            </div>
          </div>

          <div
            className="vote-pair"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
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
        </div>

        {!isConfirmed ? (
          <div className="chromatic-track" title={`Votos: ${netVotes}/${quorumTarget}`}>
            <div
              className={`chromatic-fill tier-${act.chromatic_tier}`}
              style={{ width: `${votePct}%` }}
            />
          </div>
        ) : (
          <div
            className="responsible-row"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {act.responsible_name ? (
              <span className={`responsible-pill ${isMyResp ? "is-me" : ""}`}>
                <UserCheck size={13} />
                <span>{act.responsible_name}</span>
              </span>
            ) : (
              <span className="responsible-pill is-missing">Sin encargado</span>
            )}

            {(!act.responsible_name || isMyResp) && (
              <button
                type="button"
                className={`btn btn-sm ${isMyResp ? "" : "btn-accent"}`}
                onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleResponsible(act.id))}
              >
                {isMyResp ? (
                  "Soltar"
                ) : (
                  <>
                    <UserPlus size={13} /> Me encargo
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </article>
    );
  },
  (prev, next) =>
    prev.act === next.act &&
    prev.isFood === next.isFood &&
    prev.canMove === next.canMove &&
    prev.myEmail === next.myEmail &&
    prev.isRestricted === next.isRestricted &&
    prev.onVote === next.onVote &&
    prev.onSelect === next.onSelect &&
    prev.onToggleResponsible === next.onToggleResponsible &&
    prev.onDragStart === next.onDragStart &&
    prev.onDragEnd === next.onDragEnd
);

function ShoppingListModal({
  open,
  onClose,
  supplies,
  activityById,
  myEmail,
  isAdmin,
  isRestricted,
  onCreateBasicSupply,
  onDeleteSupply,
  onRestrictedAttempt
}) {
  const [filter, setFilter] = useState("all"); // 'all' | 'basics' | 'activities'
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const basics = useMemo(() => supplies.filter((s) => s.activity_id === null), [supplies]);
  const actSupplies = useMemo(() => supplies.filter((s) => s.activity_id !== null), [supplies]);
  const visible = filter === "basics" ? basics : filter === "activities" ? actSupplies : supplies;

  if (!open) return null;

  async function handleAdd(e) {
    e.preventDefault();
    if (adding) return;
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    if (!name.trim()) return;
    setAdding(true);
    try {
      const ok = await onCreateBasicSupply({
        name: name.trim(),
        target_qty: 1,
        is_non_edible: false,
        estimated_cost_mxn: 150,
        activity_id: null
      });
      if (ok) setName("");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shopping-list-title"
      onClick={onClose}
    >
      <div
        className="modal-panel"
        style={{ maxWidth: 520, maxHeight: "84dvh", display: "flex", flexDirection: "column", gap: 12 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <h3 id="shopping-list-title" style={{ margin: 0, fontSize: "1.08rem" }}>
            Lista de compras ({supplies.length})
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="pill-bar">
          {[
            { id: "all", label: `Todo (${supplies.length})` },
            { id: "basics", label: `Casa (${basics.length})` },
            { id: "activities", label: `Actividades (${actSupplies.length})` }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`filter-chip ${filter === f.id ? "is-active" : ""}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, overflowY: "auto", flex: 1, minHeight: 120 }}>
          {visible.length === 0 ? (
            <p className="helper-text" style={{ textAlign: "center", padding: "18px 0" }}>
              Sin artículos en esta vista.
            </p>
          ) : (
            visible.map((s) => {
              const parentAct = s.activity_id ? activityById.get(s.activity_id) : null;
              const canDelete = isAdmin || (!isRestricted && (s.added_by_email || "").toLowerCase() === myEmail);
              return (
                <div key={s.id} className="supply-row" style={{ padding: "8px 10px" }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: "0.86rem", fontWeight: 600 }}>{s.name}</div>
                    <div style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>
                      {parentAct ? parentAct.title : "Casa"}
                      {s.qty_hint ? ` · ${s.qty_hint}` : ""}
                    </div>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onDeleteSupply(s.id)}
                      aria-label={`Eliminar ${s.name}`}
                      title="Eliminar"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleAdd} style={{ display: "flex", gap: 8, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
          <input
            className="input"
            placeholder="Agregar artículo..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            style={{ flex: 1 }}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={adding || !name.trim()}>
            <Plus size={14} /> {adding ? "..." : "Agregar"}
          </button>
        </form>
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
  const [boardFilter, setBoardFilter] = useState("all"); // 'all' | 'proposed' | 'no_responsible' | 'confirmed'
  const [proposeOpen, setProposeOpen] = useState(false);
  const [shoppingOpen, setShoppingOpen] = useState(false);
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

  const confirmedActivities = useMemo(
    () => activeActivities.filter((a) => a.decision_status === "confirmed"),
    [activeActivities]
  );
  const proposedActivities = useMemo(
    () => activeActivities.filter((a) => a.decision_status === "proposed"),
    [activeActivities]
  );

  const unvotedProposedCount = useMemo(() => {
    return proposedActivities.filter((a) => {
      const votedUp = (a.votes || []).some((em) => String(em).toLowerCase() === myEmail);
      const votedDown = (a.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
      return !votedUp && !votedDown;
    }).length;
  }, [proposedActivities, myEmail]);

  const votedProposedCount = Math.max(0, proposedActivities.length - unvotedProposedCount);
  const votingPct =
    proposedActivities.length === 0
      ? 100
      : Math.round((votedProposedCount / proposedActivities.length) * 100);

  const assignedConfirmedCount = useMemo(
    () => confirmedActivities.filter((a) => Boolean(a.responsible_email)).length,
    [confirmedActivities]
  );
  const missingResponsibleCount = Math.max(0, confirmedActivities.length - assignedConfirmedCount);
  const responsiblePct =
    confirmedActivities.length === 0
      ? 100
      : Math.round((assignedConfirmedCount / confirmedActivities.length) * 100);

  const filteredActivities = useMemo(() => {
    if (boardFilter === "confirmed") return confirmedActivities;
    if (boardFilter === "proposed") return proposedActivities;
    if (boardFilter === "no_responsible") {
      return confirmedActivities.filter((a) => !a.responsible_email);
    }
    return activeActivities;
  }, [activeActivities, confirmedActivities, proposedActivities, boardFilter]);

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) || null,
    [activities, selectedActivityId]
  );

  const confirmedIds = useMemo(
    () => new Set(confirmedActivities.map((a) => a.id)),
    [confirmedActivities]
  );
  const activityById = useMemo(() => {
    const m = new Map();
    activities.forEach((a) => m.set(a.id, a));
    return m;
  }, [activities]);

  const shoppingSupplies = useMemo(
    () => (bootstrap.supplies || []).filter((s) => s.activity_id === null || confirmedIds.has(s.activity_id)),
    [bootstrap.supplies, confirmedIds]
  );

  return (
    <section>
      <div className="plan-rings-row">
        <button
          type="button"
          className={`plan-ring-card ${boardFilter === "proposed" ? "is-active" : ""}`}
          onClick={() => setBoardFilter((prev) => (prev === "proposed" ? "all" : "proposed"))}
        >
          <ProgressRing
            pct={votingPct}
            colorVar={unvotedProposedCount === 0 ? "var(--prog-green)" : "var(--accent)"}
          />
          <div className="plan-ring-body">
            <span className="plan-ring-title">Votación</span>
            <span className="plan-ring-sub">
              {confirmedActivities.length} listas &middot; {proposedActivities.length} por decidir
            </span>
            <span className={`plan-ring-cta ${unvotedProposedCount === 0 ? "is-done" : ""}`}>
              {unvotedProposedCount > 0 ? `Te faltan ${unvotedProposedCount} →` : "Votos al día ✓"}
            </span>
          </div>
        </button>

        <button
          type="button"
          className={`plan-ring-card ${boardFilter === "no_responsible" ? "is-active" : ""}`}
          onClick={() =>
            setBoardFilter((prev) => (prev === "no_responsible" ? "all" : "no_responsible"))
          }
        >
          <ProgressRing
            pct={responsiblePct}
            colorVar={missingResponsibleCount === 0 ? "var(--prog-green)" : "var(--prog-mandarin)"}
          />
          <div className="plan-ring-body">
            <span className="plan-ring-title">Responsables</span>
            <span className="plan-ring-sub">
              {assignedConfirmedCount}/{confirmedActivities.length} con encargado
            </span>
            <span className={`plan-ring-cta ${missingResponsibleCount === 0 ? "is-done" : ""}`}>
              {missingResponsibleCount > 0
                ? `${missingResponsibleCount} faltantes →`
                : "Todo cubierto ✓"}
            </span>
          </div>
        </button>
      </div>

      <div className="view-header-row">
        <div className="pill-bar">
          {[
            { id: "all", label: `Todas (${activeActivities.length})` },
            { id: "proposed", label: `Votar (${proposedActivities.length})` },
            { id: "no_responsible", label: `Sin encargado (${missingResponsibleCount})` },
            { id: "confirmed", label: `Confirmadas (${confirmedActivities.length})` }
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

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShoppingOpen(true)}
          >
            <ShoppingBag size={14} /> Compras ({shoppingSupplies.length})
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => (isRestricted ? onRestrictedAttempt() : setProposeOpen(true))}
          >
            <Plus size={14} /> Proponer
          </button>
        </div>
      </div>

      {STAGES.map((st) => {
        const list = filteredActivities.filter((a) => (a.stage || "stage2") === st.key);
        const foodList = list.filter(isFoodActivity);
        const activityList = list.filter((a) => !isFoodActivity(a));
        if (!list.length && !draggedId) return null;

        const renderCard = (act, isFood) => {
          const canMove = isAdmin || (!isRestricted && (act.author_email || "").toLowerCase() === myEmail);
          return (
            <ActivityCard
              key={act.id}
              act={act}
              isFood={isFood}
              canMove={canMove}
              myEmail={myEmail}
              isRestricted={isRestricted}
              onDragStart={handleCardDragStart}
              onDragEnd={handleCardDragEnd}
              onSelect={handleCardSelect}
              onVote={onVoteActivity}
              onToggleResponsible={onToggleResponsible}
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
              <div className="food-priority-band">
                <div className="food-priority-head">
                  <span className="food-priority-label">
                    <UtensilsCrossed size={14} /> Comida
                  </span>
                </div>
                <div className="bento-grid bento-grid-2">
                  {foodList.map((act) => renderCard(act, true))}
                </div>
              </div>
            )}

            {activityList.length > 0 && (
              <div className="activities-sub-band">
                <span className="activities-sub-label">
                  <Sparkles size={14} /> Actividades
                </span>
                <div className="bento-grid bento-grid-2">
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
          <h3 style={{ margin: 0, fontSize: "1.02rem" }}>
            {boardFilter === "no_responsible"
              ? "Todas las confirmadas tienen encargado"
              : boardFilter === "proposed"
              ? "No hay propuestas pendientes"
              : "Sin actividades en esta vista"}
          </h3>
          <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setBoardFilter("all")}>
            Ver todas ({activeActivities.length})
          </button>
        </div>
      )}

      {cancelledActivities.length > 0 && (
        <details className="sub-disclosure" style={{ marginTop: 16 }}>
          <summary>Descartadas ({cancelledActivities.length})</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
            {cancelledActivities.map((c) => (
              <div key={c.id} className="supply-row">
                <span style={{ fontSize: "0.86rem", fontWeight: 600, flex: 1 }}>{c.title}</span>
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

      <ShoppingListModal
        open={shoppingOpen}
        onClose={() => setShoppingOpen(false)}
        supplies={shoppingSupplies}
        activityById={activityById}
        myEmail={myEmail}
        isAdmin={isAdmin}
        isRestricted={isRestricted}
        onCreateBasicSupply={onCreateBasicSupply}
        onDeleteSupply={onDeleteSupply}
        onRestrictedAttempt={onRestrictedAttempt}
      />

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
