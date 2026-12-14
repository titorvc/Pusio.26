import React, { useState, useMemo } from "react";
import { Trophy, ThumbsUp, UserCheck, ShoppingBag, CarFront, Check } from "lucide-react";
import { evaluateAllPeopleProgress } from "../lib/person_progress";
import RobotAvatar from "./RobotAvatar";
import PersonProgressRing from "./PersonProgressRing";
import RobotStudioModal from "./RobotStudioModal";
import PersonDetailModal from "./PersonDetailModal";

const PILLAR_ICONS = {
  attendance: UserCheck,
  votes: ThumbsUp,
  supplies: ShoppingBag,
  logistics: CarFront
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

  return (
    <section>
      <div className="view-header-row">
        <div className="segmented" role="tablist" aria-label="Subvistas de El Grupo">
          <button
            type="button"
            className={`segmented-btn ${subView === "attendance" ? "is-active" : ""}`}
            onClick={() => setSubView("attendance")}
          >
            Asistencia
          </button>
          <button
            type="button"
            className={`segmented-btn ${subView === "contest" ? "is-active" : ""}`}
            onClick={() => setSubView("contest")}
          >
            Concurso Pus.io
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {subView === "attendance" && myUserRow?.attendance !== "confirmed" && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (isRestricted ? onRestrictedAttempt() : onUpdateAttendance("confirmed"))}
            >
              <Check size={15} /> Confirmar asistencia
            </button>
          )}
          {subView === "contest" && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (isRestricted ? onRestrictedAttempt() : setStudioMode("contest"))}
            >
              <Trophy size={15} /> {mySubmission ? "Editar mi Pus.io" : "Postular mi Pus.io"}
            </button>
          )}
        </div>
      </div>

      {subView === "attendance" ? (
        <div className="bento-grid">
          {/* Grid Bento de Personas: Aro circular 3px + Título eyebrow + 4 íconos */}
          <div className="crew-bento-grid">
            {users.map((u) => {
              const em = (u.email || "").toLowerCase();
              const prog = progressByEmail.get(em);
              const isMeCard = em === myEmail;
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
            <div className="bento-card" style={{ textAlign: "center", padding: 32 }}>
              <span className="bento-eyebrow">Concurso oficial de mascota</span>
              <h3 style={{ margin: "6px 0 8px" }}>Sé el primero en postular tu Pus.io</h3>
              <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--ink-secondary)" }}>
                1 diseño por persona, 1 voto por persona (auto-voto bloqueado en servidor).
              </p>
            </div>
          ) : (
            <div className="crew-bento-grid">
              {submissions.map((sub, idx) => {
                const isMine = (sub.author_email || "").toLowerCase() === myEmail;
                const votedByMe = (sub.voters || []).includes(myEmail);
                return (
                  <article key={sub.id} className="member-card">
                    <span className="bento-eyebrow mono">#{idx + 1}</span>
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

      <PersonDetailModal
        open={Boolean(selectedPerson)}
        user={selectedPerson}
        progress={selectedPerson ? progressByEmail.get((selectedPerson.email || "").toLowerCase()) : null}
        bootstrap={bootstrap}
        onClose={() => setSelectedPersonEmail(null)}
      />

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
    </section>
  );
}
