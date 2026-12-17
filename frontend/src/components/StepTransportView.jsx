import React, { useMemo, useState, useEffect } from "react";
import { CarFront, Clock, MapPin, Users, Check, ArrowRight, ArrowLeft, Navigation, ChevronDown, ChevronUp } from "lucide-react";

export default function StepTransportView({
  bootstrap,
  canWrite,
  isRestricted,
  onTogglePassenger,
  onSelectOwnTransport,
  onUpsertCar,
  onBack,
  onNext,
  onRestrictedAttempt
}) {
  const myEmail = (bootstrap.me?.email || "").toLowerCase();
  const isAdmin = bootstrap.me?.role === "admin";
  const cars = bootstrap.cars || [];
  const users = bootstrap.users || [];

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
  const [ownTime, setOwnTime] = useState(meta.transport_time || "");
  const [savingOwn, setSavingOwn] = useState(false);

  const [carFormOpen, setCarFormOpen] = useState(false);
  const [vehicleName, setVehicleName] = useState(myCar?.vehicle_name || "");
  const [seats, setSeats] = useState(myCar?.seats || 4);
  const [departureZone, setDepartureZone] = useState(myCar?.departure_zone || "Mérida");
  const [departureTime, setDepartureTime] = useState(myCar?.departure_time || "10:00 AM");
  const [notes, setNotes] = useState(myCar?.notes || "");
  const [savingCar, setSavingCar] = useState(false);

  useEffect(() => {
    if (meta.transport_time) setOwnTime(meta.transport_time);
  }, [meta.transport_time]);

  // Quiénes aún no tienen transporte definido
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

  const handleOwnSelect = async () => {
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    if (myCar) return;
    setSavingOwn(true);
    try {
      await onSelectOwnTransport(ownTime.trim());
    } finally {
      setSavingOwn(false);
    }
  };

  const handleCarSave = async (e) => {
    e.preventDefault();
    if (isRestricted) {
      onRestrictedAttempt?.();
      return;
    }
    setSavingCar(true);
    try {
      await onUpsertCar({
        seats: Number(seats) || 4,
        vehicle_name: vehicleName.trim() || "Auto",
        departure_zone: departureZone.trim() || "Mérida",
        departure_time: departureTime.trim() || "Por confirmar",
        notes: notes.trim()
      });
      setCarFormOpen(false);
    } finally {
      setSavingCar(false);
    }
  };

  return (
    <section className="guided-section" aria-label="Paso 2: Tu Transporte">
      <div className="guided-header">
        <span className="bento-eyebrow">Paso 2 de 3 · Caravana</span>
        <h1 className="guided-title">¿Con quién te vas y a qué hora salen?</h1>
        <p className="guided-subtitle">
          Elige tu coche para confirmar tu lugar y horario de salida, o marca que llegas por tu cuenta.
        </p>
      </div>

      <div className="cars-grid">
        {cars.map((car) => {
          const isDriver = (car.driver_email || "").toLowerCase() === myEmail;
          const isPassenger = (car.passengers || []).some((p) => (p.email || "").toLowerCase() === myEmail);
          const taken = (car.passengers || []).length;
          const total = Number(car.seats || 4);
          const isFull = taken >= total;

          return (
            <article key={car.id} className={`car-select-card ${isDriver || isPassenger ? "is-selected" : ""}`}>
              <div className="car-select-head">
                <div>
                  <span className="car-driver-label">Coche de {car.driver_name}</span>
                  <h3 className="car-vehicle-title">{car.vehicle_name || "Auto"}</h3>
                </div>
                <span className="mono car-seats-pill">
                  <Users size={13} /> {taken}/{total}
                </span>
              </div>

              <div className="car-meta-pills">
                <span className="car-meta-item is-time">
                  <Clock size={13} /> {car.departure_time || "Hora por confirmar"}
                </span>
                <span className="car-meta-item">
                  <MapPin size={13} /> {car.departure_zone || "Mérida"}
                </span>
              </div>

              {car.notes && <p className="helper-text" style={{ margin: "6px 0 0" }}>{car.notes}</p>}

              <div className="car-pax-row">
                {(car.passengers || []).length > 0 ? (
                  (car.passengers || []).map((p) => (
                    <span key={p.email} className={`pax-chip ${p.email.toLowerCase() === myEmail ? "is-me" : ""}`}>
                      {p.name}
                    </span>
                  ))
                ) : (
                  <span className="helper-text">Aún sin pasajeros</span>
                )}
              </div>

              <div className="car-select-action">
                {isDriver ? (
                  <span className="car-role-badge">
                    <Check size={14} /> Tú conduces este coche
                  </span>
                ) : (
                  <button
                    type="button"
                    className={`btn btn-sm ${isPassenger ? "btn-primary" : ""}`}
                    style={{ width: "100%" }}
                    disabled={(!canWrite && !isAdmin) || Boolean(myCar) || (isFull && !isPassenger)}
                    onClick={() => (isRestricted ? onRestrictedAttempt?.() : onTogglePassenger(car.id))}
                  >
                    {isPassenger
                      ? "✓ Voy en este coche (toca para bajarme)"
                      : isFull
                      ? "Coche lleno"
                      : "Subirme a este coche"}
                  </button>
                )}
              </div>
            </article>
          );
        })}

        {/* Tarjeta: Llego por mi cuenta */}
        {!myCar && (
          <article className={`car-select-card own-transport-card ${isOwnMode ? "is-selected" : ""}`}>
            <div className="car-select-head">
              <div>
                <span className="car-driver-label">Opción independiente</span>
                <h3 className="car-vehicle-title">
                  <Navigation size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  Llego por mi cuenta
                </h3>
              </div>
              {isOwnMode && (
                <span className="status-chip is-ok">
                  <Check size={12} /> Seleccionado
                </span>
              )}
            </div>
            <p className="helper-text" style={{ margin: "4px 0 10px" }}>
              Si te mueves directo a Chelem sin ocupar asiento en la caravana.
            </p>
            <div className="own-time-row">
              <input
                type="text"
                className="input-field"
                placeholder="Hora aprox. (opcional, ej. 11:00 AM)"
                value={ownTime}
                onChange={(e) => setOwnTime(e.target.value)}
                disabled={!canWrite && !isAdmin}
                maxLength={32}
              />
              <button
                type="button"
                className={`btn btn-sm ${isOwnMode ? "btn-primary" : ""}`}
                disabled={(!canWrite && !isAdmin) || savingOwn}
                onClick={handleOwnSelect}
              >
                {savingOwn ? "Guardando..." : isOwnMode ? "Actualizar hora" : "Elegir esta opción"}
              </button>
            </div>
          </article>
        )}
      </div>

      {/* Registrar / editar mi propio coche (colapsable) */}
      {(canWrite || isAdmin) && !isRestricted && (
        <div className="collapsible-block">
          <button
            type="button"
            className="collapsible-trigger"
            onClick={() => setCarFormOpen((v) => !v)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <CarFront size={16} />
              <strong>{myCar ? "Editar datos de mi coche (hora, zona, asientos)" : "Ofrecer mi coche para la caravana"}</strong>
            </span>
            {carFormOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {carFormOpen && (
            <form className="car-edit-form" onSubmit={handleCarSave}>
              <div className="form-grid-2">
                <label className="field-label">
                  Vehículo
                  <input
                    type="text"
                    className="input-field"
                    value={vehicleName}
                    onChange={(e) => setVehicleName(e.target.value)}
                    placeholder="Ej. Versa gris"
                  />
                </label>
                <label className="field-label">
                  Asientos disponibles
                  <input
                    type="number"
                    className="input-field"
                    min={1}
                    max={10}
                    value={seats}
                    onChange={(e) => setSeats(e.target.value)}
                  />
                </label>
                <label className="field-label">
                  Hora de salida
                  <input
                    type="text"
                    className="input-field"
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    placeholder="Ej. 10:00 AM"
                  />
                </label>
                <label className="field-label">
                  Punto / Zona de salida
                  <input
                    type="text"
                    className="input-field"
                    value={departureZone}
                    onChange={(e) => setDepartureZone(e.target.value)}
                    placeholder="Ej. Altabrisa / Norte"
                  />
                </label>
              </div>
              <label className="field-label">
                Nota (opcional)
                <input
                  type="text"
                  className="input-field"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Paso por periférico"
                />
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingCar}>
                {savingCar ? "Guardando..." : "Guardar mi coche"}
              </button>
            </form>
          )}
        </div>
      )}

      {unassignedPeople.length > 0 && (
        <div className="unassigned-strip">
          <span className="unassigned-label">Aún sin transporte ({unassignedPeople.length}):</span>
          <div className="unassigned-names">
            {unassignedPeople.map((u) => (
              <span key={u.email} className="unassigned-pill">{u.name}</span>
            ))}
          </div>
        </div>
      )}

      <div className="guided-footer-bar is-split">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Volver al Plan</span>
        </button>
        <button type="button" className="btn btn-primary guided-next-btn" onClick={onNext}>
          <span>Ir a Tu Pus.io y Resumen</span>
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}
