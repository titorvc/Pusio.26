import React, { useState, useEffect, useRef } from "react";
import { X, Shuffle } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import {
  STUDIO_CATEGORIES,
  STUDIO_SHAPES,
  EDITORIAL_SWATCHES,
  normalizeRobotConfig,
  randomRobotConfig
} from "../lib/bottts";
import RobotAvatar from "./RobotAvatar";

export default function RobotStudioModal({
  open,
  mode = "avatar", // 'avatar' | 'contest'
  initialConfig,
  initialName = "",
  seed = "pusio",
  onClose,
  onSave
}) {
  const [activeCat, setActiveCat] = useState("face");
  const [colorSlot, setColorSlot] = useState("pri"); // 'pri' | 'sec'
  const [draft, setDraft] = useState(() => normalizeRobotConfig(initialConfig, seed));
  const [designName, setDesignName] = useState(initialName || "");
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(normalizeRobotConfig(initialConfig, seed));
      setDesignName(initialName || "");
      setActiveCat("face");
      setColorSlot("pri");
    }
    wasOpenRef.current = open;
  }, [open, initialConfig, initialName, seed]);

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

  const catMeta = STUDIO_CATEGORIES.find((c) => c.key === activeCat) || STUDIO_CATEGORIES[0];
  const currentPart = draft[activeCat];
  const shapes = STUDIO_SHAPES[activeCat] || [];
  const activeHex = currentPart[colorSlot] || "#0EA5E9";

  function setShape(shapeId) {
    setDraft((prev) => ({ ...prev, [activeCat]: { ...prev[activeCat], shape: shapeId } }));
  }

  function setColor(hex) {
    setDraft((prev) => ({ ...prev, [activeCat]: { ...prev[activeCat], [colorSlot]: hex } }));
  }

  async function handleSave() {
    if (mode === "contest" && designName.trim().length < 2) return;
    setSaving(true);
    try {
      const ok = await onSave({ config: draft, name: designName.trim() });
      if (!ok) return;
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="robot-studio-title" onClick={onClose}>
      <div className="studio-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <span className="bento-eyebrow">Robot Studio Navideño &middot; 7 categorías</span>
            <h3 id="robot-studio-title" style={{ margin: "2px 0 0", fontSize: "1.18rem", overflowWrap: "anywhere" }}>
              {mode === "contest" ? "Diseñar mi Pus.io para el concurso" : "Personalizar mi avatar"}
            </h3>
            <p className="helper-text" style={{ marginTop: 4 }}>
              Personaliza las 7 partes de tu robot y combina colores primarios y secundarios.
            </p>
          </div>
          <button type="button" className="icon-btn" style={{ flexShrink: 0 }} onClick={onClose} aria-label="Cerrar Studio">
            <X size={16} />
          </button>
        </div>

        <div className="studio-split">
          <div className="studio-preview-col">
            <div className="studio-preview-avatar">
              <RobotAvatar config={draft} seed={seed} size={212} />
            </div>
            <button
              type="button"
              className="btn"
              style={{ width: "100%", fontSize: "0.8rem" }}
              onClick={() => setDraft(randomRobotConfig())}
            >
              <Shuffle size={14} /> Combinación aleatoria
            </button>
            {mode === "contest" && (
              <div className="field-group" style={{ width: "100%" }}>
                <label className="field-label" htmlFor="contestBotName">
                  Nombre de tu Pus.io
                </label>
                <input
                  id="contestBotName"
                  className="input"
                  placeholder="Ej. Pus.io Santa Playero"
                  value={designName}
                  onChange={(e) => setDesignName(e.target.value)}
                  minLength={2}
                  maxLength={60}
                  required
                  aria-invalid={designName.length > 0 && designName.trim().length < 2}
                  aria-describedby="contestBotNameHint"
                />
                {designName.trim().length < 2 ? (
                  <p
                    id="contestBotNameHint"
                    className={designName.length > 0 ? "field-error" : "field-hint"}
                  >
                    Escribe un nombre de al menos 2 caracteres para poder postularlo.
                  </p>
                ) : (
                  <p id="contestBotNameHint" className="field-hint">
                    Listo para postular ({designName.trim().length}/60).
                  </p>
                )}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
            {/* 7 categorías */}
            <div className="pill-bar">
              {STUDIO_CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  className={`filter-chip ${activeCat === cat.key ? "is-active" : ""}`}
                  onClick={() => {
                    setActiveCat(cat.key);
                    setColorSlot("pri");
                  }}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Formas de la categoría activa (incluye Ninguno en opcionales) */}
            <div>
              <span className="bento-eyebrow" style={{ display: "block", marginBottom: 8 }}>
                Diseño de {catMeta.label} ({shapes.length})
              </span>
              <div className="studio-shapes-grid">
                {shapes.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    className={`shape-btn ${currentPart.shape === sh.id ? "is-active" : ""}`}
                    onClick={() => setShape(sh.id)}
                  >
                    {sh.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color Primario (+ Secundario solo en categorías que lo usan, omitido en Cabeza) */}
            {currentPart.shape !== "none" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
                  <span className="bento-eyebrow">Color de {catMeta.label}</span>
                  {catMeta.hasSec !== false && (
                    <div className="segmented" style={{ padding: 2 }}>
                      <button
                        type="button"
                        className={`segmented-btn ${colorSlot === "pri" ? "is-active" : ""}`}
                        style={{ padding: "4px 10px", fontSize: "0.74rem", display: "inline-flex", alignItems: "center", gap: 6 }}
                        onClick={() => setColorSlot("pri")}
                      >
                        <span style={{ width: 10, height: 10, borderRadius: 99, background: currentPart.pri, border: "1px solid var(--border-strong)" }} />
                        {catMeta.priLabel}
                      </button>
                      <button
                        type="button"
                        className={`segmented-btn ${colorSlot === "sec" ? "is-active" : ""}`}
                        style={{ padding: "4px 10px", fontSize: "0.74rem", display: "inline-flex", alignItems: "center", gap: 6 }}
                        onClick={() => setColorSlot("sec")}
                      >
                        <span style={{ width: 10, height: 10, borderRadius: 99, background: currentPart.sec, border: "1px solid var(--border-strong)" }} />
                        {catMeta.secLabel}
                      </button>
                    </div>
                  )}
                </div>

                <div className="swatch-grid">
                  {EDITORIAL_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`swatch-btn ${activeHex.toLowerCase() === hex.toLowerCase() ? "is-active" : ""}`}
                      style={{ background: hex }}
                      onClick={() => setColor(hex)}
                      title={hex}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                  <label
                    className="btn"
                    style={{ padding: "4px 10px", fontSize: "0.74rem", gap: 6 }}
                    title="Color personalizado"
                  >
                    <span>Personalizado</span>
                    <input
                      type="color"
                      value={activeHex}
                      onChange={(e) => setColor(e.target.value)}
                      style={{ width: 18, height: 18, border: "none", padding: 0, background: "transparent", cursor: "pointer" }}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving || (mode === "contest" && designName.trim().length < 2)}
          >
            {saving ? "Guardando..." : mode === "contest" ? "Postular mi Pus.io" : "Guardar avatar"}
          </button>
        </div>
      </div>
    </div>
  );
}
