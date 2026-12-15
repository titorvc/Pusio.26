import React, { useEffect } from "react";
import { X } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

export default function ConfirmModal({
  open,
  title,
  message,
  detail,
  confirmLabel = "Confirmar",
  danger = true,
  onConfirm,
  onCancel
}) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="overlay-backdrop is-confirm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={onCancel}
    >
      <div className="modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <h3 id="confirm-modal-title" style={{ margin: 0, fontSize: "1.08rem", minWidth: 0 }}>{title}</h3>
          <button type="button" className="icon-btn" style={{ flexShrink: 0 }} onClick={onCancel} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>
        <p style={{ margin: 0, fontSize: "0.9rem" }}>{message}</p>
        {detail && <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--ink-secondary)" }}>{detail}</p>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
