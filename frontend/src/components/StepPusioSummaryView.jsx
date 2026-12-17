import React, { useMemo, useRef, useState, useEffect } from "react";
import {
  Shuffle,
  Download,
  Check,
  ArrowLeft,
  Trophy,
  ChevronDown,
  ChevronUp,
  ThumbsUp,
  Sparkles,
  Share2,
  X
} from "lucide-react";
import RobotAvatar from "./RobotAvatar";
import {
  STUDIO_SHAPES,
  EDITORIAL_SWATCHES,
  normalizeRobotConfig,
  randomRobotConfig,
  darkenHex
} from "../lib/bottts";
import {
  evaluateAllPeopleProgress,
  getPersonSuppliesSummary,
  getPersonTravelLine,
  getPersonUnifiedProgress
} from "../lib/person_progress";
import { generateCombinedSummaryPng, sharePreviewImage } from "../lib/summary_image";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const AURA_SWATCHES = [
  "#1F5E43", // Verde pino
  "#4F46E5", // Índigo
  "#2563EB", // Cobalto
  "#E11D48", // Rubí
  "#EA580C", // Mandarina
  "#D97706", // Dorado
  "#7C3AED", // Violeta
  "#0D9488"  // Turquesa
];

const QUICK_CATS = [
  { key: "face", label: "Cabeza" },
  { key: "eyes", label: "Ojos" },
  { key: "mouth", label: "Boca" },
  { key: "accessory", label: "Navidad / Top" }
];

export default function StepPusioSummaryView({
  bootstrap,
  theme,
  canWrite,
  isRestricted,
  onSaveRobot,
  onSubmitContest,
  onVoteContest,
  onBack,
  onFinish,
  onRestrictedAttempt
}) {
  const myEmail = (bootstrap.me?.email || "").toLowerCase();
  const myName = bootstrap.me?.name || "Invitado";
  const isAdmin = bootstrap.me?.role === "admin";
  const users = bootstrap.users || [];
  const activities = bootstrap.activities || [];
  const submissions = bootstrap.contest_submissions || [];

  const myUserRow = useMemo(
    () => users.find((u) => (u.email || "").toLowerCase() === myEmail) || null,
    [users, myEmail]
  );

  const existingMeta = myUserRow?.robot_config?._meta || null;
  const [draftConfig, setDraftConfig] = useState(() =>
    normalizeRobotConfig(myUserRow?.robot_config, myName)
  );
  const [activeCat, setActiveCat] = useState("face");
  const [selectedColor, setSelectedColor] = useState(myUserRow?.aura_color || "#4F46E5");
  const [selectedTitle, setSelectedTitle] = useState(myUserRow?.custom_title || "");
  const [contestOpen, setContestOpen] = useState(false);
  const [contestName, setContestName] = useState("");
  const [submittingContest, setSubmittingContest] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportPreview, setExportPreview] = useState(null);

  const avatarWrapRef = useRef(null);
  const saveTimerRef = useRef(null);

  useBodyScrollLock(Boolean(exportPreview));

  // Progreso unificado y títulos desbloqueados por participación real
  const progressMap = useMemo(() => evaluateAllPeopleProgress(bootstrap), [bootstrap]);
  const myProg = progressMap.get(myEmail);
  const myUnified = useMemo(
    () => getPersonUnifiedProgress(myUserRow || { email: myEmail }, bootstrap),
    [myUserRow, myEmail, bootstrap]
  );

  const unlockedTitles = useMemo(() => {
    const list = myProg?.unlockedTitles || [];
    const rankW = { legacy: 5, master: 4, distinguished: 3, notable: 2, base: 1 };
    return [...list].sort((a, b) => (rankW[b.rank] || 1) - (rankW[a.rank] || 1));
  }, [myProg]);

  const effectiveTitle = selectedTitle || myProg?.activeTitle?.label || "Viajero de Chelem";

  useEffect(() => {
    if (!selectedTitle && myProg?.activeTitle?.label) {
      setSelectedTitle(myProg.activeTitle.label);
    }
  }, [myProg, selectedTitle]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const schedulePersist = (nextCfg, nextTitle, nextColor) => {
    if (isRestricted) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const payloadCfg = existingMeta ? { ...nextCfg, _meta: existingMeta } : nextCfg;
      onSaveRobot({
        robot_config: payloadCfg,
        custom_title: nextTitle,
        aura_color: nextColor
      });
    }, 350);
  };

  const handleRandomize = () => {
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    const next = randomRobotConfig();
    setDraftConfig(next);
    schedulePersist(next, effectiveTitle, selectedColor);
  };

  const handleShapePick = (catKey, shapeId) => {
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    setDraftConfig((prev) => {
      const next = { ...prev, [catKey]: { ...prev[catKey], shape: shapeId } };
      schedulePersist(next, effectiveTitle, selectedColor);
      return next;
    });
  };

  const handleFaceColorPick = (hex) => {
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    setDraftConfig((prev) => {
      const next = {
        ...prev,
        face: { ...prev.face, pri: hex, sec: darkenHex(hex) }
      };
      schedulePersist(next, effectiveTitle, selectedColor);
      return next;
    });
  };

  const handleAuraColorPick = (hex) => {
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    setSelectedColor(hex);
    schedulePersist(draftConfig, effectiveTitle, hex);
  };

  const handleTitlePick = (label) => {
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    setSelectedTitle(label);
    schedulePersist(draftConfig, label, selectedColor);
  };

  // Datos para el resumen combinado
  const travelLine = useMemo(() => getPersonTravelLine(myEmail, bootstrap), [myEmail, bootstrap]);
  const myItems = useMemo(() => getPersonSuppliesSummary(myEmail, bootstrap), [myEmail, bootstrap]);
  const myPlans = useMemo(
    () =>
      activities
        .filter((a) => a.decision_status !== "cancelled")
        .filter((a) => (a.votes || []).includes(myEmail) || (a.responsible_email || "").toLowerCase() === myEmail)
        .map((a) => ({
          id: a.id,
          title: a.title,
          approx_time: a.approx_time || "",
          isResponsible: (a.responsible_email || "").toLowerCase() === myEmail
        })),
    [activities, myEmail]
  );

  const activeUsers = useMemo(() => users.filter((u) => u.attendance !== "declined"), [users]);
  const groupVotedCount = useMemo(
    () =>
      activeUsers.filter((u) => {
        const em = (u.email || "").toLowerCase();
        return activities.some(
          (a) => (a.votes || []).includes(em) || (a.downvotes || []).includes(em)
        );
      }).length,
    [activeUsers, activities]
  );
  const confirmedPlansCount = useMemo(
    () => activities.filter((a) => a.decision_status === "confirmed").length,
    [activities]
  );

  const mySubmission = useMemo(
    () => submissions.find((s) => (s.author_email || "").toLowerCase() === myEmail) || null,
    [submissions, myEmail]
  );
  const myContestVoteId = useMemo(
    () => submissions.find((s) => (s.voters || []).includes(myEmail))?.id || null,
    [submissions, myEmail]
  );

  const handleDownloadSummary = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const svgEl = avatarWrapRef.current?.querySelector("svg") || null;
      await generateCombinedSummaryPng({
        name: myName,
        titleLabel: effectiveTitle,
        accentColor: selectedColor,
        statusLabel: myUnified.statusLabel,
        progressPct: myUnified.pct,
        travelLine,
        myItems,
        myPlans,
        groupVotedCount,
        groupTotalCount: activeUsers.length,
        confirmedPlansCount,
        avatarSvgEl: svgEl,
        theme,
        onFallbackPreview: (preview) => setExportPreview(preview)
      });
    } finally {
      setExporting(false);
    }
  };

  const handleSubmitContest = async (e) => {
    e.preventDefault();
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    const cleanName = contestName.trim() || `${myName} Bot`;
    setSubmittingContest(true);
    try {
      await onSubmitContest(cleanName, draftConfig);
      setContestName("");
    } finally {
      setSubmittingContest(false);
    }
  };

  const activeShapes = STUDIO_SHAPES[activeCat] || [];

  return (
    <section className="guided-section" aria-label="Paso 3: Tu Pus.io y Resumen">
      <div className="guided-header">
        <span className="bento-eyebrow">Paso 3 de 3 · Tu identidad y resumen</span>
        <h1 className="guided-title">Arma tu Pus.io y descarga tu tarjeta</h1>
        <p className="guided-subtitle">
          Personaliza tu muñequito en segundos, elige tu color y el título que desbloqueaste, y descarga tu resumen para el grupo.
        </p>
      </div>

      {/* Editor inline del Muñequito + Indicador Unificado */}
      <div className="pusio-studio-inline" style={{ "--user-accent": selectedColor }}>
        <div className="pusio-hero-top">
          <div className="pusio-avatar-ring" ref={avatarWrapRef} style={{ borderColor: selectedColor }}>
            <RobotAvatar config={draftConfig} seed={myName} size={116} />
          </div>
          <div className="pusio-hero-info">
            <span className="unified-status-pill" style={{ background: `${selectedColor}1a`, color: selectedColor }}>
              {myUnified.statusLabel} · {myUnified.pct}%
            </span>
            <h2 className="pusio-hero-name">{myName}</h2>
            <span className="pusio-active-title-badge" style={{ background: selectedColor }}>
              {effectiveTitle}
            </span>
            <div style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleRandomize}
                disabled={isRestricted}
              >
                <Shuffle size={14} />
                <span>Aleatorio</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 selectores rápidos inline */}
        <div className="studio-quick-tabs" role="tablist" aria-label="Partes del muñequito">
          {QUICK_CATS.map((c) => (
            <button
              key={c.key}
              type="button"
              role="tab"
              aria-selected={activeCat === c.key}
              className={`studio-quick-tab ${activeCat === c.key ? "is-active" : ""}`}
              onClick={() => setActiveCat(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="studio-shapes-strip">
          {activeShapes.map((sh) => {
            const isSel = draftConfig[activeCat]?.shape === sh.id;
            return (
              <button
                key={sh.id}
                type="button"
                className={`shape-chip ${isSel ? "is-active" : ""}`}
                onClick={() => handleShapePick(activeCat, sh.id)}
                disabled={isRestricted}
              >
                {sh.label}
              </button>
            );
          })}
        </div>

        {activeCat === "face" && (
          <div className="studio-swatches-row">
            <span className="swatch-row-label">Color del robot:</span>
            <div className="swatches-list">
              {EDITORIAL_SWATCHES.slice(0, 10).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`swatch-dot ${draftConfig.face?.pri === hex ? "is-active" : ""}`}
                  style={{ background: hex }}
                  aria-label={`Color robot ${hex}`}
                  onClick={() => handleFaceColorPick(hex)}
                  disabled={isRestricted}
                />
              ))}
            </div>
          </div>
        )}

        {/* Tu color + Títulos desbloqueados */}
        <div className="expression-block">
          <div className="studio-swatches-row">
            <span className="swatch-row-label">Tu color en Pusio.26:</span>
            <div className="swatches-list">
              {AURA_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`swatch-dot ${selectedColor.toLowerCase() === hex.toLowerCase() ? "is-active" : ""}`}
                  style={{ background: hex }}
                  aria-label={`Color acento ${hex}`}
                  onClick={() => handleAuraColorPick(hex)}
                  disabled={isRestricted}
                />
              ))}
            </div>
          </div>

          <div className="titles-unlock-box">
            <div className="titles-unlock-head">
              <Sparkles size={14} style={{ color: selectedColor }} />
              <span>Títulos desbloqueados por tus aportes ({unlockedTitles.length})</span>
            </div>
            <div className="titles-chips-wrap">
              {unlockedTitles.map((t) => {
                const isSel = effectiveTitle.toLowerCase() === t.label.toLowerCase();
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`title-unlock-chip ${isSel ? "is-active" : ""}`}
                    style={isSel ? { background: selectedColor, borderColor: selectedColor, color: "#fff" } : undefined}
                    onClick={() => handleTitlePick(t.label)}
                    title={t.reqText}
                    disabled={isRestricted}
                  >
                    {isSel && <Check size={12} />}
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Vista previa rápida + Descarga del Resumen */}
      <div className="summary-launch-card">
        <div className="summary-launch-rows">
          <div className="summary-mini-row">
            <span className="summary-mini-label">Transporte</span>
            <span className="summary-mini-val">{travelLine}</span>
          </div>
          <div className="summary-mini-row">
            <span className="summary-mini-label">Lo que llevas</span>
            <span className="summary-mini-val">
              {myItems.length > 0 ? myItems.map((i) => i.name).join(", ") : "Sin equipo asignado (súper cubierto)"}
            </span>
          </div>
          <div className="summary-mini-row">
            <span className="summary-mini-label">Participas en</span>
            <span className="summary-mini-val">
              {myPlans.length > 0
                ? `${myPlans.length} plan(es)${myPlans.some((p) => p.isResponsible) ? " · ★ Con actividad a cargo" : ""}`
                : "Aún sin planes votados"}
            </span>
          </div>
          <div className="summary-mini-row">
            <span className="summary-mini-label">Estado del grupo</span>
            <span className="summary-mini-val">
              {groupVotedCount}/{activeUsers.length} ya votaron · {confirmedPlansCount} planes aprobados
            </span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary download-summary-btn"
          style={{ background: selectedColor, borderColor: selectedColor }}
          onClick={handleDownloadSummary}
          disabled={exporting}
        >
          <Download size={18} />
          <span>{exporting ? "Generando tarjeta..." : "Descargar mi resumen (PNG)"}</span>
        </button>
      </div>

      {/* Bloque colapsable opcional: Sube tu Pus.io */}
      <div className="collapsible-block">
        <button
          type="button"
          className="collapsible-trigger"
          onClick={() => setContestOpen((v) => !v)}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Trophy size={16} />
            <strong>🏆 Sube tu Pus.io (opcional)</strong>
            {submissions.length > 0 && (
              <span className="mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                · {submissions.length} diseño(s)
              </span>
            )}
          </span>
          {contestOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {contestOpen && (
          <div className="contest-inline-body">
            {(canWrite || isAdmin) && !isRestricted && (
              <form className="inline-add-form" onSubmit={handleSubmitContest}>
                <input
                  type="text"
                  className="input-field"
                  placeholder={mySubmission ? `Actualizar "${mySubmission.name}"` : "Ponle nombre a tu Pus.io para postularlo"}
                  value={contestName}
                  onChange={(e) => setContestName(e.target.value)}
                  maxLength={60}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={submittingContest}>
                  {submittingContest ? "Subiendo..." : mySubmission ? "Actualizar mi Pus.io" : "Subir mi Pus.io"}
                </button>
              </form>
            )}

            {submissions.length > 0 ? (
              <div className="contest-mini-grid">
                {submissions.map((sub) => {
                  const isMine = (sub.author_email || "").toLowerCase() === myEmail;
                  const isVoted = myContestVoteId === sub.id;
                  return (
                    <div key={sub.id} className={`contest-mini-card ${isVoted ? "is-voted" : ""}`}>
                      <RobotAvatar config={sub.robot_config} seed={sub.name} size={64} />
                      <div className="contest-mini-info">
                        <strong>{sub.name}</strong>
                        <span className="helper-text">de {sub.author_name || sub.author_email}</span>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${isVoted ? "btn-primary" : ""}`}
                        disabled={isMine || (!canWrite && !isAdmin)}
                        title={isMine ? "No puedes votar por tu propio diseño" : "Votar por este Pus.io"}
                        onClick={() => onVoteContest(sub.id)}
                      >
                        <ThumbsUp size={13} />
                        <span className="mono">{sub.votes_count || 0}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="helper-text" style={{ marginTop: 10 }}>
                Nadie ha subido su Pus.io todavía. ¡Sé el primero!
              </p>
            )}
          </div>
        )}
      </div>

      <div className="guided-footer-bar is-split">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Volver a Transporte</span>
        </button>
        <button type="button" className="btn btn-primary guided-next-btn" onClick={onFinish}>
          <Check size={17} />
          <span>Listo, ver tablero final</span>
        </button>
      </div>

      {/* Modal fallback de vista previa PNG (iOS / WhatsApp WebView) */}
      {exportPreview && (
        <div className="overlay-backdrop" role="dialog" aria-modal="true" onClick={() => setExportPreview(null)}>
          <div className="modal-panel export-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Tu tarjeta está lista</h3>
              <button type="button" className="icon-btn" onClick={() => setExportPreview(null)} aria-label="Cerrar">
                <X size={16} />
              </button>
            </div>
            <p className="helper-text" style={{ marginBottom: 10 }}>
              Toca <strong>Compartir / Guardar</strong> o mantén presionada la imagen para guardarla en tu galería.
            </p>
            <img
              src={exportPreview.dataUrl}
              alt="Resumen Pusio.26"
              className="export-preview-img"
              style={{ WebkitTouchCallout: "default" }}
            />
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              {exportPreview.canShare && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => sharePreviewImage(exportPreview)}
                >
                  <Share2 size={14} /> Compartir / Guardar
                </button>
              )}
              <a
                href={exportPreview.dataUrl}
                download={exportPreview.filename}
                className="btn btn-sm"
              >
                <Download size={14} /> Descargar PNG
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
