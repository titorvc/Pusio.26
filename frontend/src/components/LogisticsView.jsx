import React, { useMemo, useRef, useState } from "react";
import {
  buildSupermarketGroups,
  buildSupermarketPlainText,
  isEquipmentSupply
} from "../lib/countdown";

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function canonicalEquipmentMeta(rawName) {
  const low = String(rawName || "").trim().toLowerCase();
  if (low.includes("multicontacto") || low.includes("extensi")) {
    return { key: "__ext_multi__", label: "Extensión eléctrica y multicontacto" };
  }
  if (low.includes("hdmi")) {
    return { key: "__hdmi__", label: "Cable HDMI" };
  }
  if (low.includes("bocina") || low.includes("sonido")) {
    return { key: "__bocina__", label: "Bocina / Equipo de sonido" };
  }
  if (low.includes("controlador dj") || low.includes("dj set") || low === "laptop") {
    return { key: "__dj_laptop__", label: "Controlador DJ y Laptop" };
  }
  if (low.includes("proyector")) {
    return { key: "__proyector__", label: "Proyector" };
  }
  if (low.includes("coordinaci") || low.includes("montaje")) {
    return { key: "__coord__", label: "Coordinación y montaje" };
  }
  if (low.includes("control") || low.includes("mando")) {
    return { key: "__mandos__", label: "Controles / mandos extra" };
  }
  if (low.includes("consola") || low.includes("switch") || low.includes("xbox") || low.includes("ps5")) {
    return { key: "__consola__", label: "Consola de videojuegos" };
  }
  if (low.includes("hielera")) {
    return { key: "__hielera__", label: "Hielera" };
  }
  return { key: low, label: String(rawName || "").trim() };
}

export default function LogisticsView({
  bootstrap,
  onUpsertCar,
  onToggleCarPassenger,
  onSelectOwnTransport,
  onToggleSupplyClaim,
  onDeleteSupply,
  onToggleBoardGameOwner,
  onAddBoardGame,
  onDeleteBoardGame,
  onCreateBasicSupply,
  onUpdateEventConfig,
  onMarkSuperBought,
  onCreateExpense,
  onDeleteExpense,
  onScanReceipt,
  onNavigateTab,
  onRestrictedAttempt,
  onCopySuccess
}) {
  const [subTab, setSubTab] = useState("cars"); // 'cars' | 'equipment' | 'super'
  const me = bootstrap.me;
  const myEmail = (me?.email || "").toLowerCase();
  const isAdmin = me?.role === "admin";
  const isRestricted = me?.role === "restricted_voter";
  const canWrite = bootstrap.event_config?.is_voting_open !== false || isAdmin;

  const users = bootstrap.users || [];
  const cars = bootstrap.cars || [];
  const activities = (bootstrap.activities || []).filter((a) => a.decision_status !== "cancelled");
  const expenses = bootstrap.expenses || [];
  const settlement = bootstrap.settlement || {};
  const eventConfig = bootstrap.event_config || {};

  const myUserRow = useMemo(
    () => users.find((u) => (u.email || "").toLowerCase() === myEmail) || null,
    [users, myEmail]
  );
  const myCar = useMemo(
    () => cars.find((c) => (c.driver_email || "").toLowerCase() === myEmail) || null,
    [cars, myEmail]
  );
  const myRiddenCar = useMemo(
    () => cars.find((c) => (c.passengers || []).some((p) => (p.email || "").toLowerCase() === myEmail)) || null,
    [cars, myEmail]
  );
  const meta = myUserRow?.robot_config?._meta || {};
  const isOwnMode = !myCar && !myRiddenCar && meta.transport_mode === "own";

  // Estado Coches
  const [ownTime, setOwnTime] = useState(meta.transport_time || "");
  const [carFormOpen, setCarFormOpen] = useState(false);
  const [vehicleName, setVehicleName] = useState(myCar?.vehicle_name || "");
  const [seats, setSeats] = useState(myCar?.seats || 4);
  const [departureZone, setDepartureZone] = useState(myCar?.departure_zone || "Mérida");
  const [departureTime, setDepartureTime] = useState(myCar?.departure_time || "10:00 AM");
  const [carNotes, setCarNotes] = useState(myCar?.notes || "");
  const [savingCar, setSavingCar] = useState(false);

  // Toggles de listas colapsables (para no saturar visualmente)
  const [equipOpen, setEquipOpen] = useState(true);
  const [gamesOpen, setGamesOpen] = useState(true);
  const [openSuperCats, setOpenSuperCats] = useState(() => ({ "Bebidas y Hielo": true }));
  const [expensesOpen, setExpensesOpen] = useState(true);

  // Estado Equipo / Juegos
  const [newGameName, setNewGameName] = useState("");
  const [addingGame, setAddingGame] = useState(false);

  // Estado Súper y Gastos
  const [expenseFormOpen, setExpenseFormOpen] = useState(false);
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expNotes, setExpNotes] = useState("");
  const [expBoughtIds, setExpBoughtIds] = useState([]);
  const [savingExp, setSavingExp] = useState(false);

  const [newSuperName, setNewSuperName] = useState("");
  const [newSuperQty, setNewSuperQty] = useState("");
  const [addingSuper, setAddingSuper] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const fileInputRef = useRef(null);

  const checkedSet = useMemo(
    () => new Set((eventConfig.super_checked_ids || []).map((id) => Number(id))),
    [eventConfig.super_checked_ids]
  );
  const superGroups = useMemo(() => buildSupermarketGroups(bootstrap), [bootstrap]);
  const totalSuperItems = useMemo(
    () => superGroups.reduce((acc, g) => acc + g.items.length, 0),
    [superGroups]
  );
  const checkedSuperCount = useMemo(
    () => superGroups.reduce((acc, g) => acc + g.items.filter((it) => checkedSet.has(it.id)).length, 0),
    [superGroups, checkedSet]
  );
  const pendingSuperItems = useMemo(
    () => superGroups.flatMap((g) => g.items).filter((it) => !checkedSet.has(it.id)),
    [superGroups, checkedSet]
  );
  const canShop = !isRestricted;

  const userByEmail = useMemo(
    () => new Map(users.map((u) => [(u.email || "").toLowerCase(), u.name])),
    [users]
  );

  // Equipo deduplicado (elimina duplicados como multicontacto/extensión, HDMI, bocina, etc.)
  const equipmentSupplies = useMemo(() => {
    const actById = new Map(activities.map((a) => [a.id, a]));
    const byKey = new Map();

    (bootstrap.supplies || [])
      .filter((s) => isEquipmentSupply(s))
      .filter((s) => !s.activity_id || actById.has(s.activity_id))
      .forEach((s) => {
        const { key, label } = canonicalEquipmentMeta(s.name);
        if (!key) return;
        const src = s.activity_id ? actById.get(s.activity_id)?.title || "Actividad" : "General";
        const claimers = (s.claimers || []).map((em) => String(em).toLowerCase());

        if (byKey.has(key)) {
          const entry = byKey.get(key);
          entry.ids.push(s.id);
          if (!entry.sources.includes(src)) entry.sources.push(src);
          claimers.forEach((em) => {
            if (!entry.claimers.includes(em)) entry.claimers.push(em);
          });
        } else {
          byKey.set(key, {
            key,
            id: s.id,
            ids: [s.id],
            name: label,
            sources: [src],
            claimers: [...claimers]
          });
        }
      });

    return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [bootstrap.supplies, activities]);

  const boardGameActivity = useMemo(
    () =>
      activities.find(
        (a) =>
          a.special_type === "boardgames" ||
          (a.metadata?.boardGames && a.metadata.boardGames.length > 0) ||
          /juegos?\s+de\s+mesa/i.test(a.title || "")
      ) || null,
    [activities]
  );
  const boardGames = boardGameActivity?.metadata?.boardGames || [];

  const unassignedPeople = useMemo(() => {
    const assigned = new Set();
    cars.forEach((c) => {
      assigned.add((c.driver_email || "").toLowerCase());
      (c.passengers || []).forEach((p) => assigned.add((p.email || "").toLowerCase()));
    });
    return users.filter((u) => {
      const em = (u.email || "").toLowerCase();
      if (u.attendance === "declined") return false;
      if (assigned.has(em)) return false;
      if (u.robot_config?._meta?.transport_mode === "own") return false;
      return true;
    });
  }, [cars, users]);

  const totalSpent = Number(settlement.total_community_mxn || 0);
  const perPerson = Number(settlement.fair_share_mxn || 0);

  const toggleSuperCat = (cat) => {
    setOpenSuperCats((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleSaveCar = async (e) => {
    e.preventDefault();
    if (isRestricted) return onRestrictedAttempt?.();
    setSavingCar(true);
    try {
      await onUpsertCar({
        seats: Number(seats) || 4,
        vehicle_name: vehicleName.trim() || "Auto",
        departure_zone: departureZone.trim() || "Mérida",
        departure_time: departureTime.trim() || "Por confirmar",
        notes: carNotes.trim()
      });
      setCarFormOpen(false);
    } finally {
      setSavingCar(false);
    }
  };

  const handleAddGame = async (e) => {
    e.preventDefault();
    if (!boardGameActivity || !newGameName.trim() || addingGame) return;
    if (isRestricted) return onRestrictedAttempt?.();
    setAddingGame(true);
    try {
      await onAddBoardGame(boardGameActivity.id, newGameName.trim(), true);
      setNewGameName("");
    } finally {
      setAddingGame(false);
    }
  };

  const handleDeleteEquipmentGroup = async (entry) => {
    if (!isAdmin || !onDeleteSupply) return;
    if (!window.confirm(`¿Eliminar "${entry.name}" de la lista de equipo?`)) return;
    for (const sid of entry.ids) {
      await onDeleteSupply(sid);
    }
  };

  const handleToggleSuperCheck = (supplyId) => {
    if (!canShop) return onRestrictedAttempt?.();
    const currentlyBought = checkedSet.has(supplyId);
    if (onMarkSuperBought) {
      onMarkSuperBought([supplyId], !currentlyBought);
    } else if (isAdmin && onUpdateEventConfig) {
      const next = new Set(checkedSet);
      if (currentlyBought) next.delete(supplyId);
      else next.add(supplyId);
      onUpdateEventConfig({ super_checked_ids: Array.from(next) });
    }
  };

  const handleAddSuperItem = async (e) => {
    e.preventDefault();
    if (!isAdmin || !newSuperName.trim() || addingSuper) return;
    setAddingSuper(true);
    try {
      await onCreateBasicSupply({
        name: newSuperName.trim(),
        qty_hint: newSuperQty.trim(),
        target_qty: 1,
        is_non_edible: false,
        estimated_cost_mxn: 150
      });
      setNewSuperName("");
      setNewSuperQty("");
    } finally {
      setAddingSuper(false);
    }
  };

  const handleCreateExpense = async (e) => {
    e.preventDefault();
    if (!canShop) return onRestrictedAttempt?.();
    if (!expTitle.trim() || !Number(expAmount) || savingExp) return;
    setSavingExp(true);
    try {
      await onCreateExpense({
        title: expTitle.trim(),
        amount_mxn: Number(expAmount),
        expense_type: "community",
        category: "super",
        notes: expNotes.trim()
      });
      if (expBoughtIds.length > 0 && onMarkSuperBought) {
        await onMarkSuperBought(expBoughtIds, true);
      }
      setExpTitle("");
      setExpAmount("");
      setExpNotes("");
      setExpBoughtIds([]);
      setExpenseFormOpen(false);
      setScanResult(null);
    } finally {
      setSavingExp(false);
    }
  };

  const handleReceiptPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (!canShop) return onRestrictedAttempt?.();
    setScanning(true);
    setScanResult(null);
    try {
      const dataUrl = await fileToBase64(file);
      const res = await onScanReceipt({
        image_base64: dataUrl,
        mime_type: file.type || "image/jpeg"
      });
      if (res) {
        setScanResult(res);
        if (Array.isArray(res.matched_supply_ids) && res.matched_supply_ids.length > 0) {
          if (onMarkSuperBought) {
            await onMarkSuperBought(res.matched_supply_ids, true);
          }
        }
        if (res.total_mxn > 0) {
          setExpTitle(`Súper · ${res.store || "Ticket"}`);
          setExpAmount(String(res.total_mxn));
          setExpNotes(
            res.items?.length
              ? res.items.slice(0, 4).map((i) => i.name).join(", ")
              : ""
          );
          setExpenseFormOpen(true);
        }
      }
    } finally {
      setScanning(false);
    }
  };

  const handleCopySuperList = async () => {
    const text = buildSupermarketPlainText(superGroups, checkedSet);
    try {
      await navigator.clipboard.writeText(text);
      onCopySuccess?.("Lista del súper copiada");
    } catch {
      onCopySuccess?.("No se pudo copiar");
    }
  };

  return (
    <section className="logistics-clean">
      <div className="view-header-row">
        <div className="segmented-control" role="tablist" aria-label="Secciones de logística">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "cars"}
            className={`segmented-btn ${subTab === "cars" ? "is-active" : ""}`}
            onClick={() => setSubTab("cars")}
          >
            Coches
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "equipment"}
            className={`segmented-btn ${subTab === "equipment" ? "is-active" : ""}`}
            onClick={() => setSubTab("equipment")}
          >
            Qué se lleva
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "super"}
            className={`segmented-btn ${subTab === "super" ? "is-active" : ""}`}
            onClick={() => setSubTab("super")}
          >
            Súper y Gastos
          </button>
        </div>
      </div>

      {/* SUB-VISTA 1: COCHES */}
      {subTab === "cars" && (
        <div className="clean-stack">
          <div className="bento-grid cars-clean-grid">
            {cars.map((car) => {
              const isDriver = (car.driver_email || "").toLowerCase() === myEmail;
              const isPassenger = (car.passengers || []).some((p) => (p.email || "").toLowerCase() === myEmail);
              const taken = (car.passengers || []).length;
              const total = Number(car.seats || 4);
              const isFull = taken >= total;

              return (
                <article
                  key={car.id}
                  className={`bento-card car-clean-card ${isDriver || isPassenger ? "is-selected-subtle" : ""}`}
                >
                  <div className="car-clean-top">
                    <div>
                      <span className="bento-eyebrow">Coche de {car.driver_name}</span>
                      <h3 className="car-clean-title">{car.vehicle_name || "Auto"}</h3>
                    </div>
                    <span className="mono car-clean-seats">
                      {taken}/{total} lugares
                    </span>
                  </div>

                  <div className="car-clean-meta">
                    <span className="time-badge">Salida: {car.departure_time || "Por confirmar"}</span>
                    <span className="helper-text">{car.departure_zone || "Mérida"}</span>
                  </div>

                  {car.notes && <p className="helper-text" style={{ margin: "4px 0 0" }}>{car.notes}</p>}

                  <div className="car-clean-pax">
                    {(car.passengers || []).length > 0 ? (
                      (car.passengers || []).map((p) => (
                        <span key={p.email} className={`minimal-tag ${p.email.toLowerCase() === myEmail ? "is-accent" : ""}`}>
                          {p.name}
                        </span>
                      ))
                    ) : (
                      <span className="helper-text">Sin pasajeros aún</span>
                    )}
                  </div>

                  <div className="car-clean-footer">
                    {isDriver ? (
                      <span className="helper-text" style={{ fontWeight: 600, color: "var(--accent)" }}>
                        Tú conduces este coche
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={`btn btn-sm ${isPassenger ? "btn-primary" : ""}`}
                        style={{ width: "100%" }}
                        disabled={!canWrite || Boolean(myCar) || (isFull && !isPassenger)}
                        onClick={() => (isRestricted ? onRestrictedAttempt?.() : onToggleCarPassenger(car.id))}
                      >
                        {isPassenger ? "Voy aquí (Bajarme)" : isFull ? "Lleno" : "Subirme a este coche"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            {!myCar && (
              <article className={`bento-card car-clean-card ${isOwnMode ? "is-selected-subtle" : ""}`}>
                <div className="car-clean-top">
                  <div>
                    <span className="bento-eyebrow">Independiente</span>
                    <h3 className="car-clean-title">Llego por mi cuenta</h3>
                  </div>
                  {isOwnMode && <span className="minimal-tag is-accent">Elegido</span>}
                </div>
                <p className="helper-text" style={{ margin: 0 }}>
                  Te mueves directo a Chelem sin ocupar asiento.
                </p>
                <div className="inline-row-sm">
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Hora aprox. (ej. 11:00 AM)"
                    value={ownTime}
                    onChange={(e) => setOwnTime(e.target.value)}
                    disabled={!canWrite}
                    maxLength={32}
                  />
                  <button
                    type="button"
                    className={`btn btn-sm ${isOwnMode ? "btn-primary" : ""}`}
                    disabled={!canWrite}
                    onClick={() => (isRestricted ? onRestrictedAttempt?.() : onSelectOwnTransport(ownTime.trim()))}
                  >
                    {isOwnMode ? "Guardar" : "Elegir"}
                  </button>
                </div>
              </article>
            )}
          </div>

          {canWrite && !isRestricted && (
            <div className="bento-card" style={{ padding: 0 }}>
              <button
                type="button"
                className="minimal-collapse-btn"
                onClick={() => setCarFormOpen((v) => !v)}
              >
                <span>{myCar ? "Editar mi coche (hora, zona, asientos)" : "+ Ofrecer mi coche"}</span>
                <span className="toggle-state-text">{carFormOpen ? "Ocultar" : "Abrir"}</span>
              </button>
              {carFormOpen && (
                <form className="minimal-form-body" onSubmit={handleSaveCar}>
                  <div className="minimal-grid-2">
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Vehículo (ej. Versa gris)"
                      value={vehicleName}
                      onChange={(e) => setVehicleName(e.target.value)}
                    />
                    <input
                      type="number"
                      className="input-field"
                      min={1}
                      max={10}
                      placeholder="Asientos"
                      value={seats}
                      onChange={(e) => setSeats(e.target.value)}
                    />
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Hora de salida (ej. 10:00 AM)"
                      value={departureTime}
                      onChange={(e) => setDepartureTime(e.target.value)}
                    />
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Zona / punto de salida"
                      value={departureZone}
                      onChange={(e) => setDepartureZone(e.target.value)}
                    />
                  </div>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Nota opcional"
                    value={carNotes}
                    onChange={(e) => setCarNotes(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingCar}>
                    {savingCar ? "Guardando..." : "Guardar coche"}
                  </button>
                </form>
              )}
            </div>
          )}

          {unassignedPeople.length > 0 && (
            <p className="helper-text" style={{ margin: "2px 4px" }}>
              Sin transporte aún ({unassignedPeople.length}):{" "}
              <strong style={{ color: "var(--ink)" }}>{unassignedPeople.map((u) => u.name).join(", ")}</strong>
            </p>
          )}
        </div>
      )}

      {/* SUB-VISTA 2: QUÉ SE LLEVA (EQUIPO DEDUPLICADO + JUEGOS, CON TOGGLES) */}
      {subTab === "equipment" && (
        <div className="clean-stack">
          <div className="bento-card minimal-list-card" style={{ padding: 0 }}>
            <button
              type="button"
              className="minimal-collapse-btn"
              onClick={() => setEquipOpen((v) => !v)}
            >
              <span>
                <strong>Equipo y material</strong>{" "}
                <span className="helper-text">({equipmentSupplies.length})</span>
              </span>
              <span className="toggle-state-text">{equipOpen ? "Ocultar" : "Mostrar"}</span>
            </button>

            {equipOpen && (
              <div style={{ padding: "0 18px 14px" }}>
                {equipmentSupplies.length === 0 ? (
                  <p className="helper-text">No hay equipo especial registrado.</p>
                ) : (
                  <div className="hairline-list">
                    {equipmentSupplies.map((s) => {
                      const mine = s.claimers.includes(myEmail);
                      const owners = s.claimers.map((em) => userByEmail.get(em) || em);
                      return (
                        <div key={s.key} className="hairline-row">
                          <div className="hairline-row-info">
                            <strong>{s.name}</strong>
                            <span className="helper-text">
                              {s.sources.join(", ")}
                              {owners.length > 0 ? ` · Lleva: ${owners.join(", ")}` : " · Sin asignar"}
                            </span>
                          </div>
                          <div className="row-actions-inline">
                            {isAdmin && (
                              <button
                                type="button"
                                className="text-danger-btn"
                                onClick={() => handleDeleteEquipmentGroup(s)}
                              >
                                Eliminar
                              </button>
                            )}
                            <button
                              type="button"
                              className={`btn btn-sm ${mine ? "btn-primary" : ""}`}
                              disabled={!canWrite}
                              onClick={() => (isRestricted ? onRestrictedAttempt?.() : onToggleSupplyClaim(s.id))}
                            >
                              {mine ? "Lo llevo" : "Yo lo llevo"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {boardGameActivity && (
            <div className="bento-card minimal-list-card" style={{ padding: 0 }}>
              <button
                type="button"
                className="minimal-collapse-btn"
                onClick={() => setGamesOpen((v) => !v)}
              >
                <span>
                  <strong>Juegos de mesa</strong>{" "}
                  <span className="helper-text">({boardGames.length})</span>
                </span>
                <span className="toggle-state-text">{gamesOpen ? "Ocultar" : "Mostrar"}</span>
              </button>

              {gamesOpen && (
                <div style={{ padding: "0 18px 16px" }}>
                  <div className="hairline-list">
                    {boardGames.map((bg) => {
                      const isMine = (bg.ownerEmail || "").toLowerCase() === myEmail;
                      return (
                        <div key={bg.id} className="hairline-row">
                          <div className="hairline-row-info">
                            <strong>{bg.name}</strong>
                            <span className="helper-text">
                              {bg.ownerName ? `Lleva: ${bg.ownerName}` : "Sin asignar"}
                            </span>
                          </div>
                          <div className="row-actions-inline">
                            {isAdmin && onDeleteBoardGame && (
                              <button
                                type="button"
                                className="text-danger-btn"
                                onClick={() => {
                                  if (window.confirm(`¿Eliminar "${bg.name}"?`)) {
                                    onDeleteBoardGame(boardGameActivity.id, bg.id);
                                  }
                                }}
                              >
                                Eliminar
                              </button>
                            )}
                            <button
                              type="button"
                              className={`btn btn-sm ${isMine ? "btn-primary" : ""}`}
                              disabled={!canWrite}
                              onClick={() =>
                                isRestricted
                                  ? onRestrictedAttempt?.()
                                  : onToggleBoardGameOwner(boardGameActivity.id, bg.id)
                              }
                            >
                              {isMine ? "Lo llevo" : "Yo lo llevo"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {canWrite && !isRestricted && (
                    <form className="inline-row-sm" style={{ marginTop: 12 }} onSubmit={handleAddGame}>
                      <input
                        type="text"
                        className="input-field"
                        placeholder="Agregar otro juego que llevas (ej. Uno, Catan...)"
                        value={newGameName}
                        onChange={(e) => setNewGameName(e.target.value)}
                        maxLength={80}
                      />
                      <button type="submit" className="btn btn-sm" disabled={!newGameName.trim() || addingGame}>
                        + Agregar
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUB-VISTA 3: SÚPER Y GASTOS (SECCIONES COLAPSABLES + ELIMINAR + ESCÁNER) */}
      {subTab === "super" && (
        <div className="clean-stack">
          <div className="bento-card super-summary-strip">
            <div className="super-summary-metrics">
              <div>
                <span className="bento-eyebrow">Total gastado</span>
                <div className="mono super-metric-num">${Math.round(totalSpent).toLocaleString("es-MX")}</div>
              </div>
              <span className="topbar-sep" aria-hidden="true" />
              <div>
                <span className="bento-eyebrow">Cuota aprox.</span>
                <div className="mono super-metric-num">~${Math.round(perPerson).toLocaleString("es-MX")}</div>
              </div>
              <span className="topbar-sep" aria-hidden="true" />
              <div>
                <span className="bento-eyebrow">Faltan por comprar</span>
                <div className="mono super-metric-num">
                  {Math.max(0, totalSuperItems - checkedSuperCount)} / {totalSuperItems}
                </div>
              </div>
            </div>

            {canShop && (
              <div className="super-admin-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: "none" }}
                  onChange={handleReceiptPick}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={scanning}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {scanning ? "Leyendo ticket..." : "Subir ticket"}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setExpenseFormOpen((v) => !v)}
                >
                  + Registrar gasto
                </button>
                {isAdmin && (
                  <button type="button" className="btn btn-sm" onClick={handleCopySuperList}>
                    Copiar faltantes
                  </button>
                )}
              </div>
            )}
          </div>

          {scanResult && (
            <div className="bento-card" style={{ padding: "12px 14px", borderColor: "var(--accent)" }}>
              <strong style={{ fontSize: "0.86rem" }}>
                {scanResult.source === "gemini"
                  ? `Ticket leído (${scanResult.store}) · $${scanResult.total_mxn} MXN · ${scanResult.matched_supply_ids?.length || 0} artículos descontados de la lista`
                  : scanResult.reason}
              </strong>
            </div>
          )}

          {canShop && expenseFormOpen && (
            <form className="bento-card minimal-form-body" onSubmit={handleCreateExpense}>
              <span className="bento-eyebrow">Registrar gasto del súper</span>
              <div className="minimal-grid-2">
                <input
                  type="text"
                  className="input-field"
                  placeholder="Concepto (ej. Súper Chedraui / Hielo)"
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  required
                />
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  className="input-field"
                  placeholder="Monto MXN"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  required
                />
              </div>
              <input
                type="text"
                className="input-field"
                placeholder="Detalle opcional"
                value={expNotes}
                onChange={(e) => setExpNotes(e.target.value)}
              />

              {pendingSuperItems.length > 0 && (
                <div>
                  <span className="helper-text" style={{ display: "block", marginBottom: 6 }}>
                    Marca lo que ya compraste (se descontará de la lista del súper):
                  </span>
                  <div className="inline-titles-list">
                    {pendingSuperItems.map((it) => {
                      const picked = expBoughtIds.includes(it.id);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          className={`filter-chip ${picked ? "is-active" : ""}`}
                          onClick={() =>
                            setExpBoughtIds((prev) =>
                              prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                            )
                          }
                        >
                          {picked ? "✓ " : ""}{it.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingExp}>
                  {savingExp ? "Guardando..." : "Guardar gasto y descontar"}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setExpenseFormOpen(false)}>
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {/* Lista del Súper agrupada por secciones COLAPSABLES */}
          <div className="bento-card minimal-list-card">
            <div className="minimal-card-head">
              <div>
                <span className="bento-eyebrow">Compras del viernes</span>
                <h3 style={{ margin: "2px 0 0", fontSize: "1rem" }}>Lista del Súper por sección</h3>
              </div>
              <span className="helper-text">Toca una sección para desplegar</span>
            </div>

            {isAdmin && (
              <form className="inline-row-sm" style={{ marginBottom: 14 }} onSubmit={handleAddSuperItem}>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Agregar básico (ej. Hielo, Bolsas de basura...)"
                  value={newSuperName}
                  onChange={(e) => setNewSuperName(e.target.value)}
                  maxLength={100}
                />
                <input
                  type="text"
                  className="input-field"
                  style={{ maxWidth: 96 }}
                  placeholder="Cant."
                  value={newSuperQty}
                  onChange={(e) => setNewSuperQty(e.target.value)}
                  maxLength={30}
                />
                <button type="submit" className="btn btn-sm" disabled={!newSuperName.trim() || addingSuper}>
                  + Agregar
                </button>
              </form>
            )}

            <div className="super-accordion-list">
              {superGroups.map((g) => {
                const isOpen = Boolean(openSuperCats[g.category]);
                const doneInCat = g.items.filter((it) => checkedSet.has(it.id)).length;
                return (
                  <div key={g.category} className="super-accordion-item">
                    <button
                      type="button"
                      className="super-accordion-trigger"
                      onClick={() => toggleSuperCat(g.category)}
                    >
                      <span className="super-section-title" style={{ margin: 0 }}>
                        {g.category}{" "}
                        <span className="mono" style={{ fontWeight: 600 }}>
                          ({doneInCat}/{g.items.length})
                        </span>
                      </span>
                      <span className="toggle-state-text">{isOpen ? "Ocultar" : "Mostrar"}</span>
                    </button>

                    {isOpen && (
                      <div className="hairline-list" style={{ paddingBottom: 6 }}>
                        {g.items.map((it) => {
                          const bought = checkedSet.has(it.id);
                          return (
                            <div
                              key={it.id}
                              className={`hairline-row super-thin-row ${bought ? "is-bought" : ""}`}
                            >
                              <div
                                className={`super-thin-left ${canShop ? "is-clickable" : ""}`}
                                onClick={() => canShop && handleToggleSuperCheck(it.id)}
                                role={canShop ? "button" : undefined}
                                tabIndex={canShop ? 0 : undefined}
                                onKeyDown={(e) => {
                                  if (canShop && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    handleToggleSuperCheck(it.id);
                                  }
                                }}
                              >
                                <span className={`thin-check-dot ${bought ? "is-checked" : ""}`}>
                                  {bought ? "✓" : ""}
                                </span>
                                <span className="super-thin-name">{it.name}</span>
                                {it.qty_hint && <span className="helper-text">· {it.qty_hint}</span>}
                              </div>

                              <div className="row-actions-inline">
                                <span className="helper-text super-thin-src">{it.sourceTitle}</span>
                                {isAdmin && onDeleteSupply && (
                                  <button
                                    type="button"
                                    className="text-danger-btn"
                                    onClick={() => {
                                      if (window.confirm(`¿Eliminar "${it.name}" de la lista del súper?`)) {
                                        onDeleteSupply(it.id);
                                      }
                                    }}
                                  >
                                    Eliminar
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gastos registrados (colapsable) */}
          {expenses.length > 0 && (
            <div className="bento-card minimal-list-card" style={{ padding: 0 }}>
              <button
                type="button"
                className="minimal-collapse-btn"
                onClick={() => setExpensesOpen((v) => !v)}
              >
                <span>
                  <strong>Gastos registrados</strong>{" "}
                  <span className="helper-text">({expenses.length})</span>
                </span>
                <span className="toggle-state-text">{expensesOpen ? "Ocultar" : "Mostrar"}</span>
              </button>
              {expensesOpen && (
                <div className="hairline-list" style={{ padding: "0 18px 14px" }}>
                  {expenses.map((exp) => (
                    <div key={exp.id} className="hairline-row">
                      <div className="hairline-row-info">
                        <strong>{exp.title}</strong>
                        <span className="helper-text">
                          {exp.paid_by_name || exp.paid_by_email}
                          {exp.notes ? ` · ${exp.notes}` : ""}
                        </span>
                      </div>
                      <div className="row-actions-inline">
                        <span className="mono" style={{ fontWeight: 700 }}>
                          ${Number(exp.amount_mxn).toLocaleString("es-MX")}
                        </span>
                        {(isAdmin || (exp.paid_by_email || "").toLowerCase() === myEmail) && (
                          <button
                            type="button"
                            className="text-danger-btn"
                            onClick={() => {
                              if (window.confirm(`¿Eliminar gasto "${exp.title}"?`)) {
                                onDeleteExpense(exp.id);
                              }
                            }}
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {onNavigateTab && (
        <div className="flow-next-strip">
          <button type="button" className="btn btn-primary flow-next-cta" onClick={() => onNavigateTab("group")}>
            Continuar a 3 · El Grupo →
          </button>
        </div>
      )}
    </section>
  );
}
