import React, { useEffect, useState } from "react";
import { Sun, Moon, LogOut, Sliders, Lock } from "lucide-react";
import { computeCountdown } from "../lib/countdown";

const NAV_ITEMS = [
  { id: "plan", label: "Plan" },
  { id: "logistics", label: "Logística" },
  { id: "group", label: "El Grupo" }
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
    <header className="topbar">
      <div className="topbar-left">
        <span className="brand-mark">
          Pusio<span className="brand-dot">.26</span>
        </span>
        <span className="topbar-sep" aria-hidden="true" />
        <div className="topbar-meta">
          {votingClosed ? (
            <span className="topbar-cd-closed">
              <Lock size={12} /> Cerrado
            </span>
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
            className={`desktop-nav-btn ${activeTab === item.id ? "is-active" : ""}`}
            aria-current={activeTab === item.id ? "page" : undefined}
            onClick={() => onSelectTab(item.id)}
          >
            {item.label}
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
            <Sliders size={14} />
            <span className="topbar-admin-label">Control</span>
          </button>
        )}

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Modo claro" : "Modo oscuro"}
          aria-label="Cambiar tema"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onSignOut}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
        >
          <LogOut size={15} />
        </button>
      </div>
    </header>
  );
}
