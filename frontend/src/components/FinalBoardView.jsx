import React, { useMemo, useRef, useState } from "react";
import {
  Download,
  Pencil,
  Check,
  Clock,
  MapPin,
  CarFront,
  ShoppingCart,
  Backpack,
  Users,
  Share2,
  X,
  Lock
} from "lucide-react";
import RobotAvatar from "./RobotAvatar";
import {
  evaluateAllPeopleProgress,
  getPersonSuppliesSummary,
  getPersonTravelLine,
  getPersonUnifiedProgress
} from "../lib/person_progress";
import { buildSupermarketGroups, isEquipmentSupply } from "../lib/countdown";
import { generateCombinedSummaryPng, sharePreviewImage } from "../lib/summary_image";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";

export default function FinalBoardView({
  bootstrap,
  theme,
  canWrite,
  onEditStep
}) {
  const myEmail = (bootstrap.me?.email || "").toLowerCase();
  const myName = bootstrap.me?.name || "Invitado";
  const isAdmin = bootstrap.me?.role === "admin";
  const users = bootstrap.users || [];
  const activities = (bootstrap.activities || []).filter((a) => a.decision_status !== "cancelled");
  const cars = bootstrap.cars || [];

  const [exporting, setExporting] = useState(false);
  const [exportPreview, setExportPreview] = useState(null);
  const myAvatarRef = useRef(null);

  useBodyScrollLock(Boolean(exportPreview));

  const progressMap = useMemo(() => evaluateAllPeopleProgress(bootstrap), [bootstrap]);
  const myUserRow = useMemo(
    () => users.find((u) => (u.email || "").toLowerCase() === myEmail) || null,
    [users, myEmail]
  );
  const myProg = progressMap.get(myEmail);
  const myUnified = useMemo(
    () => getPersonUnifiedProgress(myUserRow || { email: myEmail }, bootstrap),
    [myUserRow, myEmail, bootstrap]
  );
  const myColor = myUserRow?.aura_color || myProg?.memberColor || "#4F46E5";
  const myTitle = myUserRow?.custom_title || myProg?.activeTitle?.label || "Viajero de Chelem";
  const myTravel = useMemo(() => getPersonTravelLine(myEmail, bootstrap), [myEmail, bootstrap]);
  const myItems = useMemo(() => getPersonSuppliesSummary(myEmail, bootstrap), [myEmail, bootstrap]);

  const myPlans = useMemo(
    () =>
      activities
        .filter((a) => (a.votes || []).includes(myEmail) || (a.responsible_email || "").toLowerCase() === myEmail)
        .map((a) => ({
          id: a.id,
          title: a.title,
          approx_time: a.approx_time || "",
          isResponsible: (a.responsible_email || "").toLowerCase() === myEmail
        })),
    [activities, myEmail]
  );

  const confirmedActivities = useMemo(
    () => activities.filter((a) => a.decision_status === "confirmed"),
    [activities]
  );
  const proposedActivities = useMemo(
    () => activities.filter((a) => a.decision_status !== "confirmed"),
    [activities]
  );

  const superGroups = useMemo(() => buildSupermarketGroups(bootstrap), [bootstrap]);
  const equipmentList = useMemo(() => {
    const userByEmail = new Map(users.map((u) => [(u.email || "").toLowerCase(), u.name]));
    const items = [];
    (bootstrap.supplies || [])
      .filter((s) => isEquipmentSupply(s))
      .forEach((s) => {
        const owners = (s.claimers || []).map((em) => userByEmail.get(em.toLowerCase()) || em);
        items.push({ id: `sup_${s.id}`, name: s.name, owners });
      });
    activities.forEach((a) => {
      (a.metadata?.boardGames || []).forEach((bg) => {
        items.push({
          id: `bg_${a.id}_${bg.id}`,
          name: `${bg.name} (Juego)`,
          owners: bg.ownerName ? [bg.ownerName] : []
        });
      });
    });
    return items;
  }, [bootstrap.supplies, activities, users]);

  const activeUsers = useMemo(() => users.filter((u) => u.attendance !== "declined"), [users]);
  const groupVotedCount = useMemo(
    () =>
      activeUsers.filter((u) => {
        const em = (u.email || "").toLowerCase();
        return activities.some(
          (a) => (a.votes || []).includes(em) || (a.downvotes || []).includes(em)
        );
      }).length,
    [activeUsers, activities]
  );

  const ownTransportPeople = useMemo(
    () =>
      activeUsers.filter(
        (u) =>
          u.robot_config?._meta?.transport_mode === "own" &&
          !cars.some(
            (c) =>
              (c.driver_email || "").toLowerCase() === (u.email || "").toLowerCase() ||
              (c.passengers || []).some((p) => (p.email || "").toLowerCase() === (u.email || "").toLowerCase())
          )
      ),
    [activeUsers, cars]
  );

  const handleDownload = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const svgEl = myAvatarRef.current?.querySelector("svg") || null;
      await generateCombinedSummaryPng({
        name: myName,
        titleLabel: myTitle,
        accentColor: myColor,
        statusLabel: myUnified.statusLabel,
        progressPct: myUnified.pct,
        travelLine: myTravel,
        myItems,
        myPlans,
        groupVotedCount,
        groupTotalCount: activeUsers.length,
        confirmedPlansCount: confirmedActivities.length,
        avatarSvgEl: svgEl,
        theme,
        onFallbackPreview: (preview) => setExportPreview(preview)
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="final-board" aria-label="Tablero Final Posada 2026">
      {!canWrite && !isAdmin && (
        <div className="closed-banner">
          <Lock size={15} />
          <span>Votaciones cerradas · Así quedó el plan definitivo para Chelem 2026.</span>
        </div>
      )}

      {/* Tarjeta personal arriba */}
      <div className="final-hero-card" style={{ borderTop: `4px solid ${myColor}` }}>
        <div className="final-hero-left">
          <div className="pusio-avatar-ring is-sm" ref={myAvatarRef} style={{ borderColor: myColor }}>
            <RobotAvatar config={myUserRow?.robot_config} seed={myName} size={76} />
          </div>
          <div>
            <span className="unified-status-pill" style={{ background: `${myColor}1a`, color: myColor }}>
              {myUnified.statusLabel} · {myUnified.pct}%
            </span>
            <h1 className="final-hero-name">{myName}</h1>
            <span className="pusio-active-title-badge is-sm" style={{ background: myColor }}>
              {myTitle}
            </span>
          </div>
        </div>

        <div className="final-hero-meta">
          <div>
            <span className="summary-mini-label">Tu transporte</span>
            <p className="final-meta-val">{myTravel}</p>
          </div>
          <div>
            <span className="summary-mini-label">Lo que llevas</span>
            <p className="final-meta-val">
              {myItems.length > 0 ? myItems.map((i) => i.name).join(", ") : "Sin equipo asignado (súper cubierto)"}
            </p>
          </div>
        </div>

        <div className="final-hero-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ background: myColor, borderColor: myColor }}
            onClick={handleDownload}
            disabled={exporting}
          >
            <Download size={15} />
            <span>{exporting ? "Generando..." : "Descargar mi resumen (PNG)"}</span>
          </button>
          {(canWrite || isAdmin) && (
            <button type="button" className="btn btn-sm" onClick={() => onEditStep(1)}>
              <Pencil size={14} />
              <span>Editar mis pasos</span>
            </button>
          )}
        </div>
      </div>

      {/* Plan confirmado y responsables */}
      <div className="final-section-card">
        <div className="final-section-head">
          <h2>Plan definido ({confirmedActivities.length} aprobados)</h2>
          {(canWrite || isAdmin) && (
            <button type="button" className="resp-link-btn" onClick={() => onEditStep(1)}>
              Cambiar votos
            </button>
          )}
        </div>

        <div className="final-plan-list">
          {confirmedActivities.map((a) => (
            <div key={a.id} className="final-plan-row">
              <div>
                <strong>{a.title}</strong>
                <div className="final-plan-sub">
                  {a.approx_time && (
                    <span>
                      <Clock size={12} /> {a.approx_time}
                    </span>
                  )}
                  <span>
                    {a.responsible_name
                      ? `★ A cargo: ${a.responsible_name}`
                      : "⚠ Sin responsable"}
                  </span>
                </div>
              </div>
              <span className="status-chip is-ok">
                <Check size={12} /> Va
              </span>
            </div>
          ))}

          {proposedActivities.length > 0 && (
            <div className="final-pending-note">
              En votación ({proposedActivities.length}): {proposedActivities.map((a) => a.title).join(" · ")}
            </div>
          )}
        </div>
      </div>

      {/* Caravana y salidas */}
      <div className="final-section-card">
        <div className="final-section-head">
          <h2>
            <CarFront size={17} style={{ verticalAlign: "-3px", marginRight: 6 }} />
            Caravana y horarios de salida
          </h2>
          {(canWrite || isAdmin) && (
            <button type="button" className="resp-link-btn" onClick={() => onEditStep(2)}>
              Cambiar coche
            </button>
          )}
        </div>

        <div className="final-cars-grid">
          {cars.map((c) => (
            <div key={c.id} className="final-car-box">
              <div className="final-car-top">
                <strong>{c.driver_name}</strong>
                <span className="mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                  {(c.passengers || []).length}/{c.seats}
                </span>
              </div>
              <div className="final-plan-sub">
                <span><Clock size={12} /> {c.departure_time || "Por confirmar"}</span>
                <span><MapPin size={12} /> {c.departure_zone || "Mérida"}</span>
              </div>
              <div className="car-pax-row" style={{ marginTop: 6 }}>
                {(c.passengers || []).length > 0 ? (
                  (c.passengers || []).map((p) => (
                    <span key={p.email} className="pax-chip">{p.name}</span>
                  ))
                ) : (
                  <span className="helper-text">Solo conductor</span>
                )}
              </div>
            </div>
          ))}
          {ownTransportPeople.length > 0 && (
            <div className="final-car-box">
              <strong>Llegan por su cuenta</strong>
              <div className="car-pax-row" style={{ marginTop: 6 }}>
                {ownTransportPeople.map((u) => (
                  <span key={u.email} className="pax-chip">
                    {u.name}
                    {u.robot_config?._meta?.transport_time ? ` (${u.robot_config._meta.transport_time})` : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Qué se llevará (Súper cubierto por organizador + Equipo del grupo) */}
      <div className="final-two-col">
        <div className="final-section-card">
          <div className="final-section-head">
            <h2>
              <ShoppingCart size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />
              Compras del Súper (Viernes)
            </h2>
          </div>
          <p className="helper-text" style={{ marginBottom: 10 }}>
            Esto lo compra el organizador el viernes con base en lo aprobado:
          </p>
          {superGroups.map((g) => (
            <div key={g.category} className="super-readonly-group">
              <span className="super-cat-label">{g.category}</span>
              <div className="super-readonly-chips">
                {g.items.map((it) => (
                  <span key={it.id} className="pax-chip">
                    {it.name}{it.qty_hint ? ` (${it.qty_hint})` : ""}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="final-section-card">
          <div className="final-section-head">
            <h2>
              <Backpack size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />
              Equipo y Juegos del Grupo
            </h2>
          </div>
          {equipmentList.length === 0 ? (
            <p className="helper-text">Sin equipo especial registrado.</p>
          ) : (
            <div className="final-plan-list">
              {equipmentList.map((eq) => (
                <div key={eq.id} className="final-plan-row">
                  <span>{eq.name}</span>
                  <span className="helper-text" style={{ fontWeight: 600 }}>
                    {eq.owners.length > 0 ? eq.owners.join(", ") : "Sin asignar"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Estado del grupo */}
      <div className="final-section-card">
        <div className="final-section-head">
          <h2>
            <Users size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            El Grupo ({groupVotedCount}/{activeUsers.length} ya votaron)
          </h2>
        </div>
        <div className="final-group-grid">
          {users.map((u) => {
            const em = (u.email || "").toLowerCase();
            const prog = progressMap.get(em);
            const uni = getPersonUnifiedProgress(u, bootstrap);
            const col = u.aura_color || prog?.memberColor || "#4F46E5";
            const title = u.custom_title || prog?.activeTitle?.label || "Viajero";
            return (
              <div key={em} className="final-member-card">
                <div className="pusio-avatar-ring is-xs" style={{ borderColor: col }}>
                  <RobotAvatar config={u.robot_config} seed={u.name} size={44} />
                </div>
                <div className="final-member-info">
                  <strong>{u.name}</strong>
                  <span className="final-member-title" style={{ color: col }}>{title}</span>
                  <span className="helper-text">{uni.statusLabel}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {exportPreview && (
        <div className="overlay-backdrop" role="dialog" aria-modal="true" onClick={() => setExportPreview(null)}>
          <div className="modal-panel export-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Tu tarjeta está lista</h3>
              <button type="button" className="icon-btn" onClick={() => setExportPreview(null)} aria-label="Cerrar">
                <X size={16} />
              </button>
            </div>
            <p className="helper-text" style={{ marginBottom: 10 }}>
              Toca <strong>Compartir / Guardar</strong> o mantén presionada la imagen para guardarla en tu galería.
            </p>
            <img
              src={exportPreview.dataUrl}
              alt="Resumen Pusio.26"
              className="export-preview-img"
              style={{ WebkitTouchCallout: "default" }}
            />
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              {exportPreview.canShare && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => sharePreviewImage(exportPreview)}
                >
                  <Share2 size={14} /> Compartir / Guardar
                </button>
              )}
              <a
                href={exportPreview.dataUrl}
                download={exportPreview.filename}
                className="btn btn-sm"
              >
                <Download size={14} /> Descargar PNG
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
