import React from "react";
import { Sun, Moon, LogOut, HelpCircle } from "lucide-react";
import { getDaysToChelem } from "../lib/theme";

const NAV_ITEMS = [
  { id: "plan", label: "Plan" },
  { id: "logistics", label: "Logística" },
  { id: "group", label: "El Grupo" }
];

export default function TopBar({
  activeTab,
  onSelectTab,
  weather,
  theme,
  onToggleTheme,
  me,
  onOpenHelp,
  onOpenProfile,
  onSignOut
}) {
  const days = getDaysToChelem();
  const initial = (me && me.name ? me.name[0] : "P").toUpperCase();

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
          title="Cómo funciona la página"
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
          title="Mi perfil, títulos y resumen"
        >
          <span className="avatar-circle">{initial}</span>
          <span className="avatar-pill-name">{me?.name || "Perfil"}</span>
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
