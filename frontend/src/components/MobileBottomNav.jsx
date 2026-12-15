import React from "react";
import { CalendarCheck2, CarFront, Users } from "lucide-react";

const TABS = [
  { id: "plan", label: "Plan", Icon: CalendarCheck2 },
  { id: "logistics", label: "Logística", Icon: CarFront },
  { id: "group", label: "El Grupo", Icon: Users }
];

export default function MobileBottomNav({ activeTab, onSelectTab }) {
  return (
    <nav className="mobile-bottom-nav" aria-label="Navegación móvil">
      {TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={`mobile-nav-btn ${activeTab === id ? "is-active" : ""}`}
          aria-current={activeTab === id ? "page" : undefined}
          onClick={() => onSelectTab(id)}
        >
          <Icon size={19} strokeWidth={2} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
