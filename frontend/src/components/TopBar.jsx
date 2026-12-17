import React, { useEffect, useState } from "react";
import { computeCountdown } from "../lib/countdown";

const NAV_ITEMS = [
  { id: "plan", num: "1", label: "Plan" },
  { id: "logistics", num: "2", label: "Logística" },
  { id: "group", num: "3", label: "El Grupo" }
];

export default function TopBar({
  activeTab,
  onSelectTab,
  eventConfig,
  theme,
  onToggleTheme,
  isAdmin,
  onOpenAdmin,
  onSignOut
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const isVotingOpen = eventConfig?.is_voting_open !== false;
  const voteCd = computeCountdown(eventConfig?.voting_deadline_iso || "2026-12-17T23:59:59-06:00", nowMs);
  const eventCd = computeCountdown(eventConfig?.event_start_iso || "2026-12-19T10:00:00-06:00", nowMs);
  const votingClosed = !isVotingOpen || (eventConfig?.voting_override !== "open" && voteCd.expired);

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand-mark">
            Pusio<span className="brand-dot">.26</span>
          </span>
          <span className="topbar-sep" aria-hidden="true" />
          <div className="topbar-meta">
            {votingClosed ? (
              <span className="topbar-cd-closed">Votación cerrada</span>
            ) : (
              <span className="topbar-cd-open" title="Tiempo restante para votar">
                Cierre <strong className="mono">{voteCd.compact}</strong>
              </span>
            )}
            <span className="topbar-sep" aria-hidden="true" />
            <span className="topbar-cd-event" title="Tiempo restante para la Posada en Chelem">
              Chelem <strong className="mono">{eventCd.expired ? "Hoy" : eventCd.short}</strong>
            </span>
          </div>
        </div>

        <nav className="desktop-nav" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`desktop-nav-btn nav-step-btn ${activeTab === item.id ? "is-active" : ""}`}
              aria-current={activeTab === item.id ? "page" : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="nav-step-num">{item.num}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="topbar-right">
          {isAdmin && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onOpenAdmin}
              title="Control de votaciones, radar y mensaje WhatsApp"
            >
              Control
            </button>
          )}

          <button
            type="button"
            className="btn btn-sm topbar-text-btn"
            onClick={onToggleTheme}
            title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          >
            {theme === "dark" ? "Claro" : "Oscuro"}
          </button>

          <button
            type="button"
            className="btn btn-sm topbar-text-btn"
            onClick={onSignOut}
          >
            Salir
          </button>
        </div>
      </header>

      {/* Barra guía de 3 pasos siempre visible en móvil y escritorio para que nadie piense que Plan es lo único */}
      <nav className="journey-subbar" aria-label="Secciones de la página">
        {NAV_ITEMS.map((item, idx) => (
          <React.Fragment key={item.id}>
            <button
              type="button"
              className={`journey-tab-btn ${activeTab === item.id ? "is-active" : ""}`}
              aria-current={activeTab === item.id ? "page" : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="journey-step-num">{item.num}</span>
              <span>{item.label}</span>
            </button>
            {idx < NAV_ITEMS.length - 1 && <span className="journey-arrow" aria-hidden="true">→</span>}
          </React.Fragment>
        ))}
      </nav>
    </>
  );
}
