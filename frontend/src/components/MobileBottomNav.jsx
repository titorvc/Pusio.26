import React from "react";

const TABS = [
  { id: "plan", num: "1", label: "Plan" },
  { id: "logistics", num: "2", label: "Logística" },
  { id: "group", num: "3", label: "El Grupo" }
];

export default function MobileBottomNav({ activeTab, onSelectTab }) {
  return (
    <nav className="mobile-bottom-nav" aria-label="Navegación móvil">
      {TABS.map(({ id, num, label }) => (
        <button
          key={id}
          type="button"
          className={`mobile-nav-btn ${activeTab === id ? "is-active" : ""}`}
          aria-current={activeTab === id ? "page" : undefined}
          onClick={() => onSelectTab(id)}
        >
          <span className="mobile-nav-num">{num}</span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
