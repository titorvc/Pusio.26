import React from "react";
import RobotAvatar from "./RobotAvatar";

/**
 * Aro circular fino de 3px centrado alrededor del avatar (estilo Apple Watch).
 * Si la persona alcanzó el nivel máximo ('ruby') y eligió un color propio, usa `customColor`.
 */
export default function PersonProgressRing({
  config,
  seed,
  size = 88,
  pct = 0,
  levelKey = "stone",
  customColor = ""
}) {
  const pad = 6;
  const outer = size + pad * 2;
  const stroke = 3.2;
  const r = (outer - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(4, Math.min(100, Number(pct) || 0));
  const offset = circumference - (clamped / 100) * circumference;
  const useCustom = levelKey === "ruby" && typeof customColor === "string" && customColor.startsWith("#");

  return (
    <div className="person-ring-wrap" style={{ width: outer, height: outer }}>
      <svg className="person-ring-svg" width={outer} height={outer} viewBox={`0 0 ${outer} ${outer}`} aria-hidden="true">
        <circle
          className="person-ring-bg"
          cx={outer / 2}
          cy={outer / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
        />
        <circle
          className={useCustom ? "person-ring-fg" : `person-ring-fg person-color-${levelKey}`}
          style={useCustom ? { stroke: customColor } : undefined}
          cx={outer / 2}
          cy={outer / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${outer / 2} ${outer / 2})`}
        />
      </svg>
      <div className="person-ring-inner" style={{ width: size, height: size }}>
        <RobotAvatar config={config} seed={seed} size={size} />
      </div>
    </div>
  );
}
