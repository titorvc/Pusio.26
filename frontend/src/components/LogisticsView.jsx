import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  CarFront,
  MapPin,
  Copy,
  Check,
  Trash2,
  Plus,
  X,
  ArrowRight,
  Flame,
  CupSoda,
  Cookie,
  Package,
  Laptop
} from "lucide-react";
import ConfirmModal from "./ConfirmModal";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

const SHOPPING_CHECKED_KEY = "p26_shopping_checked_v1";
const EQUIPMENT_KEYWORD_RE =
  /laptop|proyector|bocina|controlador|cable|extensi[oó]n|\busb\b|bal[oó]n|volley|burrito|juego de mesa|coordinaci[oó]n|montaje|equipo o material/i;

function isEquipmentSupply(supply, activityById) {
  if (!supply) return false;
  if (supply.is_non_edible) return true;
  const parent = supply.activity_id ? activityById.get(supply.activity_id) : null;
  if (parent && parent.special_type === "boardgames_hub") return true;
  return EQUIPMENT_KEYWORD_RE.test(supply.name || "");
}

const GROCERY_CATEGORIES = [
  { key: "food", label: "Comida y Parrilla", Icon: Flame },
  { key: "drinks", label: "Bebidas y Hielo", Icon: CupSoda },
  { key: "snacks", label: "Botanas", Icon: Cookie },
  { key: "home", label: "Desechables y Casa", Icon: Package }
];

function categorizeGrocery(supply) {
  const n = (supply?.name || "").toLowerCase();
  if (/refresco|bebida|hielo|agua|jugo|chesco|cerveza|caf[eé]|te\b/.test(n)) return "drinks";
  if (/botana|papa|papita|totopo|dip|snack|dulce|galleta|chicharr/.test(n)) return "snacks";
  if (/plato|cubierto|servilleta|vaso|bolsa|basura|bloqueador|papel|jab[oó]n|toalla/.test(n)) return "home";
  if (
    supply?.activity_id !== null ||
    /carne|hamburguesa|pan|queso|tocino|lechuga|tomate|cebolla|pepinillo|salsa|lim[oó]n|sal\b|carb[oó]n|encendedor|chilaquil|pizza|ceviche|pollo|hot cake/.test(n)
  ) {
    return "food";
  }
  return "home";
}

function readCheckedIds() {
  try {
    const raw = window.localStorage.getItem(SHOPPING_CHECKED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function writeCheckedIds(set) {
  try {
    window.localStorage.setItem(SHOPPING_CHECKED_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

function chromaticTierFromPct(pct) {
  if (pct <= 0) return "stone";
  if (pct < 25) return "green";
  if (pct < 50) return "mandarin";
  if (pct < 75) return "indigo";
  if (pct < 100) return "gold";
  return "ruby";
}

function formatShortDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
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
    if (busy) return;
    const amt = Number(amount);
    if (!title.trim() || !Number.isFinite(amt) || amt <= 0 || amt > 100000) return;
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
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
      onClick={onClose}
    >
      <form className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div>
            <span className="bento-eyebrow">Nuevo registro</span>
            <h3 id="expense-modal-title" style={{ margin: "2px 0 0", fontSize: "1.12rem" }}>
              Registrar gasto
            </h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="expense-title">Concepto</label>
          <input
            id="expense-title"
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
            <label className="field-label" htmlFor="expense-amount">Monto ($ MXN)</label>
            <input
              id="expense-amount"
              type="number"
              min={0.01}
              max={100000}
              step="0.01"
              className="input mono"
              placeholder="350"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="expense-type">Tipo</label>
            <select id="expense-type" className="select" value={expType} onChange={(e) => setExpType(e.target.value)}>
              <option value="community">Comunitario (divide cuota)</option>
              <option value="personal">Personal</option>
            </select>
            <span className="field-hint">
              Comunitario se divide entre todos; Personal es solo para tu registro.
            </span>
          </div>
        </div>

        <div className="bento-grid bento-grid-2" style={{ gap: 10 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="expense-category">Categoría</label>
            <select id="expense-category" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="food">Comida</option>
              <option value="drinks">Bebidas</option>
              <option value="basics">Básicos</option>
              <option value="fun">Ambiente</option>
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="expense-notes">Nota (opcional)</label>
            <input
              id="expense-notes"
              className="input"
              placeholder="Ej. Costco"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={120}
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
  onToggleSupplyClaim,
  onCreateBasicSupply,
  onDeleteSupply,
  onRestrictedAttempt,
  onCopySuccess
}) {
  const [mobileSub, setMobileSub] = useState("cars"); // 'cars' | 'expenses'
  const [carModel, setCarModel] = useState("");
  const [carSeats, setCarSeats] = useState("4");
  const [carZone, setCarZone] = useState("Mérida");
  const [carTime, setCarTime] = useState("10:30");
  const [carNotes, setCarNotes] = useState("");
  const [savingCar, setSavingCar] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedList, setCopiedList] = useState(false);
  const [confirmExpense, setConfirmExpense] = useState(null);
  const [checkedIds, setCheckedIds] = useState(() => readCheckedIds());
  const [newGrocery, setNewGrocery] = useState("");
  const [addingGrocery, setAddingGrocery] = useState(false);
  const [newEquip, setNewEquip] = useState("");
  const [addingEquip, setAddingEquip] = useState(false);
  const carFormDirtyRef = useRef(false);
  const lastSyncedCarIdRef = useRef(null);

  const me = bootstrap.me;
  const myEmail = (me?.email || "").toLowerCase();
  const isAdmin = me?.role === "admin";
  const isRestricted = me?.role === "restricted_voter";

  const cars = bootstrap.cars || [];
  const myCar = useMemo(
    () => cars.find((c) => (c.driver_email || "").toLowerCase() === myEmail) || null,
    [cars, myEmail]
  );

  const syncCarForm = useCallback((car) => {
    if (!car) return;
    lastSyncedCarIdRef.current = car.id;
    carFormDirtyRef.current = false;
    setCarModel(car.vehicle_name || "");
    setCarSeats(String(Number(car.seats) || 4));
    setCarZone(car.departure_zone || "Mérida");
    setCarTime(/^\d{2}:\d{2}$/.test(car.departure_time || "") ? car.departure_time : "10:30");
    setCarNotes(car.notes || "");
  }, []);

  useEffect(() => {
    if (!myCar) return;
    if (carFormDirtyRef.current && lastSyncedCarIdRef.current === myCar.id) return;
    syncCarForm(myCar);
  }, [myCar, syncCarForm]);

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
    const freeSeats = Math.max(0, totalSeats - takenSeats);
    const pct = totalSeats > 0 ? Math.min(100, Math.round((takenSeats / totalSeats) * 100)) : 0;
    return { totalSeats, takenSeats, freeSeats, pct, tier: chromaticTierFromPct(pct) };
  }, [cars]);

  const passengerCar = useMemo(
    () => cars.find((c) => (c.passengers || []).some((p) => (p.email || "").toLowerCase() === myEmail)) || null,
    [cars, myEmail]
  );

  const userByEmail = useMemo(() => {
    const m = new Map();
    (bootstrap.users || []).forEach((u) => m.set((u.email || "").toLowerCase(), u.name));
    return m;
  }, [bootstrap.users]);

  const activities = bootstrap.activities || [];
  const confirmedIds = useMemo(
    () => new Set(activities.filter((a) => a.decision_status === "confirmed").map((a) => a.id)),
    [activities]
  );
  const activityById = useMemo(() => {
    const m = new Map();
    activities.forEach((a) => m.set(a.id, a));
    return m;
  }, [activities]);

  const { superSupplies, equipmentSupplies } = useMemo(() => {
    const relevant = (bootstrap.supplies || []).filter(
      (s) => s.activity_id === null || confirmedIds.has(s.activity_id)
    );
    const superList = [];
    const equipList = [];
    relevant.forEach((s) => {
      if (isEquipmentSupply(s, activityById)) equipList.push(s);
      else superList.push(s);
    });
    return { superSupplies: superList, equipmentSupplies: equipList };
  }, [bootstrap.supplies, confirmedIds, activityById]);

  const groupedGroceries = useMemo(() => {
    const map = new Map(GROCERY_CATEGORIES.map((c) => [c.key, []]));
    superSupplies.forEach((s) => {
      const cat = categorizeGrocery(s);
      map.get(cat).push(s);
    });
    return GROCERY_CATEGORIES.map((c) => ({ ...c, items: map.get(c.key) })).filter((g) => g.items.length > 0);
  }, [superSupplies]);

  const checkedCount = useMemo(
    () => superSupplies.filter((s) => checkedIds.has(s.id)).length,
    [superSupplies, checkedIds]
  );
  const checkedPct = superSupplies.length > 0 ? Math.round((checkedCount / superSupplies.length) * 100) : 0;

  function toggleChecked(id) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeCheckedIds(next);
      return next;
    });
  }

  async function handleCopyGroceryList() {
    const lines = ["Lista del Súper · Pusio.26", ""];
    groupedGroceries.forEach((g) => {
      lines.push(`${g.label}:`);
      g.items.forEach((s) => {
        const mark = checkedIds.has(s.id) ? "✓" : "○";
        const hint = s.qty_hint ? ` (${s.qty_hint})` : "";
        lines.push(`  ${mark} ${s.name}${hint}`);
      });
      lines.push("");
    });
    const text = lines.join("\n").trim();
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
      setCopiedList(true);
      if (onCopySuccess) onCopySuccess("Lista del súper copiada");
      setTimeout(() => setCopiedList(false), 2000);
    }
  }

  async function handleAddGrocery(e) {
    e.preventDefault();
    if (addingGrocery || !newGrocery.trim()) return;
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    setAddingGrocery(true);
    try {
      const ok = await onCreateBasicSupply({
        name: newGrocery.trim(),
        target_qty: 1,
        is_non_edible: false,
        estimated_cost_mxn: 150,
        activity_id: null
      });
      if (ok) setNewGrocery("");
    } finally {
      setAddingGrocery(false);
    }
  }

  async function handleAddEquip(e) {
    e.preventDefault();
    if (addingEquip || !newEquip.trim()) return;
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    setAddingEquip(true);
    try {
      const ok = await onCreateBasicSupply({
        name: newEquip.trim(),
        target_qty: 1,
        is_non_edible: true,
        estimated_cost_mxn: 0,
        activity_id: null
      });
      if (ok) setNewEquip("");
    } finally {
      setAddingEquip(false);
    }
  }

  async function handleCarSubmit(e) {
    e.preventDefault();
    if (savingCar) return;
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    setSavingCar(true);
    try {
      const parsedSeats = Math.max(1, Math.min(10, Number(carSeats) || Number(myCar?.seats) || 4));
      const ok = await onUpsertCar({
        seats: parsedSeats,
        vehicle_name: carModel.trim() || myCar?.vehicle_name || "Auto",
        departure_zone: carZone.trim() || myCar?.departure_zone || "Por confirmar",
        departure_time: carTime.trim() || myCar?.departure_time || "Por confirmar",
        notes: carNotes.trim()
      });
      if (ok) {
        carFormDirtyRef.current = false;
        if (typeof ok === "object" && ok.id) {
          syncCarForm(ok);
        } else {
          lastSyncedCarIdRef.current = null;
          setCarModel((v) => v.trim() || myCar?.vehicle_name || "Auto");
          setCarSeats(String(parsedSeats));
          setCarZone((v) => v.trim() || myCar?.departure_zone || "Por confirmar");
          setCarTime((v) => v.trim() || myCar?.departure_time || "Por confirmar");
          setCarNotes((v) => v.trim());
        }
      }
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
            role="tab"
            aria-selected={mobileSub === "cars"}
            className={`segmented-btn ${mobileSub === "cars" ? "is-active" : ""}`}
            onClick={() => setMobileSub("cars")}
          >
            Coches
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileSub === "expenses"}
            className={`segmented-btn ${mobileSub === "expenses" ? "is-active" : ""}`}
            onClick={() => setMobileSub("expenses")}
          >
            Gastos
          </button>
        </div>

        {mobileSub === "cars" ? (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <span className="helper-text" style={{ marginRight: 2 }}>Ruta a Chelem:</span>
            <a
              href="https://www.google.com/maps/dir/?api=1&destination=21.2694,-89.7442&travelmode=driving"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
              aria-label="Abrir ruta a Chelem en Google Maps"
            >
              <MapPin size={14} /> Maps
            </a>
            <a
              href="https://waze.com/ul?ll=21.2694,-89.7442&navigate=yes"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
              aria-label="Abrir ruta a Chelem en Waze"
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
          <div className="bento-card" style={{ padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "4px 12px", fontSize: "0.82rem", color: "var(--ink-secondary)", marginBottom: 8 }}>
              <span>
                <strong className="mono" style={{ color: "var(--ink)" }}>
                  {seatStats.takenSeats}/{seatStats.totalSeats} asientos
                </strong>{" "}
                &middot; {cars.length} {cars.length === 1 ? "coche" : "coches"}
              </span>
              <span className="mono" style={{ fontWeight: 700, fontSize: "0.78rem", color: "var(--ink)" }}>
                {seatStats.freeSeats} {seatStats.freeSeats === 1 ? "libre" : "libres"}
              </span>
            </div>
            <div className="chromatic-track">
              <div className={`chromatic-fill tier-${seatStats.tier}`} style={{ width: `${seatStats.pct}%` }} />
            </div>
          </div>

          {/* Grid simétrico 2x2 de coches */}
          {cars.length === 0 ? (
            <div className="empty-state-card">
              <span className="bento-eyebrow">Caravana vacía</span>
              <div style={{ fontWeight: 700, fontSize: "1rem", color: "var(--ink)" }}>
                Aún no hay coches registrados
              </div>
              <p className="helper-text">
                Si sales en auto desde Mérida, registra tus lugares disponibles abajo para que el grupo se organice.
              </p>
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
                const blockedByOwnCar = Boolean(myCar) && !isDriver;
                const isFullForNew = !isPassenger && freeSeats === 0;

                return (
                  <article key={car.id} className="bento-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12, padding: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 9, minWidth: 0 }}>
                        <CarFront size={16} style={{ marginTop: 2, flexShrink: 0 }} />
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                            <span style={{ fontWeight: 700, fontSize: "0.94rem", overflowWrap: "anywhere" }}>
                              {car.driver_name} &middot;{" "}
                              <span style={{ fontWeight: 500, color: "var(--ink-secondary)" }}>{car.vehicle_name || "Auto"}</span>
                            </span>
                            {isDriver && <span className="status-badge is-driver">Tu coche</span>}
                            {!isDriver && isPassenger && <span className="status-badge is-confirmed">Tu asiento</span>}
                          </div>
                          <div style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                            Salida: <strong>{car.departure_zone || "Por confirmar"}</strong> &middot; Hora:{" "}
                            <span className="mono">{car.departure_time || "Por confirmar"}</span>
                          </div>
                          <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                            <span className="mono">{passengers.length}</span> ocupados &middot;{" "}
                            <span className="mono">{freeSeats}</span> libres
                          </div>
                          {car.notes && car.notes.trim() && (
                            <div style={{ fontSize: "0.75rem", color: "var(--ink-secondary)", overflowWrap: "anywhere" }}>
                              Nota: {car.notes}
                            </div>
                          )}
                        </div>
                      </div>

                      {isDriver ? null : (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className={`btn btn-sm ${isPassenger ? "btn-accent" : ""}`}
                            disabled={isFullForNew || Boolean(myCar)}
                            title={
                              blockedByOwnCar
                                ? "Ya conduces tu propio coche"
                                : isFullForNew
                                ? "Sin lugares libres"
                                : undefined
                            }
                            onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleCarPassenger(car.id))}
                          >
                            {isPassenger ? "Bajarme" : freeSeats === 0 ? "Lleno" : "Subirme"}
                          </button>
                        </div>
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

          <details
            className="sub-disclosure"
            onToggle={(e) => {
              if (!e.currentTarget.open) {
                carFormDirtyRef.current = false;
                if (myCar) {
                  syncCarForm(myCar);
                } else {
                  setCarModel("");
                  setCarSeats("4");
                  setCarZone("Mérida");
                  setCarTime("10:30");
                  setCarNotes("");
                }
              }
            }}
          >
            <summary>Mi coche</summary>
            <form onSubmit={handleCarSubmit} style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(135px, 165px)", gap: 8 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="car-model-input">Vehículo</label>
                  <input
                    id="car-model-input"
                    className="input"
                    placeholder="Ej. Civic, Dayana, Kwid..."
                    value={carModel}
                    onChange={(e) => {
                      carFormDirtyRef.current = true;
                      setCarModel(e.target.value);
                    }}
                    maxLength={60}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="car-seats-input">Asientos para pasajeros</label>
                  <input
                    id="car-seats-input"
                    type="number"
                    min={1}
                    max={10}
                    className="input mono"
                    value={carSeats}
                    onChange={(e) => {
                      carFormDirtyRef.current = true;
                      setCarSeats(e.target.value);
                    }}
                    onBlur={() => {
                      if (carSeats === "" || !Number.isFinite(Number(carSeats))) {
                        setCarSeats(String(Number(myCar?.seats) || 4));
                      }
                    }}
                  />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(120px, 140px)", gap: 8 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="car-zone-input">Zona de salida</label>
                  <input
                    id="car-zone-input"
                    className="input"
                    placeholder="Ej. Altabrisa, Caucel..."
                    value={carZone}
                    onChange={(e) => {
                      carFormDirtyRef.current = true;
                      setCarZone(e.target.value);
                    }}
                    maxLength={80}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="car-time-input">Hora de salida</label>
                  <input
                    id="car-time-input"
                    type="time"
                    className="input mono"
                    value={carTime}
                    onChange={(e) => {
                      carFormDirtyRef.current = true;
                      setCarTime(e.target.value);
                    }}
                  />
                </div>
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="car-notes-input">Notas o punto de encuentro</label>
                <input
                  id="car-notes-input"
                  className="input"
                  placeholder="Ej. Salgo desde Starbucks Altabrisa, caben hieleras"
                  value={carNotes}
                  onChange={(e) => {
                    carFormDirtyRef.current = true;
                    setCarNotes(e.target.value);
                  }}
                  maxLength={200}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2 }}>
                <button type="submit" className="btn btn-primary" disabled={savingCar}>
                  {savingCar ? "Guardando..." : "Guardar coche"}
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
              <span className="bento-eyebrow">Tu balance</span>
              <div className="bento-kpi mono" style={{ marginTop: 4, color: balanceColor }}>
                {balanceHeadline}
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--ink-secondary)", marginTop: 6 }}>
                Pagaste <strong className="mono">${Math.round(myBalance.paid_mxn || 0)}</strong> &middot; Cuota{" "}
                <strong className="mono">${Math.round(myBalance.fair_share_mxn || 0)}</strong>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--ink-muted)", display: "block" }}>Estimado / pers.</span>
                  <strong className="mono" style={{ fontSize: "1.05rem" }}>
                    ${Math.round(settlement.estimated_per_person_mxn)} MXN
                  </strong>
                </div>
                <div>
                  <span style={{ fontSize: "0.72rem", color: "var(--ink-muted)", display: "block" }}>Real / pers.</span>
                  <strong className="mono" style={{ fontSize: "1.05rem" }}>
                    ${Math.round(settlement.real_per_person_mxn)} MXN
                  </strong>
                </div>
              </div>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <span className="bento-eyebrow">Quién le paga a quién</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flexShrink: 0 }}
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

          {/* Columna derecha: Lista del Súper + Equipo + Historial */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Lista visual del Súper */}
            <div className="bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <span className="bento-eyebrow">Lista del súper ({superSupplies.length})</span>
                <button type="button" className="btn btn-sm" onClick={handleCopyGroceryList}>
                  {copiedList ? <Check size={13} /> : <Copy size={13} />}
                  {copiedList ? "Copiado" : "Copiar"}
                </button>
              </div>

              <div className="shop-progress-bar">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.76rem", marginBottom: 5 }}>
                    <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                      {checkedCount}/{superSupplies.length} en carrito
                    </span>
                    <span className="mono" style={{ color: "var(--ink-muted)" }}>{checkedPct}%</span>
                  </div>
                  <div className="chromatic-track">
                    <div
                      className={`chromatic-fill ${checkedPct === 100 ? "tier-green" : "tier-indigo"}`}
                      style={{ width: `${checkedPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {groupedGroceries.length === 0 ? (
                  <p className="helper-text" style={{ textAlign: "center", padding: "12px 0" }}>
                    Sin artículos en la lista del súper.
                  </p>
                ) : (
                  groupedGroceries.map(({ key, label, Icon, items }) => (
                    <div key={key} className="shop-cat-group">
                      <div className="shop-cat-head">
                        <Icon size={14} aria-hidden="true" />
                        <span>{label}</span>
                        <span className="shop-cat-count mono">{items.length}</span>
                      </div>
                      {items.map((s) => {
                        const isChecked = checkedIds.has(s.id);
                        const parentAct = s.activity_id ? activityById.get(s.activity_id) : null;
                        const canDelSup =
                          isAdmin || (!isRestricted && (s.added_by_email || "").toLowerCase() === myEmail);
                        return (
                          <div
                            key={s.id}
                            role="checkbox"
                            aria-checked={isChecked}
                            tabIndex={0}
                            className={`shop-item-row is-clickable ${isChecked ? "is-checked" : ""}`}
                            onClick={() => toggleChecked(s.id)}
                            onKeyDown={(e) => {
                              if (e.target !== e.currentTarget && e.target.closest("button")) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggleChecked(s.id);
                              }
                            }}
                          >
                            <span className="shop-check-circle" aria-hidden="true">
                              <Check size={13} strokeWidth={2.6} />
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="shop-item-name">{s.name}</div>
                              {(s.qty_hint || parentAct) && (
                                <div className="shop-item-sub">{s.qty_hint || parentAct.title}</div>
                              )}
                            </div>
                            {canDelSup && onDeleteSupply && (
                              <button
                                type="button"
                                className="icon-btn icon-btn-compact"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteSupply(s.id);
                                }}
                                aria-label={`Eliminar ${s.name}`}
                                title="Eliminar"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>

              {onCreateBasicSupply && (
                <form onSubmit={handleAddGrocery} style={{ display: "flex", gap: 8, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
                  <input
                    className="input"
                    placeholder="Agregar al súper..."
                    value={newGrocery}
                    onChange={(e) => setNewGrocery(e.target.value)}
                    maxLength={120}
                    style={{ flex: 1 }}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={addingGrocery || !newGrocery.trim()}>
                    <Plus size={14} /> {addingGrocery ? "..." : "Agregar"}
                  </button>
                </form>
              )}
            </div>

            {/* Equipo que traemos nosotros (no se compra) */}
            <div className="bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span className="bento-eyebrow">Equipo que traemos ({equipmentSupplies.length})</span>
              {equipmentSupplies.length === 0 ? (
                <p className="helper-text">Sin equipo pendiente.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {equipmentSupplies.map((s) => {
                    const claimers = s.claimers || [];
                    const isMine = claimers.some((em) => String(em).toLowerCase() === myEmail);
                    const claimerNames = claimers.map((em) => userByEmail.get(String(em).toLowerCase()) || String(em).split("@")[0]);
                    const parentAct = s.activity_id ? activityById.get(s.activity_id) : null;
                    const canDelSup =
                      isAdmin || (!isRestricted && (s.added_by_email || "").toLowerCase() === myEmail);
                    return (
                      <div key={s.id} className="shop-item-row">
                        <Laptop size={15} style={{ color: "var(--ink-muted)", flexShrink: 0 }} aria-hidden="true" />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="shop-item-name">{s.name}</div>
                          <div className="shop-item-sub">
                            {parentAct ? parentAct.title : "Casa"} &middot;{" "}
                            {claimerNames.length > 0 ? claimerNames.join(", ") : "Sin asignar"}
                          </div>
                        </div>
                        {onToggleSupplyClaim && (
                          <button
                            type="button"
                            className={`btn btn-sm ${isMine ? "btn-accent" : ""}`}
                            style={{ flexShrink: 0 }}
                            onClick={() => (isRestricted ? onRestrictedAttempt() : onToggleSupplyClaim(s.id))}
                          >
                            {isMine ? (
                              <>
                                <Check size={13} /> Lo llevo
                              </>
                            ) : (
                              "Yo lo llevo"
                            )}
                          </button>
                        )}
                        {canDelSup && onDeleteSupply && (
                          <button
                            type="button"
                            className="icon-btn icon-btn-compact"
                            onClick={() => onDeleteSupply(s.id)}
                            aria-label={`Eliminar ${s.name}`}
                            title="Eliminar"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {onCreateBasicSupply && (
                <form onSubmit={handleAddEquip} style={{ display: "flex", gap: 8, paddingTop: 6, borderTop: "1px solid var(--border)" }}>
                  <input
                    className="input"
                    placeholder="Agregar equipo..."
                    value={newEquip}
                    onChange={(e) => setNewEquip(e.target.value)}
                    maxLength={120}
                    style={{ flex: 1 }}
                  />
                  <button type="submit" className="btn btn-sm" disabled={addingEquip || !newEquip.trim()}>
                    <Plus size={14} /> {addingEquip ? "..." : "Agregar"}
                  </button>
                </form>
              )}
            </div>

            {/* Desgloses colapsables */}
            <div className="bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <details className="sub-disclosure">
                <summary>Desglose por persona ({(settlement.balances || []).length})</summary>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
                  {(settlement.balances || []).map((b) => (
                    <div key={b.email} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "4px 10px", fontSize: "0.8rem", padding: "4px 0", borderBottom: "1px solid var(--border)" }}>
                      <span style={{ minWidth: 0 }}>{b.name}</span>
                      <span className="mono" style={{ flexShrink: 0 }}>
                        {b.paid_mxn > 0
                          ? `Pagó $${Math.round(b.paid_mxn)} (${b.net_balance_mxn >= 0 ? "+" : ""}$${Math.round(b.net_balance_mxn)})`
                          : "Sin pagos"}
                      </span>
                    </div>
                  ))}
                </div>
              </details>

              <details className="sub-disclosure" open={expenses.length > 0}>
                <summary>Historial de gastos ({expenses.length})</summary>
                {expenses.length === 0 ? (
                  <p className="helper-text" style={{ marginTop: 8 }}>
                    Sin tickets registrados todavía.
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                    {expenses.map((exp) => {
                      const canDel = isAdmin || (!isRestricted && (exp.paid_by_email || "").toLowerCase() === myEmail);
                      const dateLabel = formatShortDate(exp.created_at);
                      const isPersonal = exp.expense_type === "personal";
                      return (
                        <div key={exp.id} className="supply-row" style={{ padding: "9px 12px" }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                              <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>{exp.title}</span>
                              <span className={`status-badge ${isPersonal ? "is-muted" : "is-confirmed"}`}>
                                {isPersonal ? "Personal" : "Comunitario"}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.74rem", color: "var(--ink-muted)", marginTop: 2 }}>
                              {dateLabel ? `${dateLabel} · ` : ""}
                              Pagó {userByEmail.get((exp.paid_by_email || "").toLowerCase()) || exp.paid_by_email}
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
                )}
              </details>
            </div>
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
