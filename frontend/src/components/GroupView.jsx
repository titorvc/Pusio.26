import React, { useState, useMemo, useRef, useEffect, lazy, Suspense } from "react";
import {
  Trophy,
  ThumbsUp,
  UserCheck,
  ShoppingBag,
  CarFront,
  Check,
  Sliders,
  Download,
  Shuffle,
  Share2,
  X
} from "lucide-react";
import {
  evaluateAllPeopleProgress,
  getPersonSuppliesSummary,
  getPersonTravelLine,
  getPersonUnifiedProgress
} from "../lib/person_progress";
import {
  STUDIO_SHAPES,
  EDITORIAL_SWATCHES,
  normalizeRobotConfig,
  randomRobotConfig,
  darkenHex
} from "../lib/bottts";
import { generateCombinedSummaryPng, sharePreviewImage } from "../lib/summary_image";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import RobotAvatar from "./RobotAvatar";
import PersonProgressRing from "./PersonProgressRing";

const AURA_SWATCHES = [
  "#4F46E5",
  "#2563EB",
  "#1F5E43",
  "#E11D48",
  "#EA580C",
  "#D97706",
  "#7C3AED",
  "#0D9488"
];

const QUICK_CATS = [
  { key: "face", label: "Cabeza" },
  { key: "eyes", label: "Ojos" },
  { key: "mouth", label: "Boca" },
  { key: "accessory", label: "Navidad" }
];

const RobotStudioModal = lazy(() => import("./RobotStudioModal"));
const PersonDetailModal = lazy(() => import("./PersonDetailModal"));

class GroupChunkErrorBoundary extends React.Component {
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

function GroupModalFallback({ label }) {
  return (
    <div className="overlay-backdrop" role="status" aria-live="polite" aria-label={label}>
      <div className="modal-panel" style={{ maxWidth: 260, textAlign: "center" }}>
        <span className="mono" style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>{label}</span>
      </div>
    </div>
  );
}

const PILLAR_ICONS = {
  attendance: UserCheck,
  votes: ThumbsUp,
  supplies: ShoppingBag,
  logistics: CarFront
};

const ATTENDANCE_BADGE = {
  confirmed: { label: "Confirmado", cls: "is-confirmed" },
  pending: { label: "Pendiente", cls: "is-proposed" },
  seen: { label: "Visto", cls: "is-muted" },
  declined: { label: "No voy", cls: "is-warning" }
};

export default function GroupView({
  bootstrap,
  theme = "light",
  onUpdateAttendance,
  onSaveRobot,
  onSubmitContest,
  onVoteContest,
  onRestrictedAttempt
}) {
  const [subView, setSubView] = useState("attendance"); // 'attendance' | 'contest'
  const [studioMode, setStudioMode] = useState(null); // null | 'avatar' | 'contest'
  const [selectedPersonEmail, setSelectedPersonEmail] = useState(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [activeCat, setActiveCat] = useState("face");
  const [exporting, setExporting] = useState(false);
  const [exportPreview, setExportPreview] = useState(null);

  const myAvatarRef = useRef(null);
  const saveTimerRef = useRef(null);
  useBodyScrollLock(Boolean(exportPreview));

  const me = bootstrap.me;
  const myEmail = (me?.email || "").toLowerCase();
  const myName = me?.name || "Invitado";
  const isRestricted = me?.role === "restricted_voter";

  const users = bootstrap.users || [];
  const activities = bootstrap.activities || [];
  const myUserRow = useMemo(() => users.find((u) => (u.email || "").toLowerCase() === myEmail), [users, myEmail]);
  const confirmedCount = useMemo(() => users.filter((u) => u.attendance === "confirmed").length, [users]);

  const progressByEmail = useMemo(() => evaluateAllPeopleProgress(bootstrap), [bootstrap]);
  const myProg = progressByEmail.get(myEmail);
  const myUnified = useMemo(
    () => getPersonUnifiedProgress(myUserRow || { email: myEmail }, bootstrap),
    [myUserRow, myEmail, bootstrap]
  );

  const [draftConfig, setDraftConfig] = useState(() =>
    normalizeRobotConfig(myUserRow?.robot_config, myName)
  );
  const [selectedColor, setSelectedColor] = useState(
    myUserRow?.aura_color || myProg?.memberColor || "#4F46E5"
  );
  const [selectedTitle, setSelectedTitle] = useState(
    myUserRow?.custom_title || myProg?.activeTitle?.label || ""
  );

  useEffect(() => {
    if (myUserRow?.aura_color) setSelectedColor(myUserRow.aura_color);
  }, [myUserRow?.aura_color]);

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

  // Top 5 títulos desbloqueados por participación real (sin listas gigantes)
  const topUnlockedTitles = useMemo(() => {
    const list = myProg?.unlockedTitles || [];
    const rankW = { legacy: 5, master: 4, distinguished: 3, notable: 2, base: 1 };
    return [...list]
      .sort((a, b) => (rankW[b.rank] || 1) - (rankW[a.rank] || 1))
      .slice(0, 6);
  }, [myProg]);

  const effectiveTitle = selectedTitle || myProg?.activeTitle?.label || "Viajero de Chelem";

  const schedulePersistRobot = (nextCfg, nextTitle, nextColor) => {
    if (isRestricted) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const existingMeta = myUserRow?.robot_config?._meta || null;
      const payloadCfg = existingMeta ? { ...nextCfg, _meta: existingMeta } : nextCfg;
      onSaveRobot({
        robot_config: payloadCfg,
        custom_title: nextTitle,
        aura_color: nextColor
      });
    }, 350);
  };

  const handleDownloadSummary = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const svgEl = myAvatarRef.current?.querySelector("svg") || null;
      const myItems = getPersonSuppliesSummary(myEmail, bootstrap);
      const travelLine = getPersonTravelLine(myEmail, bootstrap);
      const myPlans = activities
        .filter((a) => a.decision_status !== "cancelled")
        .filter((a) => (a.votes || []).includes(myEmail) || (a.responsible_email || "").toLowerCase() === myEmail)
        .map((a) => ({
          id: a.id,
          title: a.title,
          approx_time: a.approx_time || "",
          isResponsible: (a.responsible_email || "").toLowerCase() === myEmail
        }));
      const activeUsers = users.filter((u) => u.attendance !== "declined");
      const groupVotedCount = activeUsers.filter((u) => {
        const em = (u.email || "").toLowerCase();
        return activities.some(
          (a) => (a.votes || []).includes(em) || (a.downvotes || []).includes(em)
        );
      }).length;
      const confirmedPlansCount = activities.filter((a) => a.decision_status === "confirmed").length;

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

  const selectedPerson = useMemo(
    () => users.find((u) => (u.email || "").toLowerCase() === selectedPersonEmail) || null,
    [users, selectedPersonEmail]
  );

  const submissions = bootstrap.contest_submissions || [];
  const mySubmission = useMemo(
    () => submissions.find((s) => (s.author_email || "").toLowerCase() === myEmail),
    [submissions, myEmail]
  );
  const myContestVote = useMemo(
    () => submissions.find((s) => (s.voters || []).some((v) => String(v).toLowerCase() === myEmail)) || null,
    [submissions, myEmail]
  );

  const attendanceNeedsConfirm = myUserRow?.attendance !== "confirmed";

  return (
    <section>
      <div className="view-header-row">
        <div className="segmented" role="tablist" aria-label="Subvistas de El Grupo">
          <button
            type="button"
            role="tab"
            aria-selected={subView === "attendance"}
            className={`segmented-btn ${subView === "attendance" ? "is-active" : ""}`}
            onClick={() => setSubView("attendance")}
          >
            El Grupo ({confirmedCount}/{users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "contest"}
            className={`segmented-btn ${subView === "contest" ? "is-active" : ""}`}
            onClick={() => setSubView("contest")}
          >
            Sube tu Pus.io
          </button>
        </div>

        {subView === "attendance" && attendanceNeedsConfirm && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => (isRestricted ? onRestrictedAttempt() : onUpdateAttendance("confirmed"))}
          >
            <Check size={14} /> Confirmar asistencia
          </button>
        )}

        {subView === "contest" && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => (isRestricted ? onRestrictedAttempt() : setStudioMode("contest"))}
          >
            <Trophy size={14} /> {mySubmission ? "Editar mi Pus.io" : "Postular mi Pus.io"}
          </button>
        )}
      </div>

      {subView === "attendance" ? (
        <div className="bento-grid">
          {/* Tarjeta compacta personal arriba: Tu Pus.io + Editor inline + Resumen PNG */}
          <div className="bento-card my-pusio-bar">
            <div className="my-pusio-top">
              <div className="my-pusio-identity">
                <div ref={myAvatarRef} className="my-pusio-avatar-halo" style={{ borderColor: selectedColor }}>
                  <RobotAvatar config={draftConfig} seed={myName} size={60} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <span className="bento-eyebrow">Tu Pus.io · {myUnified.pct}%</span>
                  <div className="my-pusio-name-row">
                    <strong>{myName}</strong>
                    <span className="minimal-tag is-accent" style={{ color: selectedColor, background: `${selectedColor}18` }}>
                      {effectiveTitle}
                    </span>
                  </div>
                </div>
              </div>

              <div className="my-pusio-actions">
                {!isRestricted && (
                  <button
                    type="button"
                    className={`btn btn-sm ${customizerOpen ? "btn-primary" : ""}`}
                    onClick={() => setCustomizerOpen((v) => !v)}
                  >
                    <Sliders size={14} /> {customizerOpen ? "Listo" : "Personalizar"}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleDownloadSummary}
                  disabled={exporting}
                >
                  <Download size={14} /> {exporting ? "Generando..." : "Resumen PNG"}
                </button>
              </div>
            </div>

            {customizerOpen && !isRestricted && (
              <div className="my-pusio-editor">
                <div className="my-pusio-editor-row">
                  <div className="segmented" style={{ padding: 2 }}>
                    {QUICK_CATS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        className={`segmented-btn ${activeCat === c.key ? "is-active" : ""}`}
                        onClick={() => setActiveCat(c.key)}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const next = randomRobotConfig();
                      setDraftConfig(next);
                      schedulePersistRobot(next, effectiveTitle, selectedColor);
                    }}
                  >
                    <Shuffle size={13} /> Aleatorio
                  </button>
                </div>

                <div className="inline-shapes-row">
                  {(STUDIO_SHAPES[activeCat] || []).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      className={`filter-chip ${draftConfig[activeCat]?.shape === sh.id ? "is-active" : ""}`}
                      onClick={() => {
                        setDraftConfig((prev) => {
                          const next = { ...prev, [activeCat]: { ...prev[activeCat], shape: sh.id } };
                          schedulePersistRobot(next, effectiveTitle, selectedColor);
                          return next;
                        });
                      }}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>

                {activeCat === "face" && (
                  <div className="inline-swatches-row">
                    <span className="helper-text">Color robot:</span>
                    {EDITORIAL_SWATCHES.slice(0, 9).map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className={`tiny-swatch ${draftConfig.face?.pri === hex ? "is-active" : ""}`}
                        style={{ background: hex }}
                        aria-label={`Color robot ${hex}`}
                        onClick={() => {
                          setDraftConfig((prev) => {
                            const next = { ...prev, face: { ...prev.face, pri: hex, sec: darkenHex(hex) } };
                            schedulePersistRobot(next, effectiveTitle, selectedColor);
                            return next;
                          });
                        }}
                      />
                    ))}
                  </div>
                )}

                <div className="inline-swatches-row">
                  <span className="helper-text">Tu halo:</span>
                  {AURA_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`tiny-swatch ${selectedColor.toLowerCase() === hex.toLowerCase() ? "is-active" : ""}`}
                      style={{ background: hex }}
                      aria-label={`Color halo ${hex}`}
                      onClick={() => {
                        setSelectedColor(hex);
                        schedulePersistRobot(draftConfig, effectiveTitle, hex);
                      }}
                    />
                  ))}
                </div>

                <div className="inline-titles-row">
                  <span className="helper-text">Tus títulos desbloqueados:</span>
                  <div className="inline-titles-list">
                    {topUnlockedTitles.map((t) => {
                      const isSel = effectiveTitle.toLowerCase() === t.label.toLowerCase();
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={`filter-chip ${isSel ? "is-active" : ""}`}
                          title={t.reqText}
                          onClick={() => {
                            setSelectedTitle(t.label);
                            schedulePersistRobot(draftConfig, t.label, selectedColor);
                          }}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Leyenda táctil de los 4 pilares para móvil y escritorio */}
          <div className="pillar-legend" aria-label="Leyenda de los 4 pilares">
            <span className="pillar-legend-item">
              <UserCheck size={14} aria-hidden="true" /> Asistencia
            </span>
            <span className="pillar-legend-item">
              <ThumbsUp size={14} aria-hidden="true" /> Votos/Ideas
            </span>
            <span className="pillar-legend-item">
              <ShoppingBag size={14} aria-hidden="true" /> Aporte
            </span>
            <span className="pillar-legend-item">
              <CarFront size={14} aria-hidden="true" /> Coche/Concurso
            </span>
          </div>

          {/* Grid Bento de Personas: Aro circular 3px + Título eyebrow + 4 íconos */}
          <div className="crew-bento-grid">
            {users.map((u) => {
              const em = (u.email || "").toLowerCase();
              const prog = progressByEmail.get(em);
              const isMeCard = em === myEmail;
              const attBadge = ATTENDANCE_BADGE[u.attendance] || ATTENDANCE_BADGE.pending;
              return (
                <article
                  key={u.email}
                  className={`member-card member-card-interactive ${isMeCard ? "is-me-card" : ""}`}
                  onClick={() => (isMeCard ? setCustomizerOpen(true) : setSelectedPersonEmail(em))}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (isMeCard) setCustomizerOpen(true);
                      else setSelectedPersonEmail(em);
                    }
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap", width: "100%" }}>
                    {isMeCard && <span className="status-badge is-me">Tú</span>}
                    <span className={`status-badge ${attBadge.cls}`}>{attBadge.label}</span>
                  </div>

                  <PersonProgressRing
                    config={u.robot_config}
                    seed={u.email}
                    size={88}
                    pct={prog?.progressPct || 0}
                    levelKey={prog?.level.key || "stone"}
                    customColor={prog?.memberColor || u.aura_color}
                  />

                  <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: "0.94rem", letterSpacing: "-0.015em" }}>{u.name}</span>
                    {prog && (
                      <span className={`title-editorial rank-${prog.activeTitle.rank}`}>
                        {prog.activeTitle.label}
                      </span>
                    )}
                  </div>

                  {/* 4 íconos de pilares: apagados -> encendidos + tooltip instantáneo en hover */}
                  <div className="pillar-icons-row" aria-label="Pilares de participación">
                    {(prog?.pillars || []).map((p) => {
                      const Icon = PILLAR_ICONS[p.key] || UserCheck;
                      const customLit = prog?.level.key === "ruby" && u.aura_color && u.aura_color.startsWith("#");
                      return (
                        <span
                          key={p.key}
                          className={`pillar-icon-badge ${p.done ? `is-lit ${customLit ? "" : `person-lit-${prog.level.key}`}` : ""}`}
                          style={p.done && customLit ? { color: u.aura_color, background: `${u.aura_color}22` } : undefined}
                          data-tooltip={`${p.label} · ${p.detail}`}
                          aria-label={`${p.label}: ${p.detail}`}
                        >
                          <Icon size={14} strokeWidth={2.2} />
                        </span>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bento-grid">
          {submissions.length === 0 ? (
            <div className="empty-state-card">
              <span className="bento-eyebrow">Concurso oficial de mascota</span>
              <h3 style={{ margin: "2px 0 0" }}>Sé el primero en postular tu Pus.io</h3>
              <p className="helper-text" style={{ maxWidth: "42ch" }}>
                1 diseño por persona, 1 voto por persona (auto-voto bloqueado en servidor).
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: 6 }}
                onClick={() => (isRestricted ? onRestrictedAttempt() : setStudioMode("contest"))}
              >
                <Trophy size={14} /> Postular mi Pus.io
              </button>
            </div>
          ) : (
            <div className="crew-bento-grid">
              {submissions.map((sub, idx) => {
                const isMine = (sub.author_email || "").toLowerCase() === myEmail;
                const votedByMe = (sub.voters || []).some((v) => String(v).toLowerCase() === myEmail);
                const isLeader = idx === 0 && sub.votes_count > 0;
                return (
                  <article key={sub.id} className="member-card">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap", width: "100%" }}>
                      <span className="bento-eyebrow mono">#{idx + 1}</span>
                      {isLeader && <span className="status-badge is-review">#1 Líder</span>}
                      {isMine && <span className="status-badge is-me">Tu diseño</span>}
                    </div>
                    <RobotAvatar config={sub.robot_config} seed={sub.author_email} size={104} />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>{sub.name}</div>
                      <div style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
                        por {users.find((u) => (u.email || "").toLowerCase() === (sub.author_email || "").toLowerCase())?.name || sub.author_email}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`btn ${votedByMe ? "btn-accent" : ""}`}
                      style={{ width: "100%", padding: "7px 10px", fontSize: "0.78rem" }}
                      disabled={isMine}
                      aria-pressed={votedByMe}
                      onClick={() => onVoteContest(sub.id)}
                    >
                      <ThumbsUp size={13} />
                      <span className="mono">{sub.votes_count}</span>
                      <span>{isMine ? "Tu diseño" : votedByMe ? "Votado" : "Votar"}</span>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {Boolean(selectedPerson) && (
        <GroupChunkErrorBoundary onClose={() => setSelectedPersonEmail(null)}>
          <Suspense fallback={<GroupModalFallback label="Cargando perfil..." />}>
            <PersonDetailModal
              open={Boolean(selectedPerson)}
              user={selectedPerson}
              progress={selectedPerson ? progressByEmail.get((selectedPerson.email || "").toLowerCase()) : null}
              bootstrap={bootstrap}
              onClose={() => setSelectedPersonEmail(null)}
            />
          </Suspense>
        </GroupChunkErrorBoundary>
      )}

      {Boolean(studioMode) && (
        <GroupChunkErrorBoundary onClose={() => setStudioMode(null)}>
          <Suspense fallback={<GroupModalFallback label="Cargando Studio..." />}>
            <RobotStudioModal
              open={Boolean(studioMode)}
              mode={studioMode || "avatar"}
              initialConfig={studioMode === "contest" ? mySubmission?.robot_config : myUserRow?.robot_config}
              initialName={studioMode === "contest" ? mySubmission?.name || "" : ""}
              seed={myEmail}
              onClose={() => setStudioMode(null)}
              onSave={async ({ config, name }) => {
                if (studioMode === "contest") {
                  return await onSubmitContest({ name, robot_config: config });
                }
                return await onSaveRobot({ robot_config: config });
              }}
            />
          </Suspense>
        </GroupChunkErrorBoundary>
      )}
      {exportPreview && (
        <div className="overlay-backdrop" role="dialog" aria-modal="true" onClick={() => setExportPreview(null)}>
          <div className="modal-panel" style={{ maxWidth: 400, width: "min(92vw, 400px)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: "1rem" }}>Tu tarjeta está lista</h3>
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
              style={{ width: "100%", borderRadius: 12, border: "1px solid var(--border)", display: "block", WebkitTouchCallout: "default" }}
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
              <a href={exportPreview.dataUrl} download={exportPreview.filename} className="btn btn-sm">
                <Download size={14} /> Descargar PNG
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
