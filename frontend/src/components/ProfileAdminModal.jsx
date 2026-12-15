import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Award,
  Palette,
  ChevronRight,
  Check,
  Lock,
  Download,
  ShoppingBag,
  Sparkles,
  CarFront,
  Layers
} from "lucide-react";
import PersonProgressRing from "./PersonProgressRing";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import { EDITORIAL_SWATCHES } from "../lib/bottts";
import { downloadSummaryCardPng, downloadGroupSummaryPng, tryNativeFileShare } from "../lib/summary_image";
import { getDaysToChelem } from "../lib/theme";
import {
  TITLE_CATALOG,
  TITLE_RANK_META,
  evaluateAllPeopleProgress,
  getPersonSuppliesSummary,
  getPersonTravelLine,
  getTakenTitleMap
} from "../lib/person_progress";

const RANK_ORDER = ["legacy", "master", "distinguished", "notable", "base"];

const ATTENDANCE_TEXT = {
  confirmed: "Confirmado",
  seen: "Visto",
  pending: "Pendiente",
  declined: "No voy"
};

export default function ProfileAdminModal({
  open,
  bootstrap,
  onClose,
  onUpdateAttendance,
  onSaveCustomTitle,
  onOpenRobotStudio,
  onAdminChangeRole,
  onFetchAuditLog,
  onRestrictedAttempt,
  onCopySuccess
}) {
  const [tab, setTab] = useState("me"); // 'me' | 'global' | 'admin'
  const [titlesOpen, setTitlesOpen] = useState(false);
  const [suppliesOpen, setSuppliesOpen] = useState(true);
  const [openRank, setOpenRank] = useState(null);
  const [savingTitleId, setSavingTitleId] = useState("");
  const [draftAura, setDraftAura] = useState("#E11D48");
  const [auditEntries, setAuditEntries] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [exportPreview, setExportPreview] = useState(null);
  const avatarWrapRef = useRef(null);
  const auraTimerRef = useRef(null);
  const lastSavedAuraRef = useRef("");
  const pendingAuraRef = useRef(null);
  const onSaveCustomTitleRef = useRef(onSaveCustomTitle);
  onSaveCustomTitleRef.current = onSaveCustomTitle;

  const closeExportPreview = useCallback(() => {
    setExportPreview((prev) => {
      if (prev && prev.objectUrl) {
        try {
          URL.revokeObjectURL(prev.objectUrl);
        } catch {
          // ignore
        }
      }
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (exportPreview && exportPreview.objectUrl) {
        try {
          URL.revokeObjectURL(exportPreview.objectUrl);
        } catch {
          // ignore
        }
      }
    };
  }, [exportPreview]);

  const me = bootstrap?.me;
  const myEmail = (me?.email || "").toLowerCase();
  const isAdmin = me?.role === "admin";
  const isRestricted = me?.role === "restricted_voter";
  const users = bootstrap?.users || [];
  const activities = bootstrap?.activities || [];
  const supplies = bootstrap?.supplies || [];
  const cars = bootstrap?.cars || [];
  const settlement = bootstrap?.settlement || {};

  const myUser = useMemo(
    () => users.find((u) => (u.email || "").toLowerCase() === myEmail) || null,
    [users, myEmail]
  );
  const myProgress = useMemo(() => {
    if (!bootstrap) return null;
    return evaluateAllPeopleProgress(bootstrap).get(myEmail) || null;
  }, [bootstrap, myEmail]);
  const takenMap = useMemo(() => getTakenTitleMap(users), [users]);
  const unlockedSet = useMemo(
    () => new Set((myProgress?.unlockedTitles || []).map((t) => t.id)),
    [myProgress]
  );

  const myBalance = useMemo(
    () => (settlement.balances || []).find((b) => (b.email || "").toLowerCase() === myEmail) || null,
    [settlement.balances, myEmail]
  );

  const activityById = useMemo(() => {
    const m = new Map();
    activities.forEach((a) => m.set(a.id, a));
    return m;
  }, [activities]);

  const myResponsible = useMemo(
    () =>
      activities.filter(
        (a) => (a.responsible_email || "").toLowerCase() === myEmail && a.decision_status !== "cancelled"
      ),
    [activities, myEmail]
  );

  const myVoted = useMemo(
    () => activities.filter((a) => (a.votes || []).includes(myEmail) && a.decision_status !== "cancelled"),
    [activities, myEmail]
  );

  const mySupplies = useMemo(() => getPersonSuppliesSummary(myEmail, bootstrap), [myEmail, bootstrap]);
  const myTravelLine = useMemo(() => getPersonTravelLine(myEmail, bootstrap), [myEmail, bootstrap]);

  const flushPendingAura = useCallback(async () => {
    if (auraTimerRef.current) {
      clearTimeout(auraTimerRef.current);
      auraTimerRef.current = null;
    }
    const nextHex = pendingAuraRef.current;
    pendingAuraRef.current = null;
    if (
      !nextHex ||
      isRestricted ||
      lastSavedAuraRef.current.toLowerCase() === nextHex.toLowerCase()
    ) {
      return;
    }
    const ok = await onSaveCustomTitleRef.current?.({ aura_color: nextHex });
    if (ok) {
      lastSavedAuraRef.current = nextHex;
    }
  }, [isRestricted]);

  useEffect(() => {
    const nextAura = myUser?.aura_color || "#E11D48";
    setDraftAura(nextAura);
    lastSavedAuraRef.current = nextAura;
    pendingAuraRef.current = null;
  }, [myUser?.aura_color, open]);

  useEffect(() => {
    return () => {
      void flushPendingAura();
    };
  }, [flushPendingAura]);

  const mySuppliesEstTotal = useMemo(
    () => mySupplies.reduce((acc, s) => acc + (s.estShare || 0), 0),
    [mySupplies]
  );

  const titlesByRank = useMemo(() => {
    return RANK_ORDER.map((rankKey) => {
      const allInRank = TITLE_CATALOG.filter((t) => t.rank === rankKey);
      const unlocked = allInRank.filter((t) => unlockedSet.has(t.id));
      const locked = allInRank.filter((t) => !unlockedSet.has(t.id));
      return {
        rankKey,
        meta: TITLE_RANK_META[rankKey],
        unlockedCount: unlocked.length,
        totalCount: allInRank.length,
        items: [...unlocked, ...locked]
      };
    });
  }, [unlockedSet]);

  useEffect(() => {
    if (!open) return;
    setTab("me");
    setTitlesOpen(false);
    setSuppliesOpen(true);
    setOpenRank(null);
  }, [open]);

  useBodyScrollLock(open && Boolean(me));

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (exportPreview) {
        e.stopPropagation();
        closeExportPreview();
        return;
      }
      void flushPendingAura();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, exportPreview, closeExportPreview, flushPendingAura, onClose]);

  if (!open || !me) return null;

  const activeLabelLower = (myProgress?.activeTitle?.label || "").toLowerCase();
  const confirmedUsers = users.filter((u) => u.attendance === "confirmed").length;
  const confirmedActs = activities.filter((a) => a.decision_status === "confirmed");
  const totalSeats = cars.reduce((acc, c) => acc + (Number(c.seats) || 0), 0);
  const usedSeats = cars.reduce((acc, c) => acc + (c.passengers || []).length, 0);
  const netAmt = Math.round(myBalance?.net_balance_mxn || 0);
  const balanceText =
    netAmt > 0 ? `Te deben $${netAmt}` : netAmt < 0 ? `Debes $${Math.abs(netAmt)}` : "Al corriente";

  async function handleEquipTitle(titleLabel, keyId) {
    if (isRestricted) {
      onRestrictedAttempt();
      return;
    }
    setSavingTitleId(keyId);
    try {
      await onSaveCustomTitle({ custom_title: titleLabel });
    } finally {
      setSavingTitleId("");
    }
  }

  async function handleLoadAudit() {
    setLoadingAudit(true);
    try {
      const res = await onFetchAuditLog();
      if (res && Array.isArray(res.entries)) setAuditEntries(res.entries);
    } catch {
      setAuditEntries([]);
    } finally {
      setLoadingAudit(false);
    }
  }

  async function handleDownloadSummary() {
    const svgEl = avatarWrapRef.current?.querySelector(".person-ring-inner svg") || null;
    const res = await downloadSummaryCardPng({
      name: me.name,
      attendanceLabel: ATTENDANCE_TEXT[myUser?.attendance] || "Pendiente",
      titleLabel: myProgress?.activeTitle?.label || "",
      titleRank: myProgress?.activeTitle?.rank || "base",
      levelKey: myProgress?.level?.key || "stone",
      progressPct: myProgress?.progressPct || 0,
      ringColor: myProgress?.memberColor || myUser?.aura_color || "",
      pillars: myProgress?.pillars || [],
      avatarSvgEl: svgEl,
      travelLine: myTravelLine,
      supplies: mySupplies,
      suppliesEstTotal: mySuppliesEstTotal,
      responsible: myResponsible,
      groupStats: {
        confirmedUsers,
        totalUsers: users.length,
        usedSeats,
        totalSeats,
        confirmedActs: confirmedActs.length,
        estimatedPerPerson: settlement.estimated_per_person_mxn || 0
      },
      onFallbackPreview: (payload) => setExportPreview(payload)
    });
    if (onCopySuccess && res && res.method !== "preview" && res.method !== "cancelled") {
      onCopySuccess(
        res.ok
          ? (res.method === "shared" ? "Resumen compartido" : "Resumen descargado como imagen")
          : "No se pudo generar la imagen"
      );
    }
  }

  async function handleDownloadGroupSummary() {
    const topProposed = [...activities]
      .filter((a) => a.decision_status === "proposed")
      .sort((a, b) => ((b.votes || []).length - (b.downvotes || []).length) - ((a.votes || []).length - (a.downvotes || []).length))
      .slice(0, 4);
    const res = await downloadGroupSummaryPng({
      daysLeft: getDaysToChelem(),
      confirmedUsers,
      totalUsers: users.length,
      usedSeats,
      totalSeats,
      confirmedActs,
      topProposed,
      estimatedPerPerson: settlement.estimated_per_person_mxn || 0,
      onFallbackPreview: (payload) => setExportPreview(payload)
    });
    if (onCopySuccess && res && res.method !== "preview" && res.method !== "cancelled") {
      onCopySuccess(
        res.ok
          ? (res.method === "shared" ? "Resumen del grupo compartido" : "Resumen del grupo descargado")
          : "No se pudo generar la imagen"
      );
    }
  }

  async function handleShareExportPreview() {
    if (!exportPreview?.pngFile) return;
    const res = await tryNativeFileShare(exportPreview.pngFile, exportPreview.shareTitle);
    if (res.status === "shared") {
      if (onCopySuccess) onCopySuccess("Resumen compartido");
      closeExportPreview();
    } else if (res.status === "failed" || res.status === "unsupported") {
      if (onCopySuccess) onCopySuccess("Mantén presionada la imagen para guardarla en Fotos");
    }
  }

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="profile-modal-title" onClick={onClose}>
      <div className="modal-panel summary-modal" onClick={(e) => e.stopPropagation()}>
        <h2 id="profile-modal-title" className="sr-only">Mi perfil y resumen</h2>
        {/* Navegación superior limpia del modal */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div className="segmented" role="tablist" aria-label="Secciones de perfil y resumen">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "me"}
              className={`segmented-btn ${tab === "me" ? "is-active" : ""}`}
              onClick={() => setTab("me")}
            >
              Mi perfil
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "global"}
              className={`segmented-btn ${tab === "global" ? "is-active" : ""}`}
              onClick={() => setTab("global")}
            >
              Global
            </button>
            {isAdmin && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "admin"}
                className={`segmented-btn ${tab === "admin" ? "is-active" : ""}`}
                onClick={() => setTab("admin")}
              >
                Admin
              </button>
            )}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        {/* PESTAÑA 1: MI PERFIL + SUB-MENÚ DE TÍTULOS + MI RESUMEN */}
        {tab === "me" && (
          <div className="summary-pass">
            {/* Cabecera limpia: Robot + Nombre + Título + 2 íconos (Títulos y Paleta) */}
            <div className="summary-pass-head">
              <div ref={avatarWrapRef}>
                <PersonProgressRing
                  config={myUser?.robot_config}
                  seed={myEmail}
                  size={54}
                  pct={myProgress?.progressPct || 0}
                  levelKey={myProgress?.level.key || "stone"}
                  customColor={myProgress?.memberColor || myUser?.aura_color}
                />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "1.02rem", letterSpacing: "-0.02em" }}>{me.name}</strong>
                  <span className="summary-meta-pill">
                    {ATTENDANCE_TEXT[myUser?.attendance] || "Pendiente"}
                  </span>
                </div>
                {myProgress && (
                  <span className={`title-editorial rank-${myProgress.activeTitle.rank}`} style={{ display: "inline-block", marginTop: 2 }}>
                    {myProgress.activeTitle.label}
                  </span>
                )}
              </div>

              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${titlesOpen ? "btn-primary" : ""}`}
                  onClick={() => setTitlesOpen((v) => !v)}
                  title={`Elegir título (${myProgress?.unlockedTitles.length || 0}/${TITLE_CATALOG.length})`}
                  aria-label={`Elegir título por rango (${myProgress?.unlockedTitles.length || 0}/${TITLE_CATALOG.length})`}
                  aria-expanded={titlesOpen}
                >
                  <Award size={14} />
                  <span>Títulos</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => (isRestricted ? onRestrictedAttempt() : onOpenRobotStudio())}
                  title="Personalizar mi robot"
                  aria-label="Personalizar avatar"
                >
                  <Palette size={14} />
                  <span>Avatar</span>
                </button>
              </div>
            </div>

            {/* Sub-menú acordeón de Títulos agrupados por rango */}
            {titlesOpen && (
              <div className="titles-accordion" aria-label="Títulos agrupados por rango">
                <div className="titles-accordion-top">
                  <span className="bento-eyebrow">
                    Títulos por rango ({myProgress?.unlockedTitles.length || 0}/{TITLE_CATALOG.length})
                  </span>
                  {myUser?.custom_title && (
                    <button
                      type="button"
                      className="titles-reset-link"
                      disabled={savingTitleId === "__auto__"}
                      onClick={() => handleEquipTitle("", "__auto__")}
                    >
                      Usar automático
                    </button>
                  )}
                </div>

                {titlesByRank.map((group) => {
                  const isOpen = openRank === group.rankKey;
                  return (
                    <div key={group.rankKey} className="titles-rank-group">
                      <button
                        type="button"
                        className="titles-rank-header"
                        onClick={() => setOpenRank(isOpen ? null : group.rankKey)}
                        aria-expanded={isOpen}
                      >
                        <span className={`title-editorial rank-${group.rankKey}`}>
                          {group.meta?.label || group.rankKey}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <span className="mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                            {group.unlockedCount}/{group.totalCount}
                          </span>
                          <ChevronRight
                            size={14}
                            style={{
                              color: "var(--ink-muted)",
                              transform: isOpen ? "rotate(90deg)" : "rotate(0deg)",
                              transition: "transform 0.16s ease"
                            }}
                          />
                        </span>
                      </button>

                      {isOpen && (
                        <div className="titles-rank-list">
                          {group.items.map((t) => {
                            const isUnlocked = unlockedSet.has(t.id);
                            const owner = takenMap.get(t.label.toLowerCase());
                            const takenByOther = Boolean(owner && owner !== myEmail);
                            const isEquipped = activeLabelLower === t.label.toLowerCase();
                            const canClick = isUnlocked && !takenByOther && !isEquipped && savingTitleId !== t.id;

                            return (
                              <button
                                key={t.id}
                                type="button"
                                className={`title-pick-row ${!isUnlocked ? "is-locked" : ""} ${isEquipped ? "is-equipped" : ""}`}
                                disabled={!canClick}
                                onClick={() => canClick && handleEquipTitle(t.label, t.id)}
                              >
                                <div style={{ minWidth: 0, textAlign: "left" }}>
                                  <div className={`title-editorial rank-${t.rank}`}>{t.label}</div>
                                  <div className="title-pick-req">
                                    {takenByOther ? "En uso por otro integrante" : t.reqText}
                                  </div>
                                </div>
                                <span style={{ flexShrink: 0, color: "var(--ink-muted)", display: "inline-flex", alignItems: "center" }}>
                                  {isEquipped ? (
                                    <Check size={14} style={{ color: "var(--accent)" }} />
                                  ) : !isUnlocked || takenByOther ? (
                                    <Lock size={13} />
                                  ) : savingTitleId === t.id ? (
                                    <span className="mono" style={{ fontSize: "0.7rem" }}>...</span>
                                  ) : (
                                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--ink)" }}>Equipar</span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Selector compacto de asistencia (1 clic) */}
            {onUpdateAttendance && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <span className="bento-eyebrow">Tu asistencia</span>
                  <div className="pill-bar">
                    {[
                      { id: "confirmed", label: "Confirmado" },
                      { id: "pending", label: "Pendiente" },
                      { id: "declined", label: "No voy" }
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`filter-chip ${myUser?.attendance === st.id ? "is-active" : ""}`}
                        onClick={() => (isRestricted ? onRestrictedAttempt() : onUpdateAttendance(st.id))}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="helper-text">Tu estado afecta el cálculo de quórum y cuotas.</p>
              </div>
            )}

            {/* Línea compacta de viaje (mismo estilo en mayúsculas que las secciones) */}
            <div className="summary-section" style={{ paddingTop: 12 }}>
              <span className="summary-section-label">
                <CarFront size={14} style={{ flexShrink: 0 }} /> {myTravelLine}
              </span>
            </div>

            {/* TOGGLE PROTAGONISTA: Lo que llevo (minimalista + compañeros en actividad compartida) */}
            <details
              className="summary-toggle"
              open={suppliesOpen}
              onToggle={(e) => {
                const next = e.currentTarget.open;
                setSuppliesOpen(next);
              }}
            >
              <summary className="summary-toggle-head">
                <span className="summary-section-label">
                  <ShoppingBag size={14} /> Lo que llevo ({mySupplies.length})
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {mySuppliesEstTotal > 0 && (
                    <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--ink-secondary)" }}>
                      ~${mySuppliesEstTotal} MXN
                    </span>
                  )}
                  <ChevronRight size={14} className="summary-toggle-chevron" />
                </span>
              </summary>

              {mySupplies.length === 0 ? (
                <p className="summary-empty">
                  Todavía no eliges insumos. Entra a <strong>Plan &rarr; Qué llevar</strong> y toca «Yo lo llevo».
                </p>
              ) : (
                <div className="summary-item-list">
                  {mySupplies.map((s) => (
                    <div key={s.id} className="summary-item-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="summary-item-name">{s.name}</div>
                        <div className="summary-item-sub">
                          {s.sourceLabel}
                          {s.teammatesHint ? ` · También: ${s.teammatesHint}` : ""}
                        </div>
                      </div>
                      <span className="summary-item-cost mono">
                        {s.estShare > 0 ? `~$${s.estShare}` : "Equipo"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </details>

            {/* TOGGLE: Mis pilares (+ color propio si está en Nivel Máximo) */}
            {myProgress && (
              <details className="summary-toggle">
                <summary className="summary-toggle-head">
                  <span className="summary-section-label">
                    <Layers size={14} /> Mis pilares ({myProgress.pillarsDone}/4)
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <span className={`person-status-tag person-tag-${myProgress.level.key}`}>
                      {myProgress.level.label}
                    </span>
                    <ChevronRight size={14} className="summary-toggle-chevron" />
                  </span>
                </summary>
                <div className="bento-grid bento-grid-2" style={{ gap: 8, marginTop: 10 }}>
                  {myProgress.pillars.map((p) => (
                    <div key={p.key} className="pillar-detail-card">
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <strong style={{ fontSize: "0.82rem" }}>{p.label}</strong>
                        <span className={`pillar-check-dot ${p.done ? `person-bg-${myProgress.level.key}` : ""}`}>
                          {p.done && <Check size={11} strokeWidth={3} />}
                        </span>
                      </div>
                      <span style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>{p.detail}</span>
                    </div>
                  ))}
                </div>
                {myProgress.level.key === "ruby" && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                    <span className="bento-eyebrow" style={{ display: "block", marginBottom: 8 }}>
                      Nivel Máximo &middot; Tu color propio
                    </span>
                    <div className="swatch-grid">
                      {EDITORIAL_SWATCHES.slice(0, 14).map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className={`swatch-btn ${(myUser?.aura_color || "").toLowerCase() === hex.toLowerCase() ? "is-active" : ""}`}
                          style={{ background: hex }}
                          onClick={() =>
                            isRestricted
                              ? onRestrictedAttempt()
                              : onSaveCustomTitle({ aura_color: hex })
                          }
                          title={hex}
                        />
                      ))}
                      <label className="btn" style={{ padding: "4px 10px", fontSize: "0.74rem", gap: 6 }}>
                        <span>Otro</span>
                        <input
                          type="color"
                          aria-label="Color personalizado de aro"
                          value={draftAura}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (isRestricted) {
                              onRestrictedAttempt();
                              return;
                            }
                            setDraftAura(val);
                            pendingAuraRef.current = val;
                            if (auraTimerRef.current) clearTimeout(auraTimerRef.current);
                            auraTimerRef.current = setTimeout(() => {
                              auraTimerRef.current = null;
                              void flushPendingAura();
                            }, 350);
                          }}
                          onBlur={() => {
                            if (pendingAuraRef.current && !isRestricted) {
                              void flushPendingAura();
                            }
                          }}
                          style={{ width: 18, height: 18, border: "none", padding: 0, background: "transparent", cursor: "pointer" }}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </details>
            )}

            {/* TOGGLE: A mi cargo */}
            <details className="summary-toggle">
              <summary className="summary-toggle-head">
                <span className="summary-section-label">
                  <Sparkles size={14} /> A mi cargo ({myResponsible.length})
                </span>
                <ChevronRight size={14} className="summary-toggle-chevron" />
              </summary>
              {myResponsible.length === 0 ? (
                <p className="summary-empty">Ninguna asignada aún (toca «Yo me encargo» en cualquier tarjeta del Plan).</p>
              ) : (
                <div className="summary-item-list">
                  {myResponsible.map((a) => (
                    <div key={a.id} className="summary-item-row">
                      <span className="summary-item-name">{a.title}</span>
                      <span className="summary-item-cost mono">{a.approx_time}</span>
                    </div>
                  ))}
                </div>
              )}
            </details>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <p className="helper-text">Genera una tarjeta PNG lista para compartir en WhatsApp.</p>
              <button type="button" className="btn btn-primary" style={{ width: "100%", padding: "10px 16px" }} onClick={handleDownloadSummary}>
                <Download size={15} /> Descargar resumen
              </button>
            </div>
          </div>
        )}

        {/* PESTAÑA 2: RESUMEN GLOBAL */}
        {tab === "global" && (
          <div className="summary-pass">
            <div className="bento-grid bento-grid-2" style={{ gap: 10 }}>
              <div className="summary-kpi-box">
                <span className="bento-eyebrow">Asistentes</span>
                <div className="bento-kpi mono" style={{ fontSize: "1.35rem", marginTop: 4 }}>
                  {confirmedUsers}/{users.length}
                </div>
              </div>
              <div className="summary-kpi-box">
                <span className="bento-eyebrow">Asientos ocupados</span>
                <div className="bento-kpi mono" style={{ fontSize: "1.35rem", marginTop: 4 }}>
                  {usedSeats}/{totalSeats}
                </div>
              </div>
              <div className="summary-kpi-box">
                <span className="bento-eyebrow">Planes confirmados</span>
                <div className="bento-kpi mono" style={{ fontSize: "1.35rem", marginTop: 4 }}>
                  {confirmedActs.length}
                </div>
              </div>
              <div className="summary-kpi-box">
                <span className="bento-eyebrow">Estimado / persona</span>
                <div className="bento-kpi mono" style={{ fontSize: "1.35rem", marginTop: 4 }}>
                  ${Math.round(settlement.estimated_per_person_mxn || 0)}
                </div>
              </div>
            </div>

            <div className="summary-section">
              <div className="summary-section-head">
                <span className="summary-section-label">Plan confirmado ({confirmedActs.length})</span>
              </div>
              {confirmedActs.length === 0 ? (
                <p className="summary-empty">
                  Aún no hay actividades confirmadas por quórum. Voten en <strong>Plan</strong>.
                </p>
              ) : (
                <div className="summary-item-list">
                  {confirmedActs.map((a) => (
                    <div key={a.id} className="summary-item-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="summary-item-name">{a.title}</div>
                        {a.responsible_name && (
                          <div className="summary-item-sub">Encargado: {a.responsible_name}</div>
                        )}
                      </div>
                      <span className="summary-item-cost mono">{a.approx_time}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <p className="helper-text">Genera una tarjeta PNG lista para compartir en WhatsApp.</p>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", padding: "10px 16px" }}
                onClick={handleDownloadGroupSummary}
              >
                <Download size={15} /> Descargar resumen del grupo
              </button>
            </div>
          </div>
        )}

        {/* PESTAÑA 3: ADMIN (solo visible para Organizador) */}
        {tab === "admin" && isAdmin && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <span className="bento-eyebrow">Control Admin &middot; Roles dinámicos</span>
              <p style={{ margin: "4px 0 0", fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                Cambia permisos en 1 clic sin redesplegar (ej. reactivar a miembro tras disculpa y reparación).
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto" }}>
              {users
                .filter((u) => u.role !== "admin")
                .map((u) => {
                  const isRest = u.role === "restricted_voter";
                  return (
                    <div key={u.email} className="supply-row" style={{ padding: "8px 12px" }}>
                      <div style={{ minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>
                        <div style={{ fontSize: "0.84rem", fontWeight: 600 }}>{u.name}</div>
                        <div style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                          {u.email} &middot; <span className="mono">{u.role}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`btn ${isRest ? "btn-primary" : ""}`}
                        style={{ padding: "5px 10px", fontSize: "0.74rem", flexShrink: 0 }}
                        onClick={() =>
                          onAdminChangeRole(
                            u.email,
                            isRest ? "member" : "restricted_voter",
                            isRest ? "Reactivado por Admin" : "Restringido por Admin"
                          )
                        }
                      >
                        {isRest ? (
                          <>
                            <ShieldCheck size={13} /> Activar miembro
                          </>
                        ) : (
                          <>
                            <ShieldAlert size={13} /> Solo voto
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>

            <details
              className="sub-disclosure"
              onToggle={(e) => {
                if (e.currentTarget.open) handleLoadAudit();
              }}
            >
              <summary>Bitácora de auditoría (audit_log)</summary>
              <div style={{ marginTop: 8, maxHeight: 170, overflowY: "auto", fontSize: "0.74rem" }}>
                {loadingAudit ? (
                  <span>Cargando...</span>
                ) : auditEntries.length === 0 ? (
                  <span style={{ color: "var(--ink-muted)" }}>Sin eventos registrados aún.</span>
                ) : (
                  auditEntries.slice(0, 20).map((e) => (
                    <div key={e.id} style={{ padding: "4px 0", borderBottom: "1px solid var(--border)" }}>
                      <span className="mono">{e.allowed ? "OK" : "403"}</span> &middot; <strong>{e.actor_email}</strong> &middot;{" "}
                      {e.action} ({e.target_id})
                    </div>
                  ))
                )}
              </div>
            </details>
          </div>
        )}
      </div>

      {exportPreview && (
        <div
          className="overlay-backdrop summary-export-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Vista previa del resumen en imagen"
          onClick={(e) => {
            e.stopPropagation();
            closeExportPreview();
          }}
        >
          <div className="modal-panel summary-export-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Tu resumen en imagen</h3>
              <button type="button" className="icon-btn" onClick={closeExportPreview} aria-label="Cerrar vista previa">
                <X size={16} />
              </button>
            </div>
            <div className="summary-export-preview-frame">
              <img
                src={exportPreview.dataUrl}
                alt="Resumen Pusio.26"
                className="summary-export-preview-img"
              />
            </div>
            <div className="summary-export-actions">
              <a
                href={exportPreview.objectUrl || exportPreview.dataUrl}
                download={exportPreview.filename}
                className="btn btn-primary summary-export-action-btn"
              >
                Descargar PNG
              </a>
              {exportPreview.pngFile && typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                <button
                  type="button"
                  className="btn summary-export-action-btn"
                  onClick={handleShareExportPreview}
                >
                  Compartir
                </button>
              )}
            </div>
            <p className="summary-export-hint">
              Si tu celular no inicia la descarga, mantén presionada la imagen y elige <strong>Guardar en Fotos</strong>.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
