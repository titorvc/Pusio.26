import React from "react";
import { Sun, Moon, LogOut, HelpCircle } from "lucide-react";
import { getDaysToChelem } from "../lib/theme";

const NAV_ITEMS = [
  { id: "plan", label: "Plan" },
  { id: "logistics", label: "Logística" },
  { id: "group", label: "El Grupo" }
];

const ATTENDANCE_LABELS = {
  confirmed: "Confirmado",
  pending: "Pendiente",
  declined: "No voy",
  seen: "Visto"
};

export default function TopBar({
  activeTab,
  onSelectTab,
  weather,
  theme,
  onToggleTheme,
  me,
  attendance = "pending",
  onOpenHelp,
  onOpenProfile,
  onSignOut
}) {
  const days = getDaysToChelem();
  const initial = (me && me.name ? me.name[0] : "P").toUpperCase();
  const statusClass =
    attendance === "confirmed"
      ? "is-confirmed"
      : attendance === "declined"
      ? "is-declined"
      : "is-pending";
  const statusLabel = ATTENDANCE_LABELS[attendance] || "Pendiente";

  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="brand-mark">
          Pusio<span className="brand-dot">.26</span>
        </span>
        <span className="topbar-sep" aria-hidden="true" />
        <div className="topbar-meta">
          <span className="mono" style={{ fontWeight: 600, color: "var(--ink)" }}>
            {days}d
          </span>
          <span>para Chelem</span>
          {weather && (
            <>
              <span className="topbar-sep" aria-hidden="true" />
              <span className="mono">{weather.tempC}°C</span>
              <span className="topbar-weather-label">{weather.label}</span>
            </>
          )}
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
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenHelp}
          title="Cómo funciona Pusio.26"
          aria-label="Abrir guía rápida"
        >
          <HelpCircle size={16} />
        </button>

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
          className="avatar-pill-btn"
          onClick={onOpenProfile}
          title={`Abrir mi pase personal, asistencia (${statusLabel}) y resumen`}
          aria-label={`Abrir mi pase personal y resumen (${me?.name || "Perfil"}, asistencia: ${statusLabel})`}
        >
          <span className="avatar-circle">
            {initial}
            <span className={`avatar-status-dot ${statusClass}`} aria-hidden="true" />
          </span>
          <span className="avatar-pill-name">{me?.name || "Perfil"}</span>
          <span className="avatar-pill-cue">Mi pase</span>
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
