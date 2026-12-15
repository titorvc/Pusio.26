import React, { useState, useMemo, lazy, Suspense } from "react";
import { Trophy, ThumbsUp, UserCheck, ShoppingBag, CarFront, Check } from "lucide-react";
import { evaluateAllPeopleProgress } from "../lib/person_progress";
import RobotAvatar from "./RobotAvatar";
import PersonProgressRing from "./PersonProgressRing";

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
  onOpenMyProfile,
  onUpdateAttendance,
  onSaveRobot,
  onSubmitContest,
  onVoteContest,
  onRestrictedAttempt
}) {
  const [subView, setSubView] = useState("attendance"); // 'attendance' | 'contest'
  const [studioMode, setStudioMode] = useState(null); // null | 'avatar' | 'contest'
  const [selectedPersonEmail, setSelectedPersonEmail] = useState(null);

  const me = bootstrap.me;
  const myEmail = (me?.email || "").toLowerCase();
  const isRestricted = me?.role === "restricted_voter";

  const users = bootstrap.users || [];
  const myUserRow = useMemo(() => users.find((u) => (u.email || "").toLowerCase() === myEmail), [users, myEmail]);
  const confirmedCount = useMemo(() => users.filter((u) => u.attendance === "confirmed").length, [users]);
  const hasCustomRobot = Boolean(myUserRow?.robot_config && Object.keys(myUserRow.robot_config).length > 0);

  const progressByEmail = useMemo(() => evaluateAllPeopleProgress(bootstrap), [bootstrap]);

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
  const attendanceStepDone = !attendanceNeedsConfirm && hasCustomRobot;
  const contestStepDone = Boolean(mySubmission && myContestVote);

  return (
    <section>
      {subView === "attendance" ? (
        <>
          <div className="section-intro">
            <span className="bento-eyebrow">Asistentes &amp; participación</span>
            <h2 className="section-title">
              El Grupo ({confirmedCount}/{users.length} confirmados)
            </h2>
            <p className="section-subtitle">
              Revisa quién va a Chelem, su progreso en los 4 pilares y toca cualquier tarjeta para ver qué lleva y con quién viaja.
            </p>
          </div>

          <div className={`next-step-strip ${attendanceStepDone ? "is-done" : ""}`}>
            <span>
              {attendanceNeedsConfirm
                ? "Siguiente paso: confirma tu asistencia para sumarte al plan y calcular cuotas."
                : !hasCustomRobot
                ? "Ya estás confirmado. Personaliza tu avatar o abre tu pase para elegir título."
                : "¡Confirmado! Toca tu tarjeta para ver tu resumen, títulos o descargar tu pase en imagen."}
            </span>
            {attendanceNeedsConfirm && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => (isRestricted ? onRestrictedAttempt() : onUpdateAttendance("confirmed"))}
              >
                <Check size={14} /> Confirmar asistencia
              </button>
            )}
            {!attendanceNeedsConfirm && !hasCustomRobot && onOpenMyProfile && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={onOpenMyProfile}
              >
                Abrir mi pase
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="section-intro">
            <span className="bento-eyebrow">Concurso oficial de mascota</span>
            <h2 className="section-title">Concurso Pus.io</h2>
            <p className="section-subtitle">
              Diseña tu propio Pus.io navideño y vota por tu favorito. Regla: 1 diseño por persona y 1 voto por persona (sin auto-voto).
            </p>
          </div>

          <div className={`next-step-strip ${contestStepDone ? "is-done" : ""}`}>
            <span>
              {mySubmission ? "Ya postulaste tu diseño" : "Falta postular tu diseño"}
              {" · "}
              {myContestVote ? `Ya votaste por ${myContestVote.name}` : "Elige tu favorito y vota"}
            </span>
          </div>
        </>
      )}

      <div className="view-header-row">
        <div className="segmented" role="tablist" aria-label="Subvistas de El Grupo">
          <button
            type="button"
            role="tab"
            aria-selected={subView === "attendance"}
            className={`segmented-btn ${subView === "attendance" ? "is-active" : ""}`}
            onClick={() => setSubView("attendance")}
          >
            Asistencia
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "contest"}
            className={`segmented-btn ${subView === "contest" ? "is-active" : ""}`}
            onClick={() => setSubView("contest")}
          >
            Concurso Pus.io
          </button>
        </div>

        {subView === "contest" && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (isRestricted ? onRestrictedAttempt() : setStudioMode("contest"))}
            >
              <Trophy size={15} /> {mySubmission ? "Editar mi Pus.io" : "Postular mi Pus.io"}
            </button>
          </div>
        )}
      </div>

      {subView === "attendance" ? (
        <div className="bento-grid">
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
                  onClick={() => (isMeCard && onOpenMyProfile ? onOpenMyProfile() : setSelectedPersonEmail(em))}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (isMeCard && onOpenMyProfile) onOpenMyProfile();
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
    </section>
  );
}
