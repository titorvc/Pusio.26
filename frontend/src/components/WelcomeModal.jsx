import React, { useEffect } from "react";
import { X, Users, ThumbsUp, CarFront, UserCheck } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const GUIDE_ITEMS = [
  {
    icon: Users,
    title: "1. Confirma tu asistencia (El Grupo)",
    body: "Confirma si vas, revisa quiénes asisten y personaliza o postula tu avatar Pus.io."
  },
  {
    icon: ThumbsUp,
    title: "2. Vota el plan y elige insumos (Plan)",
    body: "Con 5 votos netos a favor una idea se confirma. Toca cualquier actividad para ver detalles o marcar «Yo lo llevo»."
  },
  {
    icon: CarFront,
    title: "3. Aparta coche y registra gastos (Logística)",
    body: "Súbete a un coche de salida desde Mérida o registra tus compras para que Splitwise divida la cuenta."
  },
  {
    icon: UserCheck,
    title: "4. Revisa y comparte tu pase (Tu nombre arriba)",
    body: "Toca tu nombre en la barra superior para ver qué llevas, elegir título y descargar tu resumen en imagen."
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
