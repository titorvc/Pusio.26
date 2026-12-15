import React, { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { X, ThumbsUp, ThumbsDown, Check, Trash2, Archive, Undo2, Pencil, Plus, Dices } from "lucide-react";
import ConfirmModal from "./ConfirmModal";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const STAGE_LABELS = {
  stage0: "Sáb. Mediodía (Almuerzo)",
  stage1: "Sáb. Tarde",
  stage2: "Sáb. Noche",
  stage2b: "Sáb. Madrugada",
  stage3: "Dom. Mañana"
};

function formatClaimerName(email, userNameByEmail) {
  const key = String(email || "").toLowerCase();
  return userNameByEmail.get(key) || key.split("@")[0] || key;
}

export default function ActivityDrawer({
  activity,
  me,
  users = [],
  onClose,
  onVote,
  onToggleSupplyClaim,
  onCreateSupply,
  onUpdateSupply,
  onDeleteSupply,
  onAddBoardGame,
  onToggleBoardGameVote,
  onToggleBoardGameOwner,
  onDeleteBoardGame,
  onAdminSetStatus,
  onUpdateSchedule,
  onToggleResponsible,
  onDeleteActivity,
  onRestrictedAttempt
}) {
  const [confirmCfg, setConfirmCfg] = useState(null);
  const [editingSupplyId, setEditingSupplyId] = useState(null);
  const [editSupName, setEditSupName] = useState("");
  const [editSupQty, setEditSupQty] = useState("");
  const [editSupTarget, setEditSupTarget] = useState(1);
  const [editSupNonEdible, setEditSupNonEdible] = useState(false);
  const [savingSupEdit, setSavingSupEdit] = useState(false);

  const [newSupName, setNewSupName] = useState("");
  const [newSupQty, setNewSupQty] = useState("");
  const [newSupTarget, setNewSupTarget] = useState(1);
  const [newSupNonEdible, setNewSupNonEdible] = useState(false);
  const [addingSup, setAddingSup] = useState(false);

  const [newGameName, setNewGameName] = useState("");
  const [newGameBring, setNewGameBring] = useState(true);
  const [addingGame, setAddingGame] = useState(false);

  const serverApproxTime = /^\d{2}:\d{2}$/.test(activity?.approx_time || "")
    ? activity.approx_time
    : "19:30";
  const [draftTime, setDraftTime] = useState(serverApproxTime);
  const timeTimerRef = useRef(null);
  const lastCommittedTimeRef = useRef(serverApproxTime);
  const pendingTimeRef = useRef(null);
  const onUpdateScheduleRef = useRef(onUpdateSchedule);
  onUpdateScheduleRef.current = onUpdateSchedule;

  const clearTimeDebounce = useCallback(() => {
    if (timeTimerRef.current) {
      clearTimeout(timeTimerRef.current);
      timeTimerRef.current = null;
    }
  }, []);

  const flushPendingTime = useCallback(() => {
    clearTimeDebounce();
    const pending = pendingTimeRef.current;
    pendingTimeRef.current = null;
    if (
      pending &&
      /^\d{2}:\d{2}$/.test(pending.time) &&
      pending.time !== lastCommittedTimeRef.current
    ) {
      lastCommittedTimeRef.current = pending.time;
      onUpdateScheduleRef.current?.(pending.activityId, { approx_time: pending.time });
    }
  }, [clearTimeDebounce]);

  useEffect(() => {
    setEditingSupplyId(null);
    setNewSupName("");
    setNewSupQty("");
    setNewSupTarget(1);
    setNewSupNonEdible(false);
    setNewGameName("");
    setNewGameBring(true);
    setDraftTime(serverApproxTime);
    lastCommittedTimeRef.current = serverApproxTime;
    pendingTimeRef.current = null;
    return () => {
      flushPendingTime();
    };
  }, [activity?.id, flushPendingTime]);

  useEffect(() => {
    if (!timeTimerRef.current && !pendingTimeRef.current) {
      setDraftTime(serverApproxTime);
      lastCommittedTimeRef.current = serverApproxTime;
    }
  }, [serverApproxTime]);

  useBodyScrollLock(Boolean(activity));

  useEffect(() => {
    if (!activity) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !confirmCfg) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activity, confirmCfg, onClose]);

  const userNameByEmail = useMemo(() => {
    const map = new Map();
    (users || []).forEach((u) => {
      const em = String(u?.email || "").toLowerCase();
      if (em) map.set(em, u.name || em.split("@")[0]);
    });
    return map;
  }, [users]);

  const sortedBoardGames = useMemo(() => {
    const list = activity?.metadata?.boardGames || [];
    return [...list].sort((a, b) => (b.votes?.length || 0) - (a.votes?.length || 0));
  }, [activity?.metadata?.boardGames]);

  if (!activity) return null;

  const myEmail = (me?.email || "").toLowerCase();
  const isAdmin = me?.role === "admin";
  const isRestricted = me?.role === "restricted_voter";
  const isAuthor = (activity.author_email || "").toLowerCase() === myEmail;
  const canMoveSchedule = isAdmin || (!isRestricted && isAuthor);
  const thirdPartyVotes = [...(activity.votes || []), ...(activity.downvotes || [])].filter(
    (em) => em.toLowerCase() !== myEmail
  ).length;
  const canDelete = isAdmin || (!isRestricted && isAuthor && thirdPartyVotes === 0);

  const hasUp = (activity.votes || []).some((em) => String(em).toLowerCase() === myEmail);
  const hasDown = (activity.downvotes || []).some((em) => String(em).toLowerCase() === myEmail);
  const supplies = activity.supplies || [];
  const isBoardGamesHub = activity.special_type === "boardgames_hub" || sortedBoardGames.length > 0;
  const reels = activity.metadata?.reels || [];
  const isConfirmed = activity.decision_status === "confirmed";
  const netVotes = Math.max(0, (activity.votes || []).length - (activity.downvotes || []).length);
  const quorumTarget = activity.quorum_target || 5;
  const coveredCount = supplies.filter((s) => (s.claimers || []).length >= (s.target_qty || 1)).length;
  const barPct = isConfirmed
    ? supplies.length === 0
      ? 100
      : Math.round(activity.supply_coverage_pct ?? 0)
    : netVotes <= 0
    ? 0
    : Math.min(100, Math.round((netVotes / quorumTarget) * 100));

  function startEditSupply(s) {
    setEditingSupplyId(s.id);
    setEditSupName(s.name || "");
    setEditSupQty(s.qty_hint || "");
    setEditSupTarget(Math.max(1, Number(s.target_qty) || 1));
    setEditSupNonEdible(Boolean(s.is_non_edible));
  }

  async function handleSaveSupplyEdit(e) {
    e.preventDefault();
    if (!editSupName.trim() || !editingSupplyId || savingSupEdit) return;
    setSavingSupEdit(true);
    try {
      const ok = await onUpdateSupply(editingSupplyId, {
        name: editSupName.trim(),
        qty_hint: editSupQty.trim(),
        target_qty: Math.max(1, Math.min(20, Number(editSupTarget) || 1)),
        is_non_edible: editSupNonEdible
      });
      if (ok) setEditingSupplyId(null);
    } finally {
      setSavingSupEdit(false);
    }
  }

  async function handleAddSupply(e) {
    e.preventDefault();
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    if (!newSupName.trim()) return;
    setAddingSup(true);
    try {
      const targetQty = Math.max(1, Math.min(20, Number(newSupTarget) || 1));
      const ok = await onCreateSupply({
        activity_id: activity.id,
        name: newSupName.trim(),
        qty_hint: newSupQty.trim(),
        target_qty: targetQty,
        is_non_edible: newSupNonEdible,
        estimated_cost_mxn: newSupNonEdible ? 0 : 150
      });
      if (ok) {
        setNewSupName("");
        setNewSupQty("");
        setNewSupTarget(1);
        setNewSupNonEdible(false);
      }
    } finally {
      setAddingSup(false);
    }
  }

  async function handleAddBoardGame(e) {
    e.preventDefault();
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    if (newGameName.trim().length < 2) return;
    setAddingGame(true);
    try {
      const ok = await onAddBoardGame(activity.id, {
        name: newGameName.trim(),
        bring_it: newGameBring
      });
      if (ok) {
        setNewGameName("");
        setNewGameBring(true);
      }
    } finally {
      setAddingGame(false);
    }
  }

  return (
    <>
      <div
        className="drawer-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-drawer-title"
        onClick={onClose}
      >
        <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <span className="bento-eyebrow">
                {STAGE_LABELS[activity.stage] || "Itinerario"} &middot;{" "}
                <span className="mono">{activity.approx_time}</span>
              </span>
              <h3
                id="activity-drawer-title"
                style={{ margin: "4px 0 0", fontSize: "1.2rem", letterSpacing: "-0.02em", overflowWrap: "anywhere" }}
              >
                {activity.title}
              </h3>
              <span style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>{activity.category}</span>
            </div>
            <button type="button" className="icon-btn" style={{ flexShrink: 0 }} onClick={onClose} aria-label="Cerrar panel">
              <X size={16} />
            </button>
          </div>

          {/* Progreso cromático + Votación */}
          <div className="bento-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className={`chromatic-dot tier-${activity.chromatic_tier}`} />
                <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                  {isConfirmed
                    ? supplies.length > 0
                      ? `Confirmada · ${coveredCount}/${supplies.length} insumos`
                      : "Confirmada en el plan"
                    : activity.decision_status === "cancelled"
                    ? "Descartada"
                    : `En votación (${netVotes}/${quorumTarget})`}
                </span>
              </div>
              <div className="vote-pair">
                <button
                  type="button"
                  className={`vote-btn ${hasUp ? "is-up" : ""}`}
                  onClick={() => onVote(activity.id, "up")}
                  aria-pressed={hasUp}
                  aria-label={`Votar a favor de ${activity.title}`}
                >
                  <ThumbsUp size={13} />
                  <span className="mono">{(activity.votes || []).length}</span>
                </button>
                <button
                  type="button"
                  className={`vote-btn ${hasDown ? "is-down" : ""}`}
                  onClick={() => onVote(activity.id, "down")}
                  aria-pressed={hasDown}
                  aria-label={`Votar en contra de ${activity.title}`}
                >
                  <ThumbsDown size={13} />
                  <span className="mono">{(activity.downvotes || []).length}</span>
                </button>
              </div>
            </div>
            <div className="chromatic-track">
              <div
                className={`chromatic-fill tier-${activity.chromatic_tier}`}
                style={{ width: `${barPct}%` }}
              />
            </div>
          </div>

          {/* Encargado de la actividad */}
          {onToggleResponsible && (
            <div className="supply-row supply-row-wrap">
              <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                <div style={{ fontSize: "0.74rem", fontWeight: 600, color: "var(--ink-secondary)" }}>
                  Encargado de esta actividad
                </div>
                <strong style={{ fontSize: "0.88rem", overflowWrap: "anywhere" }}>
                  {activity.responsible_name || "Sin encargado aún"}
                </strong>
                <p className="helper-text" style={{ marginTop: 2 }}>
                  Coordina esta actividad en el evento (independiente de llevar insumos).
                </p>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${(activity.responsible_email || "").toLowerCase() === myEmail ? "btn-primary" : ""}`}
                style={{ flexShrink: 0 }}
                onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleResponsible(activity.id))}
              >
                {(activity.responsible_email || "").toLowerCase() === myEmail ? "Me encargo" : "Yo me encargo"}
              </button>
            </div>
          )}

          {/* Reacomodar bloque horario y hora (solo Admin o Creador) */}
          {canMoveSchedule && onUpdateSchedule && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 118px", gap: 8 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="drawerStageSelect">
                    Bloque horario
                  </label>
                  <select
                    id="drawerStageSelect"
                    className="select"
                    value={activity.stage || "stage2"}
                    onChange={(e) => onUpdateSchedule(activity.id, { stage: e.target.value })}
                  >
                    <option value="stage0">Sáb. Mediodía (Almuerzo)</option>
                    <option value="stage1">Sáb. Tarde</option>
                    <option value="stage2">Sáb. Noche</option>
                    <option value="stage2b">Sáb. Madrugada</option>
                    <option value="stage3">Dom. Mañana</option>
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="drawerApproxTime">
                    Hora
                  </label>
                  <input
                    id="drawerApproxTime"
                    type="time"
                    className="input mono"
                    value={draftTime}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setDraftTime(nextVal);
                      clearTimeDebounce();
                      if (!/^\d{2}:\d{2}$/.test(nextVal)) {
                        pendingTimeRef.current = null;
                        return;
                      }
                      const targetId = activity.id;
                      pendingTimeRef.current = { activityId: targetId, time: nextVal };
                      timeTimerRef.current = setTimeout(() => {
                        timeTimerRef.current = null;
                        flushPendingTime();
                      }, 400);
                    }}
                    onBlur={() => flushPendingTime()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        flushPendingTime();
                      }
                    }}
                  />
                </div>
              </div>
              <p className="helper-text">
                Solo tú (autor) o el organizador pueden cambiar el bloque y hora.
              </p>
            </div>
          )}

          {/* EDICIÓN ESPECIAL: HUB INTERACTIVO DE JUEGOS DE MESA */}
          {isBoardGamesHub && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span className="bento-eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Dices size={14} /> Juegos de mesa ({sortedBoardGames.length})
                </span>
                <span style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>Ordenados por votos</span>
              </div>
              <p className="helper-text">
                Vota los juegos que quieres jugar y marca «Yo lo llevo» en los que puedas traer.
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {sortedBoardGames.map((bg) => {
                  const votes = (bg.votes || []).map((v) => String(v).toLowerCase());
                  const iVoted = votes.includes(myEmail);
                  const ownerEmail = (bg.ownerEmail || "").toLowerCase();
                  const iBring = Boolean(ownerEmail && ownerEmail === myEmail);
                  const addedBy = (bg.addedByEmail || "").toLowerCase();
                  const canDelGame =
                    isAdmin || (!isRestricted && (addedBy === myEmail || (!addedBy && ownerEmail === myEmail)));
                  const gameTitle = bg.name || bg.title;

                  return (
                    <div key={bg.id} className="supply-row supply-row-wrap" style={{ padding: "10px 12px" }}>
                      <div style={{ minWidth: 0, flex: "1 1 140px" }}>
                        <div style={{ fontSize: "0.88rem", fontWeight: 600 }}>{gameTitle}</div>
                        <div style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
                          {bg.ownerName ? `Lleva: ${bg.ownerName}` : "Nadie lo lleva aún"}
                        </div>
                      </div>
                      <div className="row-actions-group">
                        <button
                          type="button"
                          className={`btn btn-sm ${iBring ? "btn-accent" : ""}`}
                          onClick={() => {
                            if (isRestricted) {
                              onRestrictedAttempt();
                              return;
                            }
                            if (ownerEmail && !iBring) {
                              setConfirmCfg({
                                title: "Cambiar quién lleva el juego",
                                message: `¿Reemplazar a ${bg.ownerName || "quien lo llevaba"} en "${gameTitle}"?`,
                                detail: "Este juego quedará asignado a ti en tu resumen.",
                                confirmLabel: "Sí, yo lo llevo",
                                onConfirm: () => {
                                  setConfirmCfg(null);
                                  onToggleBoardGameOwner(activity.id, bg.id);
                                }
                              });
                            } else {
                              onToggleBoardGameOwner(activity.id, bg.id);
                            }
                          }}
                        >
                          {iBring ? (
                            <>
                              <Check size={12} /> Lo llevo
                            </>
                          ) : (
                            "Yo lo llevo"
                          )}
                        </button>
                        <button
                          type="button"
                          className={`vote-btn vote-btn-compact ${iVoted ? "is-up" : ""}`}
                          onClick={() => onToggleBoardGameVote(activity.id, bg.id)}
                          aria-pressed={iVoted}
                          aria-label={`Votar por ${gameTitle}`}
                          title="Votar para jugarlo"
                        >
                          <ThumbsUp size={12} />
                          <span className="mono">{votes.length}</span>
                        </button>
                        {canDelGame && (
                          <button
                            type="button"
                            className="icon-btn icon-btn-compact"
                            onClick={() =>
                              setConfirmCfg({
                                title: "Quitar juego de mesa",
                                message: `¿Quitar "${gameTitle}" de la lista?`,
                                detail: "Se eliminarán también sus votos actuales.",
                                confirmLabel: "Sí, quitar",
                                onConfirm: () => {
                                  setConfirmCfg(null);
                                  onDeleteBoardGame(activity.id, bg.id);
                                }
                              })
                            }
                            title="Quitar juego"
                            aria-label={`Quitar ${gameTitle}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!isRestricted && (
                <form
                  onSubmit={handleAddBoardGame}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: 12,
                    borderRadius: 11,
                    border: "1px solid var(--border)",
                    background: "var(--bg-subtle)"
                  }}
                >
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input"
                      placeholder="+ Agregar juego de mesa (ej. Catan, Dixit, UNO...)"
                      value={newGameName}
                      onChange={(e) => setNewGameName(e.target.value)}
                      minLength={2}
                      maxLength={80}
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      style={{ padding: "7px 12px", fontSize: "0.78rem", flexShrink: 0 }}
                      disabled={addingGame || newGameName.trim().length < 2}
                    >
                      <Plus size={14} /> Agregar
                    </button>
                  </div>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.76rem", color: "var(--ink-secondary)", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={newGameBring}
                      onChange={(e) => setNewGameBring(e.target.checked)}
                    />
                    <span>Yo lo llevo a la posada</span>
                  </label>
                </form>
              )}
            </div>
          )}

          {/* Insumos (oculto en el hub de Juegos de Mesa salvo que ya tenga insumos propios) */}
          {(!isBoardGamesHub || supplies.length > 0) && (
            <div>
              <span className="bento-eyebrow">Insumos ({supplies.length})</span>
              {supplies.length === 0 ? (
                <p style={{ fontSize: "0.82rem", color: "var(--ink-muted)", margin: "8px 0 0" }}>
                  Sin insumos registrados todavía.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                  {supplies.map((s) => {
                    const claimers = s.claimers || [];
                    const targetQty = Math.max(1, s.target_qty || 1);
                    const isMine = claimers.some((em) => String(em).toLowerCase() === myEmail);
                    const claimerNames = claimers.map((em) => formatClaimerName(em, userNameByEmail));
                    const canEditSup =
                      isAdmin ||
                      (!isRestricted &&
                        ((s.added_by_email || "").toLowerCase() === myEmail || isAuthor));
                    const isEditing = editingSupplyId === s.id;

                    if (isEditing) {
                      return (
                        <form
                          key={s.id}
                          onSubmit={handleSaveSupplyEdit}
                          style={{
                            padding: 12,
                            borderRadius: 11,
                            border: "1px solid var(--border-strong)",
                            background: "var(--bg-subtle)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 8
                          }}
                        >
                          <div className="field-group">
                            <label className="field-label" htmlFor={`editSupName-${s.id}`}>
                              Insumo
                            </label>
                            <input
                              id={`editSupName-${s.id}`}
                              className="input"
                              value={editSupName}
                              onChange={(e) => setEditSupName(e.target.value)}
                              placeholder="Nombre del insumo"
                              maxLength={120}
                              required
                              autoFocus
                            />
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 86px", gap: 8 }}>
                            <div className="field-group">
                              <label className="field-label" htmlFor={`editSupQty-${s.id}`}>
                                Cantidad
                              </label>
                              <input
                                id={`editSupQty-${s.id}`}
                                className="input"
                                value={editSupQty}
                                onChange={(e) => setEditSupQty(e.target.value)}
                                placeholder="Ej. 2 kg"
                                maxLength={80}
                              />
                            </div>
                            <div className="field-group">
                              <label className="field-label" htmlFor={`editSupTarget-${s.id}`}>
                                Personas
                              </label>
                              <input
                                id={`editSupTarget-${s.id}`}
                                type="number"
                                min={1}
                                max={20}
                                className="input mono"
                                value={editSupTarget}
                                onChange={(e) => setEditSupTarget(Number(e.target.value) || 1)}
                                title="Personas necesarias"
                              />
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.75rem", color: "var(--ink-secondary)", cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={editSupNonEdible}
                                onChange={(e) => setEditSupNonEdible(e.target.checked)}
                              />
                              <span>Equipo ($0)</span>
                            </label>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button type="button" className="btn btn-sm" onClick={() => setEditingSupplyId(null)}>
                                Cancelar
                              </button>
                              <button type="submit" className="btn btn-primary btn-sm" disabled={savingSupEdit}>
                                {savingSupEdit ? "..." : "Guardar"}
                              </button>
                            </div>
                          </div>
                        </form>
                      );
                    }

                    return (
                      <div key={s.id} className="supply-row supply-row-wrap">
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0, flex: "1 1 160px" }}>
                          <span className={`chromatic-dot tier-${s.chromatic_tier}`} style={{ marginTop: 6 }} />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                              <span style={{ fontSize: "0.86rem", fontWeight: 600 }}>{s.name}</span>
                              {s.is_non_edible && (
                                <span className="status-badge is-muted">Equipo ($0)</span>
                              )}
                            </div>
                            {s.qty_hint && (
                              <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{s.qty_hint}</div>
                            )}
                            <div className="supply-claimers-line">
                              <span className="mono" style={{ fontWeight: 600 }}>
                                {claimers.length}/{targetQty} pers.
                              </span>{" "}
                              &middot;{" "}
                              {claimerNames.length > 0
                                ? `Lleva: ${claimerNames.join(", ")}`
                                : "Sin asignar"}
                            </div>
                          </div>
                        </div>
                        <div className="row-actions-group">
                          <button
                            type="button"
                            className={`btn btn-sm ${isMine ? "btn-accent" : ""}`}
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
                          {canEditSup && (
                            <>
                              <button
                                type="button"
                                className="icon-btn icon-btn-compact"
                                onClick={() => startEditSupply(s)}
                                title="Editar insumo"
                                aria-label={`Editar ${s.name}`}
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn icon-btn-compact"
                                onClick={() =>
                                  setConfirmCfg({
                                    title: "Eliminar insumo",
                                    message: `¿Eliminar "${s.name}" de esta actividad?`,
                                    detail: "Se quitarán también las asignaciones de quienes iban a llevarlo.",
                                    confirmLabel: "Sí, eliminar",
                                    onConfirm: () => {
                                      setConfirmCfg(null);
                                      onDeleteSupply(s.id);
                                    }
                                  })
                                }
                                title="Eliminar insumo"
                                aria-label={`Eliminar ${s.name}`}
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Agregar nuevo insumo a esta actividad */}
              {!isRestricted && onCreateSupply && (
                <form
                  onSubmit={handleAddSupply}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    marginTop: 10,
                    padding: 12,
                    borderRadius: 11,
                    border: "1px solid var(--border)",
                    background: "var(--bg-subtle)"
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    <div className="field-group" style={{ flex: "1.4 1 150px" }}>
                      <label className="field-label" htmlFor="drawerNewSupName">
                        Nuevo insumo
                      </label>
                      <input
                        id="drawerNewSupName"
                        className="input"
                        placeholder="Ej. Carbón, limones..."
                        value={newSupName}
                        onChange={(e) => setNewSupName(e.target.value)}
                        maxLength={120}
                      />
                    </div>
                    <div className="field-group" style={{ flex: "0.9 1 100px" }}>
                      <label className="field-label" htmlFor="drawerNewSupQty">
                        Cantidad (opc.)
                      </label>
                      <input
                        id="drawerNewSupQty"
                        className="input"
                        placeholder="Ej. 2 bolsas"
                        value={newSupQty}
                        onChange={(e) => setNewSupQty(e.target.value)}
                        maxLength={80}
                      />
                    </div>
                    <div className="field-group" style={{ width: 78 }}>
                      <label className="field-label" htmlFor="drawerNewSupTarget">
                        Personas
                      </label>
                      <input
                        id="drawerNewSupTarget"
                        type="number"
                        min={1}
                        max={20}
                        className="input mono"
                        value={newSupTarget}
                        onChange={(e) => setNewSupTarget(Number(e.target.value) || 1)}
                      />
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: "0.75rem",
                        color: "var(--ink-secondary)",
                        cursor: "pointer"
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={newSupNonEdible}
                        onChange={(e) => setNewSupNonEdible(e.target.checked)}
                      />
                      <span>Equipo ($0)</span>
                    </label>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={addingSup || !newSupName.trim()}
                    >
                      <Plus size={14} /> {addingSup ? "Agregando..." : "Agregar insumo"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {reels.length > 0 && (
            <div>
              <span className="bento-eyebrow">Dinámicas / Reels ({reels.length})</span>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                {reels.map((r, i) => (
                  <a
                    key={r.id || i}
                    href={/^https?:\/\//i.test(r.url || "") ? r.url : "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="supply-row"
                    style={{ textDecoration: "none", color: "inherit" }}
                  >
                    <span style={{ fontSize: "0.84rem", fontWeight: 600 }}>{r.title || "Ver Reel"}</span>
                    <span style={{ fontSize: "0.76rem", color: "var(--accent)" }}>Abrir &#8599;</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Controles Admin / Borrado protegido con confirmación */}
          {(isAdmin || canDelete) && (
            <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid var(--border)", display: "flex", flexWrap: "wrap", gap: 8 }}>
              {isAdmin && activity.decision_status !== "confirmed" && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ fontSize: "0.78rem", padding: "7px 12px" }}
                  onClick={() => onAdminSetStatus(activity.id, "confirmed")}
                >
                  Confirmar actividad
                </button>
              )}
              {isAdmin && activity.decision_status === "confirmed" && (
                <button
                  type="button"
                  className="btn"
                  style={{ fontSize: "0.78rem", padding: "7px 12px" }}
                  onClick={() => onAdminSetStatus(activity.id, "proposed")}
                  title="Regresar a votación sin perder votos ni insumos"
                >
                  <Undo2 size={14} /> Desconfirmar
                </button>
              )}
              {isAdmin && activity.decision_status !== "cancelled" && (
                <button
                  type="button"
                  className="btn"
                  style={{ fontSize: "0.78rem", padding: "7px 12px" }}
                  onClick={() =>
                    setConfirmCfg({
                      title: "Descartar actividad",
                      message: `¿Mover "${activity.title}" a Descartadas?`,
                      detail: `Tiene ${(activity.votes || []).length} voto(s) a favor. Podrás reactivarla después.`,
                      confirmLabel: "Sí, descartar",
                      onConfirm: async () => {
                        setConfirmCfg(null);
                        const ok = await onAdminSetStatus(activity.id, "cancelled");
                        if (ok !== false) onClose();
                      }
                    })
                  }
                >
                  <Archive size={14} /> Descartar
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ fontSize: "0.78rem", padding: "7px 12px" }}
                  onClick={() =>
                    setConfirmCfg({
                      title: "Eliminar actividad",
                      message: `¿Eliminar permanentemente "${activity.title}"?`,
                      detail: "Esta acción quitará también sus insumos asociados.",
                      confirmLabel: "Sí, eliminar",
                      onConfirm: async () => {
                        setConfirmCfg(null);
                        const ok = await onDeleteActivity(activity.id);
                        if (ok !== false) onClose();
                      }
                    })
                  }
                >
                  <Trash2 size={14} /> Eliminar
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      <ConfirmModal
        open={Boolean(confirmCfg)}
        title={confirmCfg?.title}
        message={confirmCfg?.message}
        detail={confirmCfg?.detail}
        confirmLabel={confirmCfg?.confirmLabel}
        onConfirm={confirmCfg?.onConfirm}
        onCancel={() => setConfirmCfg(null)}
      />
    </>
  );
}
