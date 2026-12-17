import React, { useMemo, useState } from "react";
import { ThumbsUp, ThumbsDown, Hand, Check, Clock, Backpack, Dices, Plus, ArrowRight, Lock } from "lucide-react";
import { isEquipmentSupply } from "../lib/countdown";

export default function StepPlanView({
  bootstrap,
  canWrite,
  isRestricted,
  onVote,
  onToggleResponsible,
  onToggleSupplyClaim,
  onToggleBoardGameOwner,
  onAddBoardGame,
  onNext,
  onRestrictedAttempt
}) {
  const [newGameName, setNewGameName] = useState("");
  const [addingGame, setAddingGame] = useState(false);

  const myEmail = (bootstrap.me?.email || "").toLowerCase();
  const isAdmin = bootstrap.me?.role === "admin";
  const activities = useMemo(
    () => (bootstrap.activities || []).filter((a) => a.decision_status !== "cancelled"),
    [bootstrap.activities]
  );

  const votedCount = useMemo(
    () =>
      activities.filter(
        (a) => (a.votes || []).includes(myEmail) || (a.downvotes || []).includes(myEmail)
      ).length,
    [activities, myEmail]
  );

  // Solo equipo/material (NO artículos del súper)
  const equipmentSupplies = useMemo(() => {
    const actById = new Map(activities.map((a) => [a.id, a]));
    return (bootstrap.supplies || [])
      .filter((s) => isEquipmentSupply(s))
      .filter((s) => !s.activity_id || actById.has(s.activity_id))
      .map((s) => ({
        ...s,
        activityTitle: s.activity_id ? actById.get(s.activity_id)?.title || "Actividad" : "General"
      }));
  }, [bootstrap.supplies, activities]);

  // Hub de juegos de mesa (si existe actividad con boardGames o special_type === 'boardgames')
  const boardGameActivity = useMemo(
    () =>
      activities.find(
        (a) =>
          a.special_type === "boardgames" ||
          (a.metadata?.boardGames && a.metadata.boardGames.length > 0) ||
          /juegos?\s+de\s+mesa/i.test(a.title || "")
      ) || null,
    [activities]
  );
  const boardGames = boardGameActivity?.metadata?.boardGames || [];

  const handleAddGame = async (e) => {
    e.preventDefault();
    if (!boardGameActivity || !newGameName.trim() || addingGame) return;
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    setAddingGame(true);
    try {
      await onAddBoardGame(boardGameActivity.id, newGameName.trim(), true);
      setNewGameName("");
    } finally {
      setAddingGame(false);
    }
  };

  return (
    <section className="guided-section" aria-label="Paso 1: Decide el Plan">
      <div className="guided-header">
        <span className="bento-eyebrow">Paso 1 de 3 · Decide ya</span>
        <h1 className="guided-title">¿Qué sí se hace en Chelem?</h1>
        <p className="guided-subtitle">
          Vota <strong>Sí</strong> o <strong>No</strong> en cada plan y, si te rifas, apúntate como responsable para que no se quede sin hacerse.
        </p>
        <div className="guided-kpi-row">
          <span className="mono kpi-pill">
            {votedCount} / {activities.length} votados
          </span>
          {!canWrite && !isAdmin && (
            <span className="kpi-pill is-locked">
              <Lock size={12} /> Solo lectura
            </span>
          )}
        </div>
      </div>

      <div className="vote-cards-grid">
        {activities.map((act) => {
          const isUp = (act.votes || []).includes(myEmail);
          const isDown = (act.downvotes || []).includes(myEmail);
          const upCount = (act.votes || []).length;
          const downCount = (act.downvotes || []).length;
          const isConfirmed = act.decision_status === "confirmed";
          const hasResponsible = Boolean(act.responsible_email);
          const isMyResp = (act.responsible_email || "").toLowerCase() === myEmail;

          return (
            <article
              key={act.id}
              className={`vote-card ${isConfirmed ? "is-confirmed" : ""} ${isUp ? "is-voted-up" : isDown ? "is-voted-down" : ""}`}
            >
              <div className="vote-card-top">
                <div className="vote-card-title-wrap">
                  <div className="vote-card-badges">
                    {act.approx_time && (
                      <span className="time-chip">
                        <Clock size={11} /> {act.approx_time}
                      </span>
                    )}
                    <span className={`status-chip ${isConfirmed ? "is-ok" : "is-pending"}`}>
                      {isConfirmed ? "Aprobado" : "En votación"}
                    </span>
                  </div>
                  <h3 className="vote-card-title">{act.title}</h3>
                </div>
              </div>

              <div className="vote-actions-row">
                <button
                  type="button"
                  className={`vote-big-btn is-yes ${isUp ? "is-active" : ""}`}
                  disabled={!canWrite && !isAdmin}
                  onClick={() => onVote(act.id, "up")}
                >
                  <ThumbsUp size={15} />
                  <span>Sí</span>
                  <span className="mono vote-num">{upCount}</span>
                </button>
                <button
                  type="button"
                  className={`vote-big-btn is-no ${isDown ? "is-active" : ""}`}
                  disabled={!canWrite && !isAdmin}
                  onClick={() => onVote(act.id, "down")}
                >
                  <ThumbsDown size={15} />
                  <span>No</span>
                  <span className="mono vote-num">{downCount}</span>
                </button>
              </div>

              <div className={`resp-row ${hasResponsible ? "has-resp" : "missing-resp"}`}>
                {hasResponsible ? (
                  <>
                    <span className="resp-label">
                      <Check size={13} /> A cargo: <strong>{act.responsible_name || act.responsible_email}</strong>
                    </span>
                    {isMyResp && (canWrite || isAdmin) && !isRestricted && (
                      <button
                        type="button"
                        className="resp-link-btn"
                        onClick={() => onToggleResponsible(act.id)}
                      >
                        Soltar
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <span className="resp-missing-text">Sin responsable aún</span>
                    {(canWrite || isAdmin) && (
                      <button
                        type="button"
                        className="resp-claim-btn"
                        onClick={() => (isRestricted ? onRestrictedAttempt?.() : onToggleResponsible(act.id))}
                      >
                        <Hand size={13} /> Yo me encargo
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Equipo, material y juegos de mesa (SIN artículos del súper) */}
      {(equipmentSupplies.length > 0 || boardGameActivity) && (
        <div className="optional-card">
          <div className="optional-card-head">
            <div className="optional-card-icon">
              <Backpack size={18} />
            </div>
            <div>
              <h3 className="optional-card-title">¿Llevas equipo, material o juegos de mesa? (Opcional)</h3>
              <p className="helper-text" style={{ margin: "2px 0 0" }}>
                Las compras del súper ya las ve el organizador el viernes. Aquí solo marca si puedes prestar equipo o llevar algún juego.
              </p>
            </div>
          </div>

          {equipmentSupplies.length > 0 && (
            <div className="equip-chips-grid">
              {equipmentSupplies.map((s) => {
                const mine = (s.claimers || []).includes(myEmail);
                const takenByOthers = (s.claimers || []).length > 0 && !mine;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`equip-chip ${mine ? "is-mine" : takenByOthers ? "is-covered" : ""}`}
                    disabled={!canWrite && !isAdmin}
                    onClick={() => (isRestricted ? onRestrictedAttempt?.() : onToggleSupplyClaim(s.id))}
                  >
                    <span className="equip-chip-main">
                      {mine ? <Check size={14} /> : <Plus size={14} />}
                      <span>{s.name}</span>
                    </span>
                    <span className="equip-chip-sub">
                      {mine ? "Lo llevo yo" : takenByOthers ? "Ya cubierto" : s.activityTitle}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {boardGameActivity && (
            <div className="boardgames-inline">
              <div className="boardgames-inline-head">
                <Dices size={15} />
                <span>Juegos de mesa</span>
              </div>
              {boardGames.length > 0 && (
                <div className="equip-chips-grid">
                  {boardGames.map((bg) => {
                    const isMine = (bg.ownerEmail || "").toLowerCase() === myEmail;
                    const hasOwner = Boolean(bg.ownerEmail);
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        className={`equip-chip ${isMine ? "is-mine" : hasOwner ? "is-covered" : ""}`}
                        disabled={!canWrite && !isAdmin}
                        onClick={() =>
                          isRestricted
                            ? onRestrictedAttempt?.()
                            : onToggleBoardGameOwner(boardGameActivity.id, bg.id)
                        }
                      >
                        <span className="equip-chip-main">
                          {isMine ? <Check size={14} /> : <Dices size={13} />}
                          <span>{bg.name}</span>
                        </span>
                        <span className="equip-chip-sub">
                          {isMine ? "Lo llevo yo" : hasOwner ? `Lleva ${bg.ownerName || "alguien"}` : "Sin dueño"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {(canWrite || isAdmin) && !isRestricted && (
                <form className="inline-add-form" onSubmit={handleAddGame}>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Agregar otro juego que llevarás (ej. Uno, Catan...)"
                    value={newGameName}
                    onChange={(e) => setNewGameName(e.target.value)}
                    maxLength={80}
                  />
                  <button type="submit" className="btn btn-sm" disabled={!newGameName.trim() || addingGame}>
                    + Agregar
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      <div className="guided-footer-bar">
        <button type="button" className="btn btn-primary guided-next-btn" onClick={onNext}>
          <span>Continuar a Transporte</span>
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}
