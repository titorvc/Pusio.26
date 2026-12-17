import React, { useEffect, useState } from "react";
import { Sun, Moon, LogOut, ShoppingCart, Clock, Lock, Palmtree } from "lucide-react";
import { computeCountdown } from "../lib/countdown";

export default function TopBar({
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
    <header className="topbar topbar-minimal">
      <div className="topbar-left">
        <span className="brand-mark">
          Pusio<span className="brand-dot">.26</span>
        </span>
      </div>

      <div className="topbar-countdowns" aria-label="Cuentas regresivas">
        <div className={`cd-pill ${votingClosed ? "is-closed" : "is-urgent"}`}>
          {votingClosed ? <Lock size={13} /> : <Clock size={13} />}
          <span className="cd-label">{votingClosed ? "Votación cerrada" : "Cierre:"}</span>
          {!votingClosed && <span className="mono cd-value">{voteCd.compact}</span>}
        </div>
        <div className="cd-pill is-event">
          <Palmtree size={13} />
          <span className="cd-label">Chelem:</span>
          <span className="mono cd-value">{eventCd.expired ? "¡Hoy!" : eventCd.short}</span>
        </div>
      </div>

      <div className="topbar-right">
        {isAdmin && (
          <button
            type="button"
            className="btn btn-sm admin-super-btn"
            onClick={onOpenAdmin}
            title="Abrir Lista del Súper y Control Admin"
          >
            <ShoppingCart size={14} />
            <span>Admin / Súper</span>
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
