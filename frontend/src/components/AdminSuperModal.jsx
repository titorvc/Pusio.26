import React, { useMemo, useState, useEffect } from "react";
import {
  X,
  ShoppingCart,
  Sliders,
  Radio,
  Copy,
  Check,
  Plus,
  Lock,
  Unlock,
  Clock,
  AlertTriangle
} from "lucide-react";
import {
  buildSupermarketGroups,
  buildSupermarketPlainText,
  buildWhatsAppGroupMessage
} from "../lib/countdown";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

function isoToLocalInput(iso) {
  if (!iso) return "";
  // Extraer YYYY-MM-DDTHH:MM manteniendo la hora local escrita en el ISO (-06:00)
  const m = String(iso).match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  return m ? m[1] : "";
}

function localInputToMeridaIso(val) {
  if (!val) return "";
  return `${val}:00-06:00`;
}

export default function AdminSuperModal({
  open,
  bootstrap,
  onClose,
  onUpdateEventConfig,
  onAddSuperSupply,
  onSetActivityStatus
}) {
  const [tab, setTab] = useState("super"); // 'super' | 'control' | 'radar'
  const [copiedKey, setCopiedKey] = useState("");
  const [newItemName, setNewItemName] = useState("");
  const [newItemQty, setNewItemQty] = useState("");
  const [addingItem, setAddingItem] = useState(false);

  const eventConfig = bootstrap?.event_config || {};
  const [deadlineInput, setDeadlineInput] = useState(() =>
    isoToLocalInput(eventConfig.voting_deadline_iso || "2026-12-17T23:59:59-06:00")
  );
  const [eventStartInput, setEventStartInput] = useState(() =>
    isoToLocalInput(eventConfig.event_start_iso || "2026-12-19T10:00:00-06:00")
  );
  const [savingConfig, setSavingConfig] = useState(false);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setDeadlineInput(isoToLocalInput(eventConfig.voting_deadline_iso || "2026-12-17T23:59:59-06:00"));
    setEventStartInput(isoToLocalInput(eventConfig.event_start_iso || "2026-12-19T10:00:00-06:00"));
  }, [open, eventConfig.voting_deadline_iso, eventConfig.event_start_iso]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const superGroups = useMemo(() => buildSupermarketGroups(bootstrap), [bootstrap]);
  const checkedSet = useMemo(
    () => new Set((eventConfig.super_checked_ids || []).map((id) => Number(id))),
    [eventConfig.super_checked_ids]
  );

  const totalSuperItems = useMemo(
    () => superGroups.reduce((acc, g) => acc + g.items.length, 0),
    [superGroups]
  );
  const checkedCount = useMemo(
    () =>
      superGroups.reduce(
        (acc, g) => acc + g.items.filter((it) => checkedSet.has(it.id)).length,
        0
      ),
    [superGroups, checkedSet]
  );

  // Radar de pendientes
  const users = bootstrap?.users || [];
  const activities = (bootstrap?.activities || []).filter((a) => a.decision_status !== "cancelled");
  const cars = bootstrap?.cars || [];

  const activeUsers = useMemo(() => users.filter((u) => u.attendance !== "declined"), [users]);
  const missingVoters = useMemo(
    () =>
      activeUsers.filter((u) => {
        const em = (u.email || "").toLowerCase();
        return !activities.some(
          (a) => (a.votes || []).includes(em) || (a.downvotes || []).includes(em)
        );
      }),
    [activeUsers, activities]
  );
  const missingTransport = useMemo(() => {
    const assigned = new Set();
    cars.forEach((c) => {
      assigned.add((c.driver_email || "").toLowerCase());
      (c.passengers || []).forEach((p) => assigned.add((p.email || "").toLowerCase()));
    });
    return activeUsers.filter((u) => {
      const em = (u.email || "").toLowerCase();
      return !assigned.has(em) && u.robot_config?._meta?.transport_mode !== "own";
    });
  }, [activeUsers, cars]);
  const missingResponsible = useMemo(
    () => activities.filter((a) => !a.responsible_email),
    [activities]
  );

  if (!open) return null;

  const copyText = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2000);
    } catch {
      // Fallback textarea
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2000);
    }
  };

  const handleToggleCartItem = (supplyId) => {
    const next = new Set(checkedSet);
    if (next.has(supplyId)) next.delete(supplyId);
    else next.add(supplyId);
    onUpdateEventConfig({ super_checked_ids: Array.from(next) });
  };

  const handleAddSuperItem = async (e) => {
    e.preventDefault();
    if (!newItemName.trim() || addingItem) return;
    setAddingItem(true);
    try {
      await onAddSuperSupply({
        name: newItemName.trim(),
        qty_hint: newItemQty.trim(),
        target_qty: 1,
        is_non_edible: false,
        estimated_cost_mxn: 150
      });
      setNewItemName("");
      setNewItemQty("");
    } finally {
      setAddingItem(false);
    }
  };

  const handleOverrideChange = async (mode) => {
    setSavingConfig(true);
    try {
      await onUpdateEventConfig({ voting_override: mode });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveDates = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const payload = {};
      if (deadlineInput) payload.voting_deadline_iso = localInputToMeridaIso(deadlineInput);
      if (eventStartInput) payload.event_start_iso = localInputToMeridaIso(eventStartInput);
      await onUpdateEventConfig(payload);
    } finally {
      setSavingConfig(false);
    }
  };

  const whatsAppMsg = buildWhatsAppGroupMessage();

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Panel Admin y Lista del Súper" onClick={onClose}>
      <div className="modal-panel admin-super-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="bento-eyebrow">Organizador · Viernes de Súper</span>
            <h2 style={{ margin: "2px 0 0", fontSize: "1.15rem" }}>Admin / Lista del Súper</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar panel">
            <X size={18} />
          </button>
        </div>

        <div className="admin-tab-strip" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "super"}
            className={`admin-tab-btn ${tab === "super" ? "is-active" : ""}`}
            onClick={() => setTab("super")}
          >
            <ShoppingCart size={14} />
            <span>Súper ({checkedCount}/{totalSuperItems})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "control"}
            className={`admin-tab-btn ${tab === "control" ? "is-active" : ""}`}
            onClick={() => setTab("control")}
          >
            <Sliders size={14} />
            <span>Control & WA</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "radar"}
            className={`admin-tab-btn ${tab === "radar" ? "is-active" : ""}`}
            onClick={() => setTab("radar")}
          >
            <Radio size={14} />
            <span>Radar</span>
          </button>
        </div>

        <div className="admin-modal-body">
          {tab === "super" && (
            <div className="super-checklist-wrap">
              <div className="super-toolbar">
                <span className="mono" style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                  {totalSuperItems - checkedCount} pendientes de comprar
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => copyText(buildSupermarketPlainText(superGroups, checkedSet), "super")}
                >
                  {copiedKey === "super" ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedKey === "super" ? "¡Copiada!" : "Copiar lista"}</span>
                </button>
              </div>

              <form className="super-add-form" onSubmit={handleAddSuperItem}>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Agregar algo al súper (ej. Hielo, Servilletas...)"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  maxLength={100}
                />
                <input
                  type="text"
                  className="input-field super-qty-input"
                  placeholder="Cant."
                  value={newItemQty}
                  onChange={(e) => setNewItemQty(e.target.value)}
                  maxLength={40}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!newItemName.trim() || addingItem}>
                  <Plus size={14} />
                </button>
              </form>

              {superGroups.map((g) => (
                <div key={g.category} className="super-cat-block">
                  <h4 className="super-cat-heading">{g.category}</h4>
                  <div className="super-items-list">
                    {g.items.map((it) => {
                      const inCart = checkedSet.has(it.id);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          className={`super-check-row ${inCart ? "is-checked" : ""}`}
                          onClick={() => handleToggleCartItem(it.id)}
                        >
                          <span className={`super-checkbox ${inCart ? "is-checked" : ""}`}>
                            {inCart && <Check size={13} />}
                          </span>
                          <span className="super-item-info">
                            <strong>{it.name}</strong>
                            <span className="super-item-meta">
                              {it.qty_hint ? `${it.qty_hint} · ` : ""}
                              {it.sourceTitle}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "control" && (
            <div className="admin-control-wrap">
              <div className="control-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong>Estado de votaciones</strong>
                  <span className={`status-chip ${eventConfig.is_voting_open !== false ? "is-ok" : "is-pending"}`}>
                    {eventConfig.is_voting_open !== false ? "Abiertas" : "Cerradas"}
                  </span>
                </div>
                <div className="override-btn-row">
                  <button
                    type="button"
                    className={`btn btn-sm ${eventConfig.voting_override === "auto" ? "btn-primary" : ""}`}
                    disabled={savingConfig}
                    onClick={() => handleOverrideChange("auto")}
                  >
                    <Clock size={13} /> Automático
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${eventConfig.voting_override === "open" ? "btn-primary" : ""}`}
                    disabled={savingConfig}
                    onClick={() => handleOverrideChange("open")}
                  >
                    <Unlock size={13} /> Abrir
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${eventConfig.voting_override === "closed" ? "btn-primary" : ""}`}
                    disabled={savingConfig}
                    onClick={() => handleOverrideChange("closed")}
                  >
                    <Lock size={13} /> Cerrar ya
                  </button>
                </div>

                <form className="dates-form" onSubmit={handleSaveDates}>
                  <label className="field-label">
                    Cierre de votaciones (Hora Mérida)
                    <input
                      type="datetime-local"
                      className="input-field"
                      value={deadlineInput}
                      onChange={(e) => setDeadlineInput(e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    Inicio de la Posada (Hora Mérida)
                    <input
                      type="datetime-local"
                      className="input-field"
                      value={eventStartInput}
                      onChange={(e) => setEventStartInput(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingConfig}>
                    {savingConfig ? "Guardando..." : "Guardar horarios"}
                  </button>
                </form>
              </div>

              <div className="control-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong>Mensaje para el grupo (WhatsApp)</strong>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => copyText(whatsAppMsg, "wa")}
                  >
                    {copiedKey === "wa" ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedKey === "wa" ? "¡Copiado!" : "Copiar mensaje"}</span>
                  </button>
                </div>
                <pre className="wa-preview-box">{whatsAppMsg}</pre>
              </div>
            </div>
          )}

          {tab === "radar" && (
            <div className="admin-radar-wrap">
              <div className="control-card">
                <strong>Faltan de votar ({missingVoters.length})</strong>
                <div className="unassigned-names" style={{ marginTop: 8 }}>
                  {missingVoters.length > 0 ? (
                    missingVoters.map((u) => <span key={u.email} className="unassigned-pill">{u.name}</span>)
                  ) : (
                    <span className="helper-text">¡Todos ya votaron!</span>
                  )}
                </div>
              </div>

              <div className="control-card">
                <strong>Faltan de definir transporte ({missingTransport.length})</strong>
                <div className="unassigned-names" style={{ marginTop: 8 }}>
                  {missingTransport.length > 0 ? (
                    missingTransport.map((u) => <span key={u.email} className="unassigned-pill">{u.name}</span>)
                  ) : (
                    <span className="helper-text">¡Todos ya tienen transporte!</span>
                  )}
                </div>
              </div>

              <div className="control-card">
                <strong>
                  <AlertTriangle size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                  Actividades sin responsable ({missingResponsible.length})
                </strong>
                <div className="final-plan-list" style={{ marginTop: 8 }}>
                  {missingResponsible.length > 0 ? (
                    missingResponsible.map((a) => (
                      <div key={a.id} className="final-plan-row">
                        <span>{a.title}</span>
                        <div style={{ display: "flex", gap: 6 }}>
                          {a.decision_status !== "confirmed" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onSetActivityStatus(a.id, "confirmed")}
                            >
                              Aprobar
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onSetActivityStatus(a.id, "cancelled")}
                          >
                            Descartar
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <span className="helper-text">¡Todas las actividades tienen responsable!</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
