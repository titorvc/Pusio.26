import React, { useEffect } from "react";
import { X, Users, ThumbsUp, CarFront, UserCheck } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const GUIDE_ITEMS = [
  {
    icon: ThumbsUp,
    title: "1. Vota el Plan",
    body: "5 votos netos confirman una actividad."
  },
  {
    icon: UserCheck,
    title: "2. Elige un rol",
    body: "Toca «Me encargo» en una actividad confirmada (ej. parrilla o juegos)."
  },
  {
    icon: CarFront,
    title: "3. Coche y gastos",
    body: "Aparta lugar en Logística y revisa tu cuota."
  },
  {
    icon: Users,
    title: "4. Confirma asistencia",
    body: "Confirma en El Grupo y personaliza tu Pus.io."
  }
];

export default function WelcomeModal({ open, onClose }) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="welcome-title" onClick={onClose}>
      <div className="modal-panel welcome-modal" onClick={(e) => e.stopPropagation()}>
        <div className="welcome-head">
          <div>
            <span className="bento-eyebrow">Pusio.26 &middot; Chelem</span>
            <h3 id="welcome-title" className="welcome-title">
              Cómo armar la posada
            </h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar guía">
            <X size={16} />
          </button>
        </div>

        <div className="welcome-list">
          {GUIDE_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="welcome-row">
                <span className="welcome-icon" aria-hidden="true">
                  <Icon size={17} strokeWidth={2} />
                </span>
                <div className="welcome-copy">
                  <div className="welcome-row-title">{item.title}</div>
                  <p className="welcome-row-body">{item.body}</p>
                </div>
              </div>
            );
          })}
        </div>

        <button type="button" className="btn btn-primary welcome-cta" onClick={onClose}>
          Entendido, empezar a organizar
        </button>
      </div>
    </div>
  );
}
