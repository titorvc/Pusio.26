import React, { useState, useMemo, useEffect } from "react";
import { CarFront, MapPin, Copy, Check, Trash2, Plus, X, ArrowRight } from "lucide-react";
import ConfirmModal from "./ConfirmModal";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

function chromaticTierFromPct(pct) {
  if (pct <= 0) return "stone";
  if (pct < 25) return "green";
  if (pct < 50) return "mandarin";
  if (pct < 75) return "indigo";
  if (pct < 100) return "gold";
  return "ruby";
}

function ExpenseModal({ open, onClose, onSubmit }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [expType, setExpType] = useState("community");
  const [category, setCategory] = useState("food");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    const amt = Number(amount);
    if (!title.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setBusy(true);
    try {
      const ok = await onSubmit({
        title: title.trim(),
        amount_mxn: amt,
        expense_type: expType,
        category,
        notes: notes.trim()
      });
      if (!ok) return;
      setTitle("");
      setAmount("");
      setNotes("");
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <form className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <span className="bento-eyebrow">Nuevo registro</span>
            <h3 style={{ margin: "2px 0 0", fontSize: "1.12rem" }}>Registrar gasto</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="field-group">
          <label className="field-label">Concepto</label>
          <input
            className="input"
            placeholder="Ej. Carne asada, hielo, refrescos..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            minLength={2}
            maxLength={100}
            required
            autoFocus
          />
        </div>

        <div className="bento-grid bento-grid-2" style={{ gap: 10 }}>
          <div className="field-group">
            <label className="field-label">Monto ($ MXN)</label>
            <input
              type="number"
              min={1}
              max={100000}
              step="1"
              className="input mono"
              placeholder="350"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label">Tipo</label>
            <select className="select" value={expType} onChange={(e) => setExpType(e.target.value)}>
              <option value="community">Comunitario (divide cuota)</option>
              <option value="personal">Personal</option>
            </select>
          </div>
        </div>

        <div className="bento-grid bento-grid-2" style={{ gap: 10 }}>
          <div className="field-group">
            <label className="field-label">Categoría</label>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="food">Comida</option>
              <option value="drinks">Bebidas</option>
              <option value="basics">Básicos</option>
              <option value="fun">Ambiente</option>
            </select>
          </div>
          <div className="field-group">
            <label className="field-label">Nota (opcional)</label>
            <input
              className="input"
              placeholder="Ej. Costco"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={100}
            />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Guardando..." : "Guardar gasto"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function LogisticsView({
  bootstrap,
  onUpsertCar,
  onToggleCarPassenger,
  onCreateExpense,
  onDeleteExpense,
  onRestrictedAttempt,
  onCopySuccess
}) {
  const [mobileSub, setMobileSub] = useState("cars"); // 'cars' | 'expenses'
  const [carModel, setCarModel] = useState("");
  const [carSeats, setCarSeats] = useState(4);
  const [carZone, setCarZone] = useState("Mérida");
  const [carTime, setCarTime] = useState("10:30");
  const [carNotes, setCarNotes] = useState("");
  const [savingCar, setSavingCar] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmExpense, setConfirmExpense] = useState(null);

  const me = bootstrap.me;
  const myEmail = (me?.email || "").toLowerCase();
  const isAdmin = me?.role === "admin";
  const isRestricted = me?.role === "restricted_voter";

  const cars = bootstrap.cars || [];
  const myCar = useMemo(
    () => cars.find((c) => (c.driver_email || "").toLowerCase() === myEmail) || null,
    [cars, myEmail]
  );

  useEffect(() => {
    if (!myCar) return;
    setCarModel(myCar.vehicle_name || "");
    setCarSeats(Number(myCar.seats) || 4);
    setCarZone(myCar.departure_zone || "Mérida");
    setCarTime(/^\d{2}:\d{2}$/.test(myCar.departure_time || "") ? myCar.departure_time : "10:30");
    setCarNotes(myCar.notes || "");
  }, [myCar]);

  const expenses = bootstrap.expenses || [];
  const settlement = bootstrap.settlement || {
    active_count: 12,
    total_community_real_mxn: 0,
    real_per_person_mxn: 0,
    estimated_total_mxn: 0,
    estimated_per_person_mxn: 0,
    balances: [],
    transfers: []
  };

  const myBalance = useMemo(() => {
    const found = (settlement.balances || []).find((b) => (b.email || "").toLowerCase() === myEmail);
    return found || { paid_mxn: 0, fair_share_mxn: 0, net_balance_mxn: 0, equity_pct: 0, chromatic_tier: "stone" };
  }, [settlement.balances, myEmail]);

  const seatStats = useMemo(() => {
    const totalSeats = cars.reduce((acc, c) => acc + (Number(c.seats) || 0), 0);
    const takenSeats = cars.reduce((acc, c) => acc + (c.passengers || []).length, 0);
    const pct = totalSeats > 0 ? Math.min(100, Math.round((takenSeats / totalSeats) * 100)) : 0;
    return { totalSeats, takenSeats, pct, tier: chromaticTierFromPct(pct) };
  }, [cars]);

  const userByEmail = useMemo(() => {
    const m = new Map();
    (bootstrap.users || []).forEach((u) => m.set((u.email || "").toLowerCase(), u.name));
    return m;
  }, [bootstrap.users]);

  async function handleCarSubmit(e) {
    e.preventDefault();
    if (savingCar) return;
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    setSavingCar(true);
    try {
      await onUpsertCar({
        seats: Number(carSeats) || 4,
        vehicle_name: carModel.trim() || myCar?.vehicle_name || "Auto",
        departure_zone: carZone.trim() || myCar?.departure_zone || "Por confirmar",
        departure_time: carTime.trim() || myCar?.departure_time || "Por confirmar",
        notes: carNotes.trim()
      });
    } finally {
      setSavingCar(false);
    }
  }

  async function handleCopySettlement() {
    const lines = [
      "Pusio.26 · Liquidación Splitwise",
      `Total comunitario: $${Math.round(settlement.total_community_real_mxn)} MXN ($${Math.round(settlement.real_per_person_mxn)} c/u)`,
      ""
    ];
    if (!settlement.transfers.length) {
      lines.push("Sin transferencias pendientes.");
    } else {
      settlement.transfers.forEach((t) => {
        lines.push(`• ${t.from_name} → ${t.to_name}: $${Math.round(t.amount_mxn)} MXN`);
      });
    }
    const text = lines.join("\n");
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      }
    } catch {
      ok = false;
    }
    if (ok) {
      setCopied(true);
      if (onCopySuccess) onCopySuccess("Liquidación copiada al portapapeles");
      setTimeout(() => setCopied(false), 2000);
    } else if (onCopySuccess) {
      onCopySuccess("No se pudo copiar automáticamente en este navegador.");
    }
  }

  const netAmt = Math.round(myBalance.net_balance_mxn || 0);
  const balanceHeadline =
    netAmt > 0 ? `Te deben $${netAmt}` : netAmt < 0 ? `Debes $${Math.abs(netAmt)}` : "Al corriente";
  const balanceColor =
    netAmt > 0 ? "var(--prog-green)" : netAmt < 0 ? "var(--prog-ruby)" : "var(--ink)";

  return (
    <section>
      <div className="view-header-row">
        <div className="segmented" role="tablist" aria-label="Subvistas de Logística">
          <button
            type="button"
            className={`segmented-btn ${mobileSub === "cars" ? "is-active" : ""}`}
            onClick={() => setMobileSub("cars")}
          >
            Coches
          </button>
          <button
            type="button"
            className={`segmented-btn ${mobileSub === "expenses" ? "is-active" : ""}`}
            onClick={() => setMobileSub("expenses")}
          >
            Gastos
          </button>
        </div>

        {mobileSub === "cars" ? (
          <div style={{ display: "flex", gap: 6 }}>
            <a
              href="https://www.google.com/maps/dir/?api=1&destination=21.2694,-89.7442&travelmode=driving"
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
              style={{ padding: "7px 12px", fontSize: "0.78rem", textDecoration: "none" }}
            >
              <MapPin size={14} /> Maps
            </a>
            <a
              href="https://waze.com/ul?ll=21.2694,-89.7442&navigate=yes"
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
              style={{ padding: "7px 12px", fontSize: "0.78rem", textDecoration: "none" }}
            >
              Waze
            </a>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => (isRestricted ? onRestrictedAttempt() : setExpenseModalOpen(true))}
          >
            <Plus size={15} /> Registrar gasto
          </button>
        )}
      </div>

      {mobileSub === "cars" ? (
        <div className="bento-grid" style={{ gap: 16 }}>
          {/* Barra compacta de ocupación */}
          <div className="bento-card" style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.8rem", color: "var(--ink-secondary)", marginBottom: 8 }}>
              <span className="bento-eyebrow">Caravana Mérida &rarr; Chelem &middot; Ocupación de asientos</span>
              <span className="mono" style={{ fontWeight: 700, color: "var(--ink)" }}>
                {seatStats.takenSeats}/{seatStats.totalSeats}
              </span>
            </div>
            <div className="chromatic-track">
              <div className={`chromatic-fill tier-${seatStats.tier}`} style={{ width: `${seatStats.pct}%` }} />
            </div>
          </div>

          {/* Grid simétrico 2x2 de coches */}
          {cars.length === 0 ? (
            <div className="bento-card" style={{ color: "var(--ink-muted)", fontSize: "0.86rem" }}>
              Aún no hay coches registrados.
            </div>
          ) : (
            <div className="bento-grid bento-grid-2" style={{ alignItems: "stretch" }}>
              {cars.map((car) => {
                const passengers = car.passengers || [];
                const isDriver = (car.driver_email || "").toLowerCase() === myEmail;
                const isPassenger = passengers.some((p) => (p.email || "").toLowerCase() === myEmail);
                const freeSeats = Math.max(0, (car.seats || 0) - passengers.length);
                const carPct = car.seats > 0 ? Math.min(100, Math.round((passengers.length / car.seats) * 100)) : 0;
                const carTier = chromaticTierFromPct(carPct);

                return (
                  <article key={car.id} className="bento-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12, padding: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 9, minWidth: 0 }}>
                        <CarFront size={16} style={{ marginTop: 2, flexShrink: 0 }} />
                        <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>
                            {car.driver_name} &middot;{" "}
                            <span style={{ fontWeight: 500, color: "var(--ink-secondary)" }}>{car.vehicle_name || "Auto"}</span>
                          </div>
                          <div style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                            Salida: <strong>{car.departure_zone || "Por confirmar"}</strong> &middot; Hora:{" "}
                            <span className="mono">{car.departure_time || "Por confirmar"}</span>
                          </div>
                          <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                            <span className="mono">{passengers.length}</span> ocupados &middot;{" "}
                            <span className="mono">{freeSeats}</span> libres
                          </div>
                        </div>
                      </div>

                      {!isDriver && (
                        <button
                          type="button"
                          className={`btn ${isPassenger ? "btn-accent" : ""}`}
                          style={{ padding: "6px 12px", fontSize: "0.78rem", flexShrink: 0 }}
                          disabled={!isPassenger && freeSeats === 0}
                          onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleCarPassenger(car.id))}
                        >
                          {isPassenger ? "Bajarme" : freeSeats === 0 ? "Lleno" : "Subirme"}
                        </button>
                      )}
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div className="chromatic-track">
                        <div className={`chromatic-fill tier-${carTier}`} style={{ width: `${carPct}%` }} />
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minHeight: 26 }}>
                        {passengers.length > 0 ? (
                          passengers.map((p) => (
                            <span key={p.email} className="filter-chip" style={{ cursor: "default", fontSize: "0.73rem" }}>
                              {p.name}
                            </span>
                          ))
                        ) : (
                          <span style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>Sin pasajeros asignados aún</span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <details className="sub-disclosure">
            <summary>Ofrecer o actualizar mi coche</summary>
            <form onSubmit={handleCarSubmit} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 100px", gap: 8 }}>
                <input
                  className="input"
                  placeholder="Vehículo (ej. Civic, Dayana, Kwid...)"
                  value={carModel}
                  onChange={(e) => setCarModel(e.target.value)}
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  className="input mono"
                  value={carSeats}
                  onChange={(e) => setCarSeats(Number(e.target.value))}
                  title="Asientos para pasajeros"
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 120px", gap: 8 }}>
                <input
                  className="input"
                  placeholder="Zona de salida (ej. Altabrisa, Caucel...)"
                  value={carZone}
                  onChange={(e) => setCarZone(e.target.value)}
                />
                <input
                  type="time"
                  className="input mono"
                  value={carTime}
                  onChange={(e) => setCarTime(e.target.value)}
                  title="Hora de salida"
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 2 }}>
                <span style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
                  Conductor VIP: exento de gasolina del trayecto y voto de oro en desempates.
                </span>
                <button type="submit" className="btn btn-primary" disabled={savingCar}>
                  {savingCar ? "Guardando..." : "Guardar mi coche"}
                </button>
              </div>
            </form>
          </details>
        </div>
      ) : (
        /* GASTOS: 2 columnas simétricas de igual altura */
        <div className="logistics-grid">
          {/* Columna izquierda: Balance personal + Quién le paga a quién */}
          <div className="bento-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ padding: 18, borderRadius: 13, background: "var(--bg-subtle)", border: "1px solid var(--border)" }}>
              <span className="bento-eyebrow">Tu balance actual</span>
              <div className="bento-kpi mono" style={{ marginTop: 4, color: balanceColor }}>
                {balanceHeadline}
              </div>
              {(myBalance.claimed_estimated_mxn || 0) > 0 && (
                <div style={{ fontSize: "0.78rem", color: "var(--ink-secondary)", marginTop: 4 }}>
                  Tus aportes aproximados:{" "}
                  <strong className="mono">~${Math.round(myBalance.claimed_estimated_mxn)} MXN</strong>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--ink-muted)", display: "block" }}>Estimado / persona</span>
                  <strong className="mono" style={{ fontSize: "1.05rem" }}>
                    ${Math.round(settlement.estimated_per_person_mxn)} MXN
                  </strong>
                </div>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--ink-muted)", display: "block" }}>Real / persona</span>
                  <strong className="mono" style={{ fontSize: "1.05rem" }}>
                    ${Math.round(settlement.real_per_person_mxn)} MXN
                  </strong>
                </div>
              </div>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span className="bento-eyebrow">Quién le paga a quién</span>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "5px 10px", fontSize: "0.75rem" }}
                  onClick={handleCopySettlement}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? "Copiado" : "Copiar"}
                </button>
              </div>
              {settlement.transfers.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                  Todas las cuentas están en ceros por ahora.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {settlement.transfers.map((t, idx) => (
                    <div key={idx} className="supply-row supply-row-wrap" style={{ padding: "10px 12px" }}>
                      <span style={{ fontSize: "0.84rem", display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: 6, minWidth: 0, flex: "1 1 150px" }}>
                        <strong>{t.from_name}</strong>
                        <ArrowRight size={13} style={{ color: "var(--ink-muted)", flexShrink: 0 }} />
                        <strong>{t.to_name}</strong>
                      </span>
                      <span className="mono" style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--accent)", flexShrink: 0 }}>
                        ${Math.round(t.amount_mxn)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Columna derecha: Desgloses + Historial */}
          <div className="bento-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span className="bento-eyebrow">Detalle del presupuesto</span>

            <details className="sub-disclosure" open>
              <summary>
                Qué se aproxima llevar ({(settlement.estimated_items || []).length} artículos &middot; ~${Math.round(settlement.estimated_total_mxn || 0)} MXN)
              </summary>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10, maxHeight: 240, overflowY: "auto" }}>
                {(settlement.estimated_items || []).length === 0 ? (
                  <span style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                    Sin insumos estimados todavía.
                  </span>
                ) : (
                  (settlement.estimated_items || []).map((it) => {
                    const isMine = (it.claimer_emails || []).includes(myEmail);
                    return (
                      <div
                        key={it.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                          fontSize: "0.8rem",
                          padding: "5px 0",
                          borderBottom: "1px solid var(--border)"
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: isMine ? 600 : 500, color: "var(--ink)" }}>{it.name}</div>
                          <div style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                            {it.source_label} &middot;{" "}
                            {it.claimers && it.claimers.length > 0
                              ? `Lleva: ${it.claimers.join(", ")}`
                              : "Sin asignar"}
                          </div>
                        </div>
                        <span className="mono" style={{ fontWeight: 600, flexShrink: 0 }}>
                          ~${Math.round(it.estimated_cost_mxn)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </details>

            <details className="sub-disclosure">
              <summary>Desglose por persona ({(settlement.balances || []).length})</summary>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
                {(settlement.balances || []).map((b) => (
                  <div key={b.email} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "4px 10px", fontSize: "0.8rem", padding: "4px 0", borderBottom: "1px solid var(--border)" }}>
                    <span style={{ minWidth: 0 }}>{b.name}</span>
                    <span className="mono" style={{ flexShrink: 0 }}>
                      {b.paid_mxn > 0
                        ? `Pagó $${Math.round(b.paid_mxn)} (${b.net_balance_mxn >= 0 ? "+" : ""}$${Math.round(b.net_balance_mxn)})`
                        : (b.claimed_estimated_mxn || 0) > 0
                        ? `Aprox. $${Math.round(b.claimed_estimated_mxn)}`
                        : "Sin aportes aún"}
                    </span>
                  </div>
                ))}
              </div>
            </details>

            {expenses.length > 0 && (
              <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
                <span className="bento-eyebrow">Historial ({expenses.length})</span>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                  {expenses.map((exp) => {
                    const canDel = isAdmin || (!isRestricted && (exp.paid_by_email || "").toLowerCase() === myEmail);
                    return (
                      <div key={exp.id} className="supply-row" style={{ padding: "9px 12px" }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: "0.85rem", fontWeight: 600 }}>{exp.title}</div>
                          <div style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
                            Pagó {userByEmail.get((exp.paid_by_email || "").toLowerCase()) || exp.paid_by_email} &middot;{" "}
                            {exp.expense_type === "personal" ? "Personal" : "Comunitario"}
                            {exp.notes ? ` · ${exp.notes}` : ""}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                          <span className="mono" style={{ fontWeight: 600, fontSize: "0.85rem" }}>
                            ${Math.round(exp.amount_mxn)}
                          </span>
                          {canDel && (
                            <button
                              type="button"
                              className="icon-btn icon-btn-compact"
                              onClick={() => setConfirmExpense(exp)}
                              aria-label="Eliminar gasto"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        onSubmit={onCreateExpense}
      />

      <ConfirmModal
        open={Boolean(confirmExpense)}
        title="Eliminar gasto"
        message={`¿Eliminar "${confirmExpense?.title}" ($${Math.round(confirmExpense?.amount_mxn || 0)} MXN)?`}
        detail="Esto recalculará las cuentas de Splitwise para todos."
        confirmLabel="Sí, eliminar"
        onConfirm={() => {
          const id = confirmExpense.id;
          setConfirmExpense(null);
          onDeleteExpense(id);
        }}
        onCancel={() => setConfirmExpense(null)}
      />
    </section>
  );
}
