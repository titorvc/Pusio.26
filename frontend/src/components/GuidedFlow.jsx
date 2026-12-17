import React, { useMemo, useState, useEffect } from "react";
import { Check, LayoutGrid } from "lucide-react";
import StepPlanView from "./StepPlanView";
import StepTransportView from "./StepTransportView";
import StepPusioSummaryView from "./StepPusioSummaryView";
import FinalBoardView from "./FinalBoardView";
import { getPersonUnifiedProgress } from "../lib/person_progress";

const FLOW_DONE_KEY_PREFIX = "p26_flow_done_v2:";

export default function GuidedFlow({
  bootstrap,
  theme,
  onVote,
  onToggleResponsible,
  onToggleSupplyClaim,
  onToggleBoardGameOwner,
  onAddBoardGame,
  onTogglePassenger,
  onSelectOwnTransport,
  onUpsertCar,
  onUpdateAttendance,
  onSaveRobot,
  onSubmitContest,
  onVoteContest,
  onRestrictedAttempt
}) {
  const myEmail = (bootstrap.me?.email || "").toLowerCase();
  const isAdmin = bootstrap.me?.role === "admin";
  const isRestricted = bootstrap.me?.role === "restricted_voter";
  const isVotingOpen = bootstrap.event_config?.is_voting_open !== false;
  const canWrite = isVotingOpen || isAdmin;

  const myUserRow = useMemo(
    () => (bootstrap.users || []).find((u) => (u.email || "").toLowerCase() === myEmail) || null,
    [bootstrap.users, myEmail]
  );
  const myUnified = useMemo(
    () => getPersonUnifiedProgress(myUserRow || { email: myEmail }, bootstrap),
    [myUserRow, myEmail, bootstrap]
  );

  // Híbrido inteligente:
  // Si las votaciones cerraron (y no eres admin) o ya completaste el flujo antes, abre en Vista Final.
  const [mode, setMode] = useState(() => {
    if (!isVotingOpen && !isAdmin) return "final";
    try {
      if (window.localStorage.getItem(`${FLOW_DONE_KEY_PREFIX}${myEmail}`) === "1") {
        return "final";
      }
    } catch {
      // ignore
    }
    return "guided";
  });
  const [step, setStep] = useState(1);

  useEffect(() => {
    if (!isVotingOpen && !isAdmin) {
      setMode("final");
    }
  }, [isVotingOpen, isAdmin]);

  const goToStep = (nextStep) => {
    setMode("guided");
    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const finishFlow = () => {
    try {
      window.localStorage.setItem(`${FLOW_DONE_KEY_PREFIX}${myEmail}`, "1");
    } catch {
      // ignore
    }
    setMode("final");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const myAttendance = myUserRow?.attendance || "pending";
  const isDeclined = myAttendance === "declined";

  const stepsMeta = [
    { num: 1, label: "Plan", done: myUnified.planDone },
    { num: 2, label: "Transporte", done: myUnified.transportDone },
    { num: 3, label: "Tu Pus.io", done: myUnified.pusioDone }
  ];

  if (mode === "final") {
    return (
      <FinalBoardView
        bootstrap={bootstrap}
        theme={theme}
        canWrite={canWrite}
        onEditStep={goToStep}
      />
    );
  }

  return (
    <div className="guided-shell">
      {/* Barra de pasos minimalista + acceso discreto a Vista Final y asistencia */}
      <div className="stepper-bar">
        <div className="stepper-steps" role="navigation" aria-label="Pasos del flujo">
          {stepsMeta.map((st, idx) => (
            <React.Fragment key={st.num}>
              <button
                type="button"
                className={`stepper-pill ${step === st.num ? "is-current" : ""} ${st.done ? "is-done" : ""}`}
                onClick={() => goToStep(st.num)}
              >
                <span className="stepper-dot">
                  {st.done && step !== st.num ? <Check size={12} /> : st.num}
                </span>
                <span>{st.label}</span>
              </button>
              {idx < stepsMeta.length - 1 && <span className="stepper-line" aria-hidden="true" />}
            </React.Fragment>
          ))}
        </div>

        <div className="stepper-aux">
          <button
            type="button"
            className="aux-link-btn"
            onClick={() => setMode("final")}
            title="Ver el tablero general del grupo"
          >
            <LayoutGrid size={13} />
            <span>Ver todo</span>
          </button>
          {canWrite && !isRestricted && (
            <button
              type="button"
              className={`aux-link-btn ${isDeclined ? "is-warn" : ""}`}
              onClick={() => onUpdateAttendance(isDeclined ? "confirmed" : "declined")}
            >
              {isDeclined ? "¡Sí voy!" : "No podré ir"}
            </button>
          )}
        </div>
      </div>

      {isDeclined && (
        <div className="closed-banner" style={{ marginBottom: 16 }}>
          <span>Marcaste que no podrás asistir. Si cambias de opinión, toca &quot;¡Sí voy!&quot; arriba.</span>
        </div>
      )}

      {step === 1 && (
        <StepPlanView
          bootstrap={bootstrap}
          canWrite={canWrite}
          isRestricted={isRestricted}
          onVote={onVote}
          onToggleResponsible={onToggleResponsible}
          onToggleSupplyClaim={onToggleSupplyClaim}
          onToggleBoardGameOwner={onToggleBoardGameOwner}
          onAddBoardGame={onAddBoardGame}
          onNext={() => goToStep(2)}
          onRestrictedAttempt={onRestrictedAttempt}
        />
      )}

      {step === 2 && (
        <StepTransportView
          bootstrap={bootstrap}
          canWrite={canWrite}
          isRestricted={isRestricted}
          onTogglePassenger={onTogglePassenger}
          onSelectOwnTransport={onSelectOwnTransport}
          onUpsertCar={onUpsertCar}
          onBack={() => goToStep(1)}
          onNext={() => goToStep(3)}
          onRestrictedAttempt={onRestrictedAttempt}
        />
      )}

      {step === 3 && (
        <StepPusioSummaryView
          bootstrap={bootstrap}
          theme={theme}
          canWrite={canWrite}
          isRestricted={isRestricted}
          onSaveRobot={onSaveRobot}
          onSubmitContest={onSubmitContest}
          onVoteContest={onVoteContest}
          onBack={() => goToStep(2)}
          onFinish={finishFlow}
          onRestrictedAttempt={onRestrictedAttempt}
        />
      )}
    </div>
  );
}
