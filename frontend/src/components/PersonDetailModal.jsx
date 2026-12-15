import React, { useState, useEffect, useMemo } from "react";
import { X, Check, ChevronRight, ShoppingBag, Award, CarFront } from "lucide-react";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import {
  TITLE_CATALOG,
  TITLE_RANK_META,
  getPersonSuppliesSummary,
  getPersonTravelLine
} from "../lib/person_progress";
import PersonProgressRing from "./PersonProgressRing";

const RANK_ORDER = ["legacy", "master", "distinguished", "notable", "base"];

const ATTENDANCE_BADGE = {
  confirmed: { label: "Confirmado", cls: "is-confirmed" },
  pending: { label: "Pendiente", cls: "is-proposed" },
  seen: { label: "Visto", cls: "is-muted" },
  declined: { label: "No voy", cls: "is-warning" }
};

export default function PersonDetailModal({ open, user, progress, bootstrap, onClose }) {
  const [suppliesOpen, setSuppliesOpen] = useState(true);
  const userEmail = user?.email || "";

  useBodyScrollLock(open && Boolean(user) && Boolean(progress));

  useEffect(() => {
    if (open) {
      setSuppliesOpen(true);
    }
  }, [open, userEmail]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const theirSupplies = useMemo(
    () => (user && bootstrap ? getPersonSuppliesSummary(user.email, bootstrap) : []),
    [user, bootstrap]
  );
  const theirTravelLine = useMemo(
    () => (user && bootstrap ? getPersonTravelLine(user.email, bootstrap) : ""),
    [user, bootstrap]
  );

  const unlockedByRank = useMemo(() => {
    const unlocked = progress?.unlockedTitles || [];
    return RANK_ORDER.map((rankKey) => ({
      rankKey,
      meta: TITLE_RANK_META[rankKey],
      items: unlocked.filter((t) => t.rank === rankKey)
    })).filter((g) => g.items.length > 0);
  }, [progress]);

  if (!open || !user || !progress) return null;

  const attBadge = ATTENDANCE_BADGE[user.attendance] || ATTENDANCE_BADGE.pending;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="person-detail-title" onClick={onClose}>
      <div className="modal-panel summary-modal" onClick={(e) => e.stopPropagation()}>
        {/* Cabecera limpia de amigo */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0, flex: 1 }}>
            <PersonProgressRing
              config={user.robot_config}
              seed={user.email}
              size={68}
              pct={progress.progressPct}
              levelKey={progress.level.key}
              customColor={progress.memberColor || user.aura_color}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h3 id="person-detail-title" style={{ margin: 0, fontSize: "1.18rem", overflowWrap: "anywhere" }}>{user.name}</h3>
                <span className={`status-badge ${attBadge.cls}`}>{attBadge.label}</span>
                <span className={`person-status-tag person-tag-${progress.level.key}`}>
                  {progress.level.label}
                </span>
              </div>
              <div style={{ marginTop: 4 }}>
                <span className={`title-editorial rank-${progress.activeTitle.rank}`}>
                  {progress.activeTitle.label}
                </span>
              </div>
              <p style={{ margin: "5px 0 0", fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                {progress.level.hint}
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" style={{ flexShrink: 0 }} onClick={onClose} aria-label="Cerrar ficha">
            <X size={16} />
          </button>
        </div>

        {/* Línea compacta de viaje (mismo estilo en mayúsculas) */}
        <div className="summary-section" style={{ paddingTop: 12 }}>
          <span className="summary-section-label">
            <CarFront size={14} style={{ flexShrink: 0 }} /> {theirTravelLine}
          </span>
        </div>

        {/* 4 Pilares */}
        <div>
          <span className="bento-eyebrow">Pilares de participación ({progress.pillarsDone}/4)</span>
          <div className="bento-grid bento-grid-2" style={{ gap: 8, marginTop: 8 }}>
            {progress.pillars.map((p) => (
              <div key={p.key} className="pillar-detail-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <strong style={{ fontSize: "0.84rem" }}>{p.label}</strong>
                  <span
                    className={`pillar-check-dot ${p.done ? `person-bg-${progress.level.key}` : ""}`}
                    aria-label={p.done ? "Completado" : "Pendiente"}
                  >
                    {p.done && <Check size={11} strokeWidth={3} />}
                  </span>
                </div>
                <span style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{p.detail}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Toggle: Qué lleva este integrante */}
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
              <ShoppingBag size={14} /> Qué lleva ({theirSupplies.length})
            </span>
            <ChevronRight size={14} className="summary-toggle-chevron" />
          </summary>
          {theirSupplies.length === 0 ? (
            <p className="summary-empty">Todavía no elige insumos ni juegos para llevar.</p>
          ) : (
            <div className="summary-item-list">
              {theirSupplies.map((s) => (
                <div key={s.id} className="summary-item-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="summary-item-name">{s.name}</div>
                    <div className="summary-item-sub">
                      {s.sourceLabel}
                      {s.qty_hint ? ` · ${s.qty_hint}` : ""}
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

        {/* Toggle: Títulos desbloqueados agrupados por rango (cerrado por defecto) */}
        <details className="summary-toggle">
          <summary className="summary-toggle-head">
            <span className="summary-section-label">
              <Award size={14} /> Títulos desbloqueados ({progress.unlockedTitles.length}/{TITLE_CATALOG.length})
            </span>
            <ChevronRight size={14} className="summary-toggle-chevron" />
          </summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
            {unlockedByRank.map((g) => (
              <div key={g.rankKey}>
                <div style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginBottom: 4 }}>
                  {g.meta?.label || g.rankKey} ({g.items.length})
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px" }}>
                  {g.items.map((t) => (
                    <span key={t.id} className={`title-editorial rank-${t.rank}`}>
                      {t.label}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
