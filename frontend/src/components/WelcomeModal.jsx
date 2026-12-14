import React, { useEffect } from "react";
import { X, ThumbsUp, CheckCircle2, CarFront } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const GUIDE_ITEMS = [
  {
    icon: ThumbsUp,
    title: "Vota lo que sí quieres hacer o comer",
    body: "Con 5 votos a favor se confirma automáticamente y con 5 en contra se descarta."
  },
  {
    icon: CheckCircle2,
    title: "Anota qué llevas o de qué te encargas",
    body: "Toca una tarjeta confirmada para elegir insumos o poner «Yo me encargo»."
  },
  {
    icon: CarFront,
    title: "Aparta tu coche y revisa tu resumen",
    body: "Organiza tu lugar en Logística y toca tu nombre arriba para ver tu resumen."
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
          Entendido, ir al plan
        </button>
      </div>
    </div>
  );
}
