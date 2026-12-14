import React, { useState, useEffect } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const STAGES = [
  { key: "stage0", label: "Sáb. Mediodía (Almuerzo & Llegada)", defaultTime: "12:30" },
  { key: "stage1", label: "Sáb. Tarde (Playa & Ambiente)", defaultTime: "16:00" },
  { key: "stage2", label: "Sáb. Noche (Cena & Juegos)", defaultTime: "19:30" },
  { key: "stage2b", label: "Sáb. Madrugada (After)", defaultTime: "23:30" },
  { key: "stage3", label: "Dom. Mañana (Desayuno & Alberca)", defaultTime: "10:00" }
];

export default function ProposeModal({ open, onClose, onSubmit }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Comida y Bebida");
  const [stage, setStage] = useState("stage2");
  const [approxTime, setApproxTime] = useState("19:30");
  const [supplies, setSupplies] = useState([]);
  const [submitting, setSubmitting] = useState(false);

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

  function handleStageChange(nextStage) {
    setStage(nextStage);
    const found = STAGES.find((s) => s.key === nextStage);
    if (found) setApproxTime(found.defaultTime);
  }

  function addEmptySupply() {
    setSupplies((prev) => [
      ...prev,
      { name: "", qty_hint: "", target_qty: 1, is_non_edible: false, estimated_cost_mxn: 150 }
    ]);
  }

  function updateSupply(idx, patch) {
    setSupplies((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  function removeSupply(idx) {
    setSupplies((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const cleanSupplies = supplies
        .filter((s) => s.name && s.name.trim())
        .map((s) => ({
          name: s.name.trim(),
          qty_hint: (s.qty_hint || "").trim(),
          target_qty: Math.max(1, Number(s.target_qty) || 1),
          is_non_edible: Boolean(s.is_non_edible),
          estimated_cost_mxn: s.is_non_edible ? 0 : Math.max(0, Number(s.estimated_cost_mxn) || 150)
        }));
      const ok = await onSubmit({
        title: title.trim(),
        category,
        stage,
        approx_time: approxTime,
        supplies: cleanSupplies
      });
      if (!ok) return;
      setTitle("");
      setSupplies([]);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={handleFormSubmit}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <span className="bento-eyebrow">Nueva propuesta</span>
            <h3 style={{ margin: "2px 0 0", fontSize: "1.15rem" }}>Proponer actividad</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="propTitle">
            Título
          </label>
          <input
            id="propTitle"
            className="input"
            placeholder="Ej. Tacos al pastor, Torneo de Mario Kart, Fogata..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            minLength={2}
            maxLength={120}
            required
            autoFocus
          />
        </div>

        <div className="bento-grid bento-grid-2" style={{ gap: 10 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="propCategory">
              Categoría
            </label>
            <select id="propCategory" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Comida y Bebida">Comida y Bebida</option>
              <option value="Dinámica y Juegos">Dinámica y Juegos</option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="propStage">
              Bloque horario
            </label>
            <select id="propStage" className="select" value={stage} onChange={(e) => handleStageChange(e.target.value)}>
              {STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Submenú desplegable de insumos */}
        <details className="sub-disclosure">
          <summary>Agregar insumos (opcional &middot; {supplies.length})</summary>
          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                className="btn"
                style={{ padding: "6px 12px", fontSize: "0.78rem" }}
                onClick={addEmptySupply}
              >
                <Plus size={14} /> Agregar elemento
              </button>
            </div>

            {supplies.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                {supplies.map((it, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid var(--border)",
                      background: "var(--bg-card)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input
                        className="input"
                        style={{ flex: 1 }}
                        placeholder="Nombre del insumo (ej. Totopos, Salsa verde...)"
                        value={it.name}
                        onChange={(e) => updateSupply(idx, { name: e.target.value })}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 32, height: 32, flexShrink: 0 }}
                        onClick={() => removeSupply(idx)}
                        title="Quitar insumo"
                        aria-label="Quitar insumo"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 90px", gap: 8 }}>
                      <input
                        className="input"
                        placeholder="Cantidad (ej. 2 kg, 1 paquete...)"
                        value={it.qty_hint}
                        onChange={(e) => updateSupply(idx, { qty_hint: e.target.value })}
                      />
                      <input
                        type="number"
                        min={1}
                        max={20}
                        className="input mono"
                        title="Personas necesarias"
                        value={it.target_qty}
                        onChange={(e) => updateSupply(idx, { target_qty: Number(e.target.value) || 1 })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </details>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting || !title.trim()}>
            {submitting ? "Guardando..." : "Publicar propuesta"}
          </button>
        </div>
      </form>
    </div>
  );
}
