import React, { useState, useEffect } from "react";
import { X, Plus, Trash2, Sparkles } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const STAGES = [
  { key: "stage0", label: "Sáb. Mediodía (Almuerzo & Llegada)", defaultTime: "12:30" },
  { key: "stage1", label: "Sáb. Tarde (Playa & Ambiente)", defaultTime: "16:00" },
  { key: "stage2", label: "Sáb. Noche (Cena & Juegos)", defaultTime: "19:30" },
  { key: "stage2b", label: "Sáb. Madrugada (After)", defaultTime: "23:30" },
  { key: "stage3", label: "Dom. Mañana (Desayuno & Alberca)", defaultTime: "10:00" }
];

function resolveEstimatedCost(rawCost, isNonEdible) {
  if (isNonEdible) return 0;
  if (rawCost === null || rawCost === undefined || rawCost === "") return 150;
  const parsed = Number(rawCost);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 150;
}

export default function ProposeModal({
  open,
  onClose,
  onSubmit,
  onSuggestSupplies,
  confirmedCount
}) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Comida y Bebida");
  const [stage, setStage] = useState("stage2");
  const [approxTime, setApproxTime] = useState("19:30");
  const [supplies, setSupplies] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState("");
  const [suggestNote, setSuggestNote] = useState("");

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

  async function handleSuggest() {
    if (suggesting || typeof onSuggestSupplies !== "function") return;
    setSuggestError("");
    setSuggestNote("");
    if (title.trim().length < 2) {
      setSuggestError("Escribe un título de al menos 2 caracteres para sugerir insumos.");
      return;
    }
    setSuggesting(true);
    try {
      const guestCount = Math.max(2, Math.min(40, Number(confirmedCount) || 11));
      const res = await onSuggestSupplies({
        title: title.trim(),
        category,
        guest_count: guestCount
      });
      if (!res || !Array.isArray(res.items)) {
        setSuggestError("No se pudieron obtener sugerencias en este momento.");
        return;
      }
      const mapped = res.items
        .filter((item) => item && item.name && String(item.name).trim())
        .map((item) => {
          const isNonEdible = Boolean(item.is_non_edible);
          return {
            name: String(item.name).trim(),
            qty_hint: String(item.qty_hint || "").trim(),
            target_qty: Math.max(1, Math.min(20, Number(item.target_qty) || 1)),
            is_non_edible: isNonEdible,
            estimated_cost_mxn: resolveEstimatedCost(item.estimated_cost_mxn, isNonEdible)
          };
        });
      if (!mapped.length) {
        setSuggestNote("No hubo insumos sugeridos para esta idea; puedes agregarlos manualmente.");
        return;
      }
      setSupplies((prev) => {
        const existingNonBlank = prev.filter((s) => s.name && s.name.trim());
        const existingKeys = new Set(existingNonBlank.map((s) => s.name.trim().toLowerCase()));
        const fresh = [];
        for (const m of mapped) {
          const key = m.name.trim().toLowerCase();
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          fresh.push(m);
        }
        return [...existingNonBlank, ...fresh];
      });
      if (res.reason) {
        setSuggestNote(res.reason);
      } else {
        setSuggestNote(`Sugerencias listas para ~${guestCount} personas.`);
      }
    } catch (err) {
      setSuggestError(err?.detail || "No se pudieron sugerir insumos.");
    } finally {
      setSuggesting(false);
    }
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (title.trim().length < 2) return;
    setSubmitting(true);
    try {
      const cleanSupplies = supplies
        .filter((s) => s.name && s.name.trim())
        .map((s) => {
          const isNonEdible = Boolean(s.is_non_edible);
          return {
            name: s.name.trim(),
            qty_hint: (s.qty_hint || "").trim(),
            target_qty: Math.max(1, Math.min(20, Number(s.target_qty) || 1)),
            is_non_edible: isNonEdible,
            estimated_cost_mxn: resolveEstimatedCost(s.estimated_cost_mxn, isNonEdible)
          };
        });
      const ok = await onSubmit({
        title: title.trim(),
        category,
        stage,
        approx_time: approxTime || "19:30",
        supplies: cleanSupplies
      });
      if (!ok) return;
      setTitle("");
      setSupplies([]);
      setSuggestError("");
      setSuggestNote("");
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="propose-modal-title"
      onClick={onClose}
    >
      <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={handleFormSubmit}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <span className="bento-eyebrow">Nueva propuesta</span>
            <h3 id="propose-modal-title" style={{ margin: "2px 0 0", fontSize: "1.15rem" }}>
              Proponer actividad
            </h3>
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
            onChange={(e) => {
              setTitle(e.target.value);
              if (suggestError && e.target.value.trim().length >= 2) {
                setSuggestError("");
              }
            }}
            minLength={2}
            maxLength={120}
            required
            autoFocus
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="propCategory">
            Categoría
          </label>
          <select id="propCategory" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="Comida y Bebida">Comida y Bebida</option>
            <option value="Dinámica y Juegos">Dinámica y Juegos</option>
          </select>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 124px", gap: 10 }}>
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

          <div className="field-group">
            <label className="field-label" htmlFor="propApproxTime">
              Hora aproximada
            </label>
            <input
              id="propApproxTime"
              type="time"
              className="input mono"
              value={approxTime}
              onChange={(e) => setApproxTime(e.target.value)}
            />
          </div>
        </div>

        {/* Submenú desplegable de insumos */}
        <details className="sub-disclosure">
          <summary>Agregar insumos (opcional &middot; {supplies.length})</summary>
          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={addEmptySupply}
              >
                <Plus size={14} /> Agregar elemento
              </button>
              {typeof onSuggestSupplies === "function" && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleSuggest}
                  disabled={suggesting}
                >
                  <Sparkles size={14} /> {suggesting ? "Sugiriendo..." : "Sugerir insumos"}
                </button>
              )}
            </div>

            {suggestError && <p className="field-error">{suggestError}</p>}
            {suggestNote && !suggestError && <p className="field-hint">{suggestNote}</p>}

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
                      gap: 8
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
                      <div className="field-group" style={{ flex: 1 }}>
                        <label className="field-label" htmlFor={`sup-name-${idx}`}>
                          Insumo
                        </label>
                        <input
                          id={`sup-name-${idx}`}
                          className="input"
                          placeholder="Ej. Totopos, Salsa verde..."
                          value={it.name}
                          onChange={(e) => updateSupply(idx, { name: e.target.value })}
                          maxLength={120}
                        />
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 36, height: 38, flexShrink: 0 }}
                        onClick={() => removeSupply(idx)}
                        title="Quitar insumo"
                        aria-label="Quitar insumo"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 92px", gap: 8 }}>
                      <div className="field-group">
                        <label className="field-label" htmlFor={`sup-qty-${idx}`}>
                          Cantidad
                        </label>
                        <input
                          id={`sup-qty-${idx}`}
                          className="input"
                          placeholder="Ej. 2 kg, 1 paquete..."
                          value={it.qty_hint}
                          onChange={(e) => updateSupply(idx, { qty_hint: e.target.value })}
                          maxLength={80}
                        />
                      </div>
                      <div className="field-group">
                        <label className="field-label" htmlFor={`sup-target-${idx}`}>
                          Personas
                        </label>
                        <input
                          id={`sup-target-${idx}`}
                          type="number"
                          min={1}
                          max={20}
                          className="input mono"
                          value={it.target_qty}
                          onChange={(e) => updateSupply(idx, { target_qty: Number(e.target.value) || 1 })}
                        />
                      </div>
                    </div>
                    <label
                      htmlFor={`sup-nonedible-${idx}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: "0.75rem",
                        color: "var(--ink-secondary)",
                        cursor: "pointer",
                        width: "fit-content"
                      }}
                    >
                      <input
                        id={`sup-nonedible-${idx}`}
                        type="checkbox"
                        checked={Boolean(it.is_non_edible)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateSupply(idx, {
                            is_non_edible: checked,
                            estimated_cost_mxn: checked
                              ? 0
                              : Number(it.estimated_cost_mxn) === 0
                              ? 150
                              : resolveEstimatedCost(it.estimated_cost_mxn, false)
                          });
                        }}
                      />
                      <span>Equipo sin costo ($0)</span>
                    </label>
                  </div>
                ))}
              </div>
            )}
          </div>
        </details>

        <p className="helper-text">
          Tu propuesta inicia en votación y recibe tu voto a favor automáticamente. Con 5 votos netos se confirma.
        </p>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting || title.trim().length < 2}>
            {submitting ? "Guardando..." : "Publicar propuesta"}
          </button>
        </div>
      </form>
    </div>
  );
}
