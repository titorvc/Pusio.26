import React, { useState, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import { Plus, ThumbsUp, ThumbsDown, Check, UtensilsCrossed, Sparkles, GripVertical } from "lucide-react";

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
          <div className="modal-panel" style={{ maxWidth: 380, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <span className="bento-eyebrow">Error de carga</span>
            <h3 style={{ margin: "2px 0 0", fontSize: "1.05rem" }}>No se pudo cargar este panel</h3>
            <p className="helper-text">Verifica tu conexión o recarga la página.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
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
      <div className="modal-panel" style={{ maxWidth: 260, textAlign: "center", margin: "auto" }}>
        <span className="mono" style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>{label}</span>
      </div>
    </div>
  );
}

const ActivityCard = React.memo(
  function ActivityCard({
    act,
    isFood,
    canMove,
    myEmail,
    onDragStart,
    onDragEnd,
    onSelect,
    onVote
  }) {
    const hasUp = (act.votes || []).some((em) => String(em).toLowerCase() === myEmail);
    const hasDown = (act.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
    const isConfirmed = act.decision_status === "confirmed";
    const netVotes = Math.max(0, (act.votes || []).length - (act.downvotes || []).length);
    const quorumTarget = act.quorum_target || 5;
    const actSupplies = act.supplies || [];
    const coveredCount = actSupplies.filter(
      (s) => (s.claimers || []).length >= (s.target_qty || 1)
    ).length;
    const barPct = isConfirmed
      ? actSupplies.length === 0
        ? 100
        : Math.round(act.supply_coverage_pct ?? 0)
      : netVotes <= 0
      ? 0
      : Math.min(100, Math.round((netVotes / quorumTarget) * 100));
    const barLabel = isConfirmed
      ? actSupplies.length > 0
        ? `Insumos: ${coveredCount}/${actSupplies.length} cubiertos`
        : "Confirmada · Sin insumos pendientes"
      : `Quórum: ${netVotes} de ${quorumTarget} votos netos`;
    const barTitle = isConfirmed
      ? actSupplies.length === 0
        ? "Confirmada · Lista sin insumos pendientes"
        : `Insumos cubiertos: ${barPct}% (${coveredCount}/${actSupplies.length})`
      : `Votos: ${netVotes}/${quorumTarget}`;

    return (
      <article
        role="button"
        tabIndex={0}
        aria-label={`Ver detalles de ${act.title}`}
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
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              {canMove && (
                <GripVertical
                  size={14}
                  style={{ color: "var(--ink-muted)", flexShrink: 0 }}
                  title="Arrastra o abre para mover horario"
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
                  En votación &middot; {netVotes}/{quorumTarget}
                </span>
              )}
              {!isConfirmed && act.auto_confirm_locked && (
                <span className="status-badge is-review">En revisión</span>
              )}
              {act.responsible_name && (
                <span>Encargado: {act.responsible_name}</span>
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
            {(actSupplies.length > 0 || !isConfirmed) && (
              <span className="mono" style={{ fontWeight: 600 }}>
                {barPct}%
              </span>
            )}
          </div>
          <div className="chromatic-track" title={barTitle}>
            <div
              className={`chromatic-fill tier-${act.chromatic_tier}`}
              style={{ width: `${barPct}%` }}
            />
          </div>
        </div>

        <div className="card-footer-hint">
          <span>
            Toca para ver detalles{actSupplies.length ? ` e insumos (${actSupplies.length})` : ""} &rsaquo;
          </span>
        </div>
      </article>
    );
  },
  (prev, next) =>
    prev.act === next.act &&
    prev.isFood === next.isFood &&
    prev.canMove === next.canMove &&
    prev.myEmail === next.myEmail &&
    prev.onVote === next.onVote &&
    prev.onSelect === next.onSelect &&
    prev.onDragStart === next.onDragStart &&
    prev.onDragEnd === next.onDragEnd
);

const STAGES = [
  { key: "stage0", label: "Sábado Mediodía", sub: "Almuerzo & Llegada", defaultTime: "12:30" },
  { key: "stage1", label: "Sábado Tarde", sub: "Playa & Ambiente", defaultTime: "16:00" },
  { key: "stage2", label: "Sábado Noche", sub: "Cena & Juegos", defaultTime: "19:30" },
  { key: "stage2b", label: "Sábado Madrugada", sub: "After", defaultTime: "23:30" },
  { key: "stage3", label: "Domingo Mañana", sub: "Desayuno & Alberca", defaultTime: "10:00" }
];

function chromaticTierFromPct(pct) {
  if (pct <= 0) return "stone";
  if (pct < 25) return "green";
  if (pct < 50) return "mandarin";
  if (pct < 75) return "indigo";
  if (pct < 100) return "gold";
  return "ruby";
}

function isFoodActivity(act) {
  const cat = (act?.category || "").toLowerCase();
  return cat.includes("comida") || cat.includes("bebida") || cat.includes("cena") || cat.includes("desayun");
}

function formatClaimerName(email, userNameByEmail) {
  const key = String(email || "").toLowerCase();
  return userNameByEmail.get(key) || key.split("@")[0] || key;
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
  const [subView, setSubView] = useState("itinerary"); // 'itinerary' | 'bring'
  const [boardFilter, setBoardFilter] = useState("all"); // 'all' | 'confirmed' | 'proposed'
  const [bringFilter, setBringFilter] = useState("missing"); // 'missing' | 'mine' | 'all'
  const [proposeOpen, setProposeOpen] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState(null);
  const [draggedId, setDraggedId] = useState(null);
  const [dropStageKey, setDropStageKey] = useState(null);
  const [basicName, setBasicName] = useState("");
  const [basicQty, setBasicQty] = useState(2);
  const [basicNonEdible, setBasicNonEdible] = useState(false);
  const [addingBasic, setAddingBasic] = useState(false);
  const basicInputRef = useRef(null);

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
  const userNameByEmail = useMemo(() => {
    const map = new Map();
    users.forEach((u) => {
      const em = String(u?.email || "").toLowerCase();
      if (em) map.set(em, u.name || em.split("@")[0]);
    });
    return map;
  }, [users]);

  const confirmedGuestCount = useMemo(
    () => users.filter((u) => u.attendance === "confirmed").length,
    [users]
  );

  const activities = bootstrap.activities || [];
  const activeActivities = useMemo(() => activities.filter((a) => a.decision_status !== "cancelled"), [activities]);
  const cancelledActivities = useMemo(() => activities.filter((a) => a.decision_status === "cancelled"), [activities]);

  const confirmedActivitiesCount = useMemo(
    () => activeActivities.filter((a) => a.decision_status === "confirmed").length,
    [activeActivities]
  );
  const proposedActivitiesCount = useMemo(
    () => activeActivities.filter((a) => a.decision_status === "proposed").length,
    [activeActivities]
  );

  const unvotedProposedCount = useMemo(() => {
    return activeActivities.filter((a) => {
      if (a.decision_status !== "proposed") return false;
      const votedUp = (a.votes || []).some((em) => String(em).toLowerCase() === myEmail);
      const votedDown = (a.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
      return !votedUp && !votedDown;
    }).length;
  }, [activeActivities, myEmail]);

  const filteredActivities = useMemo(() => {
    if (boardFilter === "confirmed") return activeActivities.filter((a) => a.decision_status === "confirmed");
    if (boardFilter === "proposed") return activeActivities.filter((a) => a.decision_status === "proposed");
    return activeActivities;
  }, [activeActivities, boardFilter]);

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) || null,
    [activities, selectedActivityId]
  );

  // Insumos de actividades confirmadas + básicos (activity_id == null)
  const confirmedIds = useMemo(
    () => new Set(activeActivities.filter((a) => a.decision_status === "confirmed").map((a) => a.id)),
    [activeActivities]
  );
  const activityById = useMemo(() => {
    const m = new Map();
    activities.forEach((a) => m.set(a.id, a));
    return m;
  }, [activities]);

  const bringSupplies = useMemo(() => {
    return (bootstrap.supplies || []).filter((s) => s.activity_id === null || confirmedIds.has(s.activity_id));
  }, [bootstrap.supplies, confirmedIds]);

  const missingSupplies = useMemo(
    () => bringSupplies.filter((s) => (s.claimers || []).length < Math.max(1, s.target_qty || 1)),
    [bringSupplies]
  );
  const mySupplies = useMemo(
    () => bringSupplies.filter((s) => (s.claimers || []).some((em) => String(em).toLowerCase() === myEmail)),
    [bringSupplies, myEmail]
  );
  const myConfirmedActivitySuppliesCount = useMemo(
    () =>
      bringSupplies.filter(
        (s) => s.activity_id !== null && (s.claimers || []).some((em) => String(em).toLowerCase() === myEmail)
      ).length,
    [bringSupplies, myEmail]
  );

  const { totalSupplyUnits, coveredSupplyUnits, bringCoveragePct } = useMemo(() => {
    if (!bringSupplies.length) {
      return { totalSupplyUnits: 0, coveredSupplyUnits: 0, bringCoveragePct: 0 };
    }
    const total = bringSupplies.reduce((acc, s) => acc + Math.max(1, s.target_qty || 1), 0);
    const covered = bringSupplies.reduce(
      (acc, s) => acc + Math.min((s.claimers || []).length, Math.max(1, s.target_qty || 1)),
      0
    );
    return {
      totalSupplyUnits: total,
      coveredSupplyUnits: covered,
      bringCoveragePct: Math.round((covered / total) * 100)
    };
  }, [bringSupplies]);

  const bringTier = chromaticTierFromPct(bringCoveragePct);

  const visibleSupplies = useMemo(() => {
    if (bringFilter === "missing") return missingSupplies;
    if (bringFilter === "mine") return mySupplies;
    return bringSupplies;
  }, [bringSupplies, missingSupplies, mySupplies, bringFilter]);

  function focusBasicForm() {
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    if (basicInputRef.current) {
      basicInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
      basicInputRef.current.focus();
    }
  }

  async function handleAddBasic(e) {
    e.preventDefault();
    if (addingBasic) return;
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    if (!basicName.trim()) return;
    setAddingBasic(true);
    try {
      const ok = await onCreateBasicSupply({
        name: basicName.trim(),
        target_qty: Number(basicQty) || 1,
        is_non_edible: basicNonEdible,
        estimated_cost_mxn: basicNonEdible ? 0 : 150,
        activity_id: null
      });
      if (ok) {
        setBasicName("");
        setBasicNonEdible(false);
      }
    } finally {
      setAddingBasic(false);
    }
  }

  const itineraryIsDone =
    subView === "itinerary" && unvotedProposedCount === 0 && myConfirmedActivitySuppliesCount > 0;
  const bringIsDone = subView === "bring" && missingSupplies.length === 0;

  return (
    <section>
      <div className="section-intro">
        <span className="bento-eyebrow">
          {subView === "itinerary" ? "ITINERARIO COLABORATIVO" : "LISTA COMPARTIDA DE INSUMOS"}
        </span>
        <h2 className="section-title">
          {subView === "itinerary" ? "Plan de la posada" : "Qué llevar a Chelem"}
        </h2>
        <p className="section-subtitle">
          {subView === "itinerary"
            ? "Vota qué actividades y comidas quieres hacer (+5 votos netos confirman; 5 en contra descartan). Toca cualquier tarjeta para ver o apartar insumos."
            : "Insumos de planes confirmados y básicos de la casa. Marca «Yo lo llevo» en lo que puedas aportar."}
        </p>
      </div>

      <div className={`next-step-strip ${(itineraryIsDone || bringIsDone) ? "is-done" : ""}`}>
        {subView === "itinerary" ? (
          unvotedProposedCount > 0 ? (
            <span>
              <strong>Siguiente paso:</strong> te {unvotedProposedCount === 1 ? "falta" : "faltan"}{" "}
              <span className="mono">{unvotedProposedCount}</span> propuesta{unvotedProposedCount === 1 ? "" : "s"} por votar — usa 👍 o 👎 para ayudar a alcanzar el quórum.
            </span>
          ) : myConfirmedActivitySuppliesCount === 0 ? (
            <>
              <span>
                Ya votaste todas las propuestas. Ahora abre un plan confirmado o entra a «Qué llevar» para elegir un insumo.
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSubView("bring")}
              >
                Ir a Qué llevar
              </button>
            </>
          ) : (
            <span>
              <strong>¡Al día en el plan!</strong> Puedes proponer una nueva idea o revisar qué llevar.
            </span>
          )
        ) : (
          <span>
            {missingSupplies.length > 0 ? (
              <>
                <strong className="mono">{missingSupplies.length}</strong>{" "}
                insumo{missingSupplies.length === 1 ? "" : "s"} aún sin cubrir &middot; Tú llevas{" "}
                <strong className="mono">{mySupplies.length}</strong>.
              </>
            ) : (
              <>
                <strong>¡Todo cubierto!</strong> No hay insumos pendientes &middot; Tú llevas{" "}
                <strong className="mono">{mySupplies.length}</strong>.
              </>
            )}
          </span>
        )}
      </div>

      <div className="view-header-row">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <div className="segmented" role="tablist" aria-label="Subvistas de Plan">
            <button
              type="button"
              role="tab"
              aria-selected={subView === "itinerary"}
              className={`segmented-btn ${subView === "itinerary" ? "is-active" : ""}`}
              onClick={() => setSubView("itinerary")}
            >
              Itinerario
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === "bring"}
              className={`segmented-btn ${subView === "bring" ? "is-active" : ""}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
              onClick={() => setSubView("bring")}
            >
              <span className={`chromatic-dot tier-${bringTier}`} />
              <span>
                Qué llevar{missingSupplies.length > 0 ? ` (${missingSupplies.length})` : ""}
              </span>
            </button>
          </div>

          {subView === "itinerary" ? (
            <div className="pill-bar">
              {[
                { id: "all", label: `Todas (${activeActivities.length})` },
                { id: "confirmed", label: `Confirmadas (${confirmedActivitiesCount})` },
                { id: "proposed", label: `En votación (${proposedActivitiesCount})` }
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
          ) : (
            <div className="pill-bar">
              {[
                { id: "missing", label: `Faltan (${missingSupplies.length})` },
                { id: "mine", label: `Mis cosas (${mySupplies.length})` },
                { id: "all", label: `Todo (${bringSupplies.length})` }
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`filter-chip ${bringFilter === f.id ? "is-active" : ""}`}
                  onClick={() => setBringFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {subView === "itinerary" ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => (isRestricted ? onRestrictedAttempt() : setProposeOpen(true))}
          >
            <Plus size={15} /> Proponer actividad
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={focusBasicForm}
          >
            <Plus size={15} /> Agregar básico
          </button>
        )}
      </div>

      {subView === "itinerary" ? (
        <>
          {STAGES.map((st) => {
            const list = filteredActivities.filter((a) => (a.stage || "stage2") === st.key);
            const foodList = list.filter(isFoodActivity);
            const activityList = list.filter((a) => !isFoodActivity(a));
            // Mostrar Sábado Mediodía vacío solo en "Todas" (para recordar que falta agregar almuerzo) o al arrastrar
            if (!list.length && !draggedId && !(st.key === "stage0" && boardFilter === "all")) return null;
            const stageHasMovable = list.some(
              (a) => isAdmin || (!isRestricted && (a.author_email || "").toLowerCase() === myEmail)
            );

            const renderCard = (act, isFood) => {
              const canMove = isAdmin || (!isRestricted && (act.author_email || "").toLowerCase() === myEmail);
              return (
                <ActivityCard
                  key={act.id}
                  act={act}
                  isFood={isFood}
                  canMove={canMove}
                  myEmail={myEmail}
                  onDragStart={handleCardDragStart}
                  onDragEnd={handleCardDragEnd}
                  onSelect={handleCardSelect}
                  onVote={onVoteActivity}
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
                <div className="stage-header" style={{ flexWrap: "wrap" }}>
                  <div className="stage-title-wrap">
                    <span className="stage-time-badge mono">{st.defaultTime}</span>
                    <span className="stage-title">{st.label}</span>
                    <span className="stage-sub">&middot; {st.sub}</span>
                  </div>
                  {stageHasMovable && (
                    <span className="helper-text">Arrastra o abre para mover horario</span>
                  )}
                </div>

                {/* Prioridad 1: Banda cálida destacada "Qué vamos a comer" */}
                {foodList.length > 0 && (
                  <div className="food-priority-band">
                    <div className="food-priority-head">
                      <span className="food-priority-label">
                        <UtensilsCrossed size={14} /> Qué vamos a comer
                      </span>
                    </div>
                    <div className="bento-grid bento-grid-2">
                      {foodList.map((act) => renderCard(act, true))}
                    </div>
                  </div>
                )}

                {/* Prioridad 2: Banda fresca "Actividades & Dinámicas" */}
                {activityList.length > 0 && (
                  <div className="activities-sub-band">
                    <span className="activities-sub-label">
                      <Sparkles size={14} /> Actividades &amp; Dinámicas
                    </span>
                    <div className="bento-grid bento-grid-2">
                      {activityList.map((act) => renderCard(act, false))}
                    </div>
                  </div>
                )}

                {!list.length && (
                  <div style={{ textAlign: "center", padding: "14px 10px", fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                    {draggedId ? `Suelta aquí para mover a ${st.label}` : "Sin propuestas en este horario todavía."}
                  </div>
                )}
              </div>
            );
          })}

          {filteredActivities.length === 0 && !draggedId && boardFilter !== "all" && (
            <div className="empty-state-card" style={{ marginBottom: 20 }}>
              <span className="bento-eyebrow">
                {boardFilter === "confirmed" ? "SIN PLANES CONFIRMADOS" : "SIN PROPUESTAS EN VOTACIÓN"}
              </span>
              <h3 style={{ margin: 0, fontSize: "1.06rem" }}>
                {boardFilter === "confirmed"
                  ? "No hay actividades confirmadas todavía"
                  : "No hay propuestas pendientes de voto"}
              </h3>
              <p className="helper-text" style={{ maxWidth: "48ch" }}>
                {boardFilter === "confirmed"
                  ? "Cuando una propuesta alcance 5 votos netos a favor o el organizador la confirme, aparecerá aquí."
                  : "Todas las ideas actuales ya fueron confirmadas o descartadas."}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6, justifyContent: "center" }}>
                <button type="button" className="btn btn-sm" onClick={() => setBoardFilter("all")}>
                  Ver todas ({activeActivities.length})
                </button>
                {boardFilter === "confirmed" && proposedActivitiesCount > 0 ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setBoardFilter("proposed")}>
                    Ir a votación ({proposedActivitiesCount})
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => (isRestricted ? onRestrictedAttempt() : setProposeOpen(true))}
                  >
                    <Plus size={14} /> Proponer actividad
                  </button>
                )}
              </div>
            </div>
          )}

          {cancelledActivities.length > 0 && (
            <details className="sub-disclosure" style={{ marginTop: 18 }}>
              <summary>Descartadas ({cancelledActivities.length})</summary>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                {cancelledActivities.map((c) => (
                  <div key={c.id} className="supply-row">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ fontSize: "0.86rem", overflowWrap: "anywhere" }}>{c.title}</strong>
                      <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{c.category}</div>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "6px 12px", fontSize: "0.76rem", flexShrink: 0 }}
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
        </>
      ) : (
        <div className="bento-grid">
          <div className="bento-card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
              <span className="bento-eyebrow">COBERTURA GENERAL</span>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span className="mono" style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--ink)" }}>
                  {coveredSupplyUnits}/{totalSupplyUnits} cubiertos ({bringCoveragePct}%)
                </span>
                <span className={`chromatic-dot tier-${bringTier}`} />
              </div>
            </div>
            <div className="chromatic-track">
              <div className={`chromatic-fill tier-${bringTier}`} style={{ width: `${bringCoveragePct}%` }} />
            </div>
            <p className="helper-text" style={{ marginTop: 8 }}>
              Incluye insumos de planes confirmados + básicos de casa.
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {visibleSupplies.length === 0 ? (
              bringFilter === "missing" ? (
                <div className="empty-state-card">
                  <span className="bento-eyebrow">100% CUBIERTO</span>
                  <h3 style={{ margin: 0, fontSize: "1.08rem" }}>¡Todo cubierto!</h3>
                  <p className="helper-text" style={{ maxWidth: "46ch" }}>
                    Todos los insumos de actividades confirmadas y básicos ya tienen responsable.
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6, justifyContent: "center" }}>
                    <button type="button" className="btn btn-sm" onClick={() => setBringFilter("mine")}>
                      Ver «Mis cosas» ({mySupplies.length})
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setBringFilter("all")}>
                      Ver «Todo» ({bringSupplies.length})
                    </button>
                  </div>
                </div>
              ) : (
                <div className="empty-state-card">
                  <span className="bento-eyebrow">
                    {bringFilter === "mine" ? "TUS APORTES" : "SIN INSUMOS"}
                  </span>
                  <h3 style={{ margin: 0, fontSize: "1.04rem" }}>
                    {bringFilter === "mine"
                      ? "Aún no apartas ningún insumo"
                      : "No hay insumos en esta lista todavía"}
                  </h3>
                  <p className="helper-text" style={{ maxWidth: "46ch" }}>
                    {bringFilter === "mine"
                      ? "Explora los faltantes y marca «Yo lo llevo» en lo que quieras aportar."
                      : "Agrega un básico de casa abajo o confirma una actividad con insumos."}
                  </p>
                  {bringFilter === "mine" && missingSupplies.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ marginTop: 6 }}
                      onClick={() => setBringFilter("missing")}
                    >
                      Ver faltantes ({missingSupplies.length})
                    </button>
                  )}
                </div>
              )
            ) : (
              visibleSupplies.map((s) => {
                const claimers = s.claimers || [];
                const targetQty = Math.max(1, s.target_qty || 1);
                const isMine = claimers.some((em) => String(em).toLowerCase() === myEmail);
                const parentAct = s.activity_id ? activityById.get(s.activity_id) : null;
                const claimerNames = claimers.map((em) => formatClaimerName(em, userNameByEmail));

                return (
                  <div key={s.id} className="supply-row supply-row-wrap">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0, flex: "1 1 200px" }}>
                      <span className={`chromatic-dot tier-${s.chromatic_tier}`} style={{ marginTop: 6 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: "0.88rem", fontWeight: 600 }}>{s.name}</span>
                          {s.is_non_edible && (
                            <span className="status-badge is-muted">Equipo ($0)</span>
                          )}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                          {parentAct ? parentAct.title : "Básico de casa"}
                          {s.qty_hint ? ` · ${s.qty_hint}` : ""}
                        </div>
                        <div className="supply-claimers-line">
                          <span className="mono" style={{ fontWeight: 600 }}>
                            {claimers.length}/{targetQty} pers.
                          </span>{" "}
                          &middot;{" "}
                          {claimerNames.length > 0
                            ? `Lleva: ${claimerNames.join(", ")}`
                            : "Nadie asignado aún"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${isMine ? "btn-accent" : ""}`}
                      style={{ flexShrink: 0 }}
                      onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleSupplyClaim(s.id))}
                    >
                      {isMine ? (
                        <>
                          <Check size={13} /> Lo llevo
                        </>
                      ) : (
                        "Yo lo llevo"
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <form
            className="bento-card"
            style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}
            onSubmit={handleAddBasic}
          >
            <div>
              <span className="bento-eyebrow">¿Falta algo básico para la casa?</span>
              <p className="helper-text" style={{ marginTop: 2 }}>
                Hielo, café, servilletas, bloqueador o equipo compartido.
              </p>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
              <div className="field-group" style={{ flex: "1 1 220px" }}>
                <label className="field-label" htmlFor="basicSupplyName">
                  Artículo básico
                </label>
                <input
                  ref={basicInputRef}
                  id="basicSupplyName"
                  className="input"
                  placeholder="Ej. café, servilletas, bloqueador..."
                  value={basicName}
                  onChange={(e) => setBasicName(e.target.value)}
                  maxLength={120}
                />
              </div>
              <div className="field-group" style={{ width: 120 }}>
                <label className="field-label" htmlFor="basicSupplyQty">
                  Personas
                </label>
                <select
                  id="basicSupplyQty"
                  className="select"
                  value={basicQty}
                  onChange={(e) => setBasicQty(Number(e.target.value))}
                >
                  <option value={1}>1 pers.</option>
                  <option value={2}>2 pers.</option>
                  <option value={3}>3 pers.</option>
                  <option value={4}>4 pers.</option>
                </select>
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={addingBasic || !basicName.trim()}
              >
                {addingBasic ? "Agregando..." : "Agregar básico"}
              </button>
            </div>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "0.76rem",
                color: "var(--ink-secondary)",
                cursor: "pointer",
                width: "fit-content"
              }}
            >
              <input
                type="checkbox"
                checked={basicNonEdible}
                onChange={(e) => setBasicNonEdible(e.target.checked)}
              />
              <span>Equipo ($0) — no entra en presupuesto de comida</span>
            </label>
          </form>
        </div>
      )}

      {proposeOpen && (
        <PlanChunkErrorBoundary onClose={() => setProposeOpen(false)}>
          <Suspense fallback={<PlanLazyFallback label="Cargando propuesta..." />}>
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
          <Suspense fallback={<PlanLazyFallback label="Cargando detalles..." isDrawer />}>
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
