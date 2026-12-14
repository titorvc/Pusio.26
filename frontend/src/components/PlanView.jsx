import React, { useState, useMemo } from "react";
import { Plus, ThumbsUp, ThumbsDown, Check, UtensilsCrossed, Sparkles, GripVertical } from "lucide-react";
import ProposeModal from "./ProposeModal";
import ActivityDrawer from "./ActivityDrawer";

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
  const [addingBasic, setAddingBasic] = useState(false);

  const me = bootstrap.me;
  const myEmail = (me?.email || "").toLowerCase();
  const isAdmin = me?.role === "admin";
  const isRestricted = me?.role === "restricted_voter";

  const activities = bootstrap.activities || [];
  const activeActivities = useMemo(() => activities.filter((a) => a.decision_status !== "cancelled"), [activities]);
  const cancelledActivities = useMemo(() => activities.filter((a) => a.decision_status === "cancelled"), [activities]);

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

  const bringCoveragePct = useMemo(() => {
    if (!bringSupplies.length) return 0;
    const total = bringSupplies.reduce((acc, s) => acc + Math.max(1, s.target_qty || 1), 0);
    const covered = bringSupplies.reduce((acc, s) => acc + Math.min(s.claimers.length, Math.max(1, s.target_qty || 1)), 0);
    return Math.round((covered / total) * 100);
  }, [bringSupplies]);

  const bringTier = chromaticTierFromPct(bringCoveragePct);

  const visibleSupplies = useMemo(() => {
    if (bringFilter === "missing") return bringSupplies.filter((s) => s.claimers.length < (s.target_qty || 1));
    if (bringFilter === "mine") return bringSupplies.filter((s) => s.claimers.includes(myEmail));
    return bringSupplies;
  }, [bringSupplies, bringFilter, myEmail]);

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
        activity_id: null
      });
      if (ok) setBasicName("");
    } finally {
      setAddingBasic(false);
    }
  }

  return (
    <section>
      <div className="view-header-row">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <div className="segmented" role="tablist" aria-label="Subvistas de Plan">
            <button
              type="button"
              className={`segmented-btn ${subView === "itinerary" ? "is-active" : ""}`}
              onClick={() => setSubView("itinerary")}
            >
              Itinerario
            </button>
            <button
              type="button"
              className={`segmented-btn ${subView === "bring" ? "is-active" : ""}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
              onClick={() => setSubView("bring")}
            >
              <span className={`chromatic-dot tier-${bringTier}`} />
              Qué llevar
            </button>
          </div>

          {subView === "itinerary" ? (
            <div className="pill-bar">
              {[
                { id: "all", label: "Todas" },
                { id: "confirmed", label: "Confirmadas" },
                { id: "proposed", label: "En votación" }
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
                { id: "missing", label: "Faltan" },
                { id: "mine", label: "Mis cosas" },
                { id: "all", label: "Todo" }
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

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => (isRestricted ? onRestrictedAttempt() : setProposeOpen(true))}
        >
          <Plus size={15} /> Proponer
        </button>
      </div>

      {subView === "itinerary" ? (
        <>

          {STAGES.map((st) => {
            const list = filteredActivities.filter((a) => (a.stage || "stage2") === st.key);
            const foodList = list.filter(isFoodActivity);
            const activityList = list.filter((a) => !isFoodActivity(a));
            // Mostrar Sábado Mediodía vacío solo en "Todas" (para recordar que falta agregar almuerzo) o al arrastrar
            if (!list.length && !draggedId && !(st.key === "stage0" && boardFilter === "all")) return null;

            const renderCard = (act, isFood) => {
              const hasUp = (act.votes || []).some((em) => String(em).toLowerCase() === myEmail);
              const hasDown = (act.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
              const canMove = isAdmin || (!isRestricted && (act.author_email || "").toLowerCase() === myEmail);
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
              const barTitle = isConfirmed
                ? actSupplies.length === 0
                  ? "Confirmada · Lista sin insumos pendientes"
                  : `Insumos cubiertos: ${barPct}% (${coveredCount}/${actSupplies.length})`
                : `Votos: ${netVotes}/${quorumTarget}`;
              return (
                <article
                  key={act.id}
                  className={`activity-card ${isFood && isConfirmed ? "is-food-confirmed" : ""} ${canMove ? "is-draggable" : ""}`}
                  draggable={canMove}
                  onDragStart={(e) => {
                    if (!canMove) return;
                    setDraggedId(act.id);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(act.id));
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDropStageKey(null);
                  }}
                  onClick={() => setSelectedActivityId(act.id)}
                >
                  <div className="activity-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                        {canMove && (
                          <GripVertical size={14} style={{ color: "var(--ink-muted)", flexShrink: 0 }} title="Arrastra para mover de horario" />
                        )}
                        <h4 className="activity-title">{act.title}</h4>
                      </div>
                      <div className="activity-meta">
                        <span className="mono">{act.approx_time}</span>
                        {isConfirmed ? (
                          <>
                            <span>&middot;</span>
                            <span>
                              {actSupplies.length > 0
                                ? `Confirmada · ${coveredCount}/${actSupplies.length} insumos`
                                : "Confirmada"}
                            </span>
                          </>
                        ) : (
                          <>
                            <span>&middot;</span>
                            <span>
                              {netVotes}/{quorumTarget} votos
                              {act.auto_confirm_locked ? " · En revisión" : ""}
                            </span>
                          </>
                        )}
                        {act.responsible_name && (
                          <>
                            <span>&middot;</span>
                            <span>Encargado: {act.responsible_name}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="vote-pair" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={`vote-btn ${hasUp ? "is-up" : ""}`}
                        onClick={() => onVoteActivity(act.id, "up")}
                        aria-label="Votar a favor"
                      >
                        <ThumbsUp size={13} />
                        <span className="mono">{(act.votes || []).length}</span>
                      </button>
                      <button
                        type="button"
                        className={`vote-btn ${hasDown ? "is-down" : ""}`}
                        onClick={() => onVoteActivity(act.id, "down")}
                        aria-label="Votar en contra"
                      >
                        <ThumbsDown size={13} />
                        <span className="mono">{(act.downvotes || []).length}</span>
                      </button>
                    </div>
                  </div>
                  <div className="chromatic-track" title={barTitle}>
                    <div
                      className={`chromatic-fill tier-${act.chromatic_tier}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </article>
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
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span className="bento-eyebrow">Cobertura de Qué llevar</span>
              <span className={`chromatic-dot tier-${bringTier}`} />
            </div>
            <div className="chromatic-track">
              <div className={`chromatic-fill tier-${bringTier}`} style={{ width: `${bringCoveragePct}%` }} />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {visibleSupplies.length === 0 ? (
              <div className="bento-card" style={{ color: "var(--ink-muted)", fontSize: "0.86rem" }}>
                Sin insumos pendientes en este filtro.
              </div>
            ) : (
              visibleSupplies.map((s) => {
                const isMine = (s.claimers || []).some((em) => String(em).toLowerCase() === myEmail);
                const parentAct = s.activity_id ? activityById.get(s.activity_id) : null;
                return (
                  <div key={s.id} className="supply-row">
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                      <span className={`chromatic-dot tier-${s.chromatic_tier}`} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "0.88rem", fontWeight: 600 }}>{s.name}</div>
                        <div style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                          {parentAct ? parentAct.title : "Básico de casa"}
                          {s.qty_hint ? ` · ${s.qty_hint}` : ""}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`btn ${isMine ? "btn-accent" : ""}`}
                      style={{ padding: "6px 12px", fontSize: "0.78rem", flexShrink: 0 }}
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
            style={{ padding: 14, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}
            onSubmit={handleAddBasic}
          >
            <input
              className="input"
              style={{ flex: "1 1 220px" }}
              placeholder="+ Agregar básico de casa (ej. café, servilletas, bloqueador)..."
              value={basicName}
              onChange={(e) => setBasicName(e.target.value)}
            />
            <select
              className="select"
              style={{ width: 110 }}
              value={basicQty}
              onChange={(e) => setBasicQty(Number(e.target.value))}
            >
              <option value={1}>1 pers.</option>
              <option value={2}>2 pers.</option>
              <option value={3}>3 pers.</option>
            </select>
            <button type="submit" className="btn" disabled={addingBasic || !basicName.trim()}>
              {addingBasic ? "Agregando..." : "Agregar"}
            </button>
          </form>
        </div>
      )}

      <ProposeModal
        open={proposeOpen}
        onClose={() => setProposeOpen(false)}
        onSubmit={onCreateActivity}
      />

      <ActivityDrawer
        activity={selectedActivity}
        me={me}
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
    </section>
  );
}
