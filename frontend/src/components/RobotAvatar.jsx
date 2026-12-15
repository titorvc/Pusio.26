import React, { useMemo } from "react";
import { normalizeRobotConfig, darkenHex } from "../lib/bottts";

function areRobotPropsEqual(prev, next) {
  if (prev.size !== next.size || prev.seed !== next.seed) return false;
  if (prev.config === next.config) return true;
  if (!prev.config || !next.config) return false;
  try {
    return JSON.stringify(prev.config) === JSON.stringify(next.config);
  } catch {
    return false;
  }
}

const RobotAvatar = React.memo(function RobotAvatar({ config, seed = "pusio", size = 84 }) {
  const c = useMemo(() => normalizeRobotConfig(config, seed), [config, seed]);
  const { bg, face, eyes, mouth, top, sides, accessory: acc } = c;
  const faceShade = darkenHex(face.pri, 0.8);

  return (
    <div className="robot-svg-frame" style={{ width: size, height: size }}>
      <svg viewBox="0 0 140 140" width={size} height={size} aria-hidden="true">
        {/* 1. FONDO (20 estilos) */}
        <rect x="0" y="0" width="140" height="140" fill={bg.pri} />
        {bg.shape === "snow" && (
          <g fill={bg.sec} opacity="0.34">
            {[[18,20,3.5],[118,24,4],[24,116,3.5],[114,110,4],[70,14,2.8],[124,70,3],[14,68,2.5],[96,18,2.5],[40,124,2.5]].map(([x,y,r], i) => (
              <circle key={i} cx={x} cy={y} r={r} />
            ))}
          </g>
        )}
        {bg.shape === "candyStripes" && (
          <g stroke={bg.sec} strokeWidth="10" opacity="0.16">
            {[-40, -10, 20, 50, 80, 110, 140].map((x) => (
              <line key={x} x1={x} y1="0" x2={x + 60} y2="140" />
            ))}
          </g>
        )}
        {bg.shape === "stars" && (
          <g fill={bg.sec} opacity="0.3">
            {[[22,26],[116,30],[28,112],[112,114],[70,16]].map(([x,y], i) => (
              <polygon key={i} points={`${x},${y-6} ${x+2},${y-2} ${x+6},${y-2} ${x+3},${y+1} ${x+4},${y+5} ${x},${y+3} ${x-4},${y+5} ${x-3},${y+1} ${x-6},${y-2} ${x-2},${y-2}`} />
            ))}
          </g>
        )}
        {bg.shape === "sparkles" && (
          <g stroke={bg.sec} strokeWidth="2.2" strokeLinecap="round" opacity="0.4">
            {[[24,28],[116,32],[24,108],[114,106],[70,16]].map(([x,y], i) => (
              <g key={i}>
                <line x1={x-6} y1={y} x2={x+6} y2={y} />
                <line x1={x} y1={y-6} x2={x} y2={y+6} />
              </g>
            ))}
          </g>
        )}
        {bg.shape === "waves" && (
          <g fill={bg.sec}>
            <path d="M0 102 Q35 88 70 102 T140 102 L140 140 L0 140 Z" opacity="0.22" />
            <path d="M0 118 Q35 108 70 118 T140 118 L140 140 L0 140 Z" opacity="0.32" />
          </g>
        )}
        {bg.shape === "grid" && (
          <g stroke={bg.sec} strokeWidth="1" opacity="0.18">
            {[28, 56, 84, 112].map((p) => (
              <React.Fragment key={p}>
                <line x1={p} y1="0" x2={p} y2="140" />
                <line x1="0" y1={p} x2="140" y2={p} />
              </React.Fragment>
            ))}
          </g>
        )}
        {bg.shape === "rings" && (
          <g fill="none" stroke={bg.sec} strokeWidth="2.5" opacity="0.22">
            <circle cx="70" cy="74" r="42" />
            <circle cx="70" cy="74" r="58" />
          </g>
        )}
        {bg.shape === "dots" && (
          <g fill={bg.sec} opacity="0.22">
            {[20, 45, 70, 95, 120].map((x) => [20, 70, 120].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3" />))}
          </g>
        )}
        {bg.shape === "sunburst" && (
          <g stroke={bg.sec} strokeWidth="5" opacity="0.14">
            {[0, 30, 60, 90, 120, 150].map((deg) => (
              <line key={deg} x1="70" y1="70" x2={70 + Math.cos((deg * Math.PI) / 180) * 100} y2={70 + Math.sin((deg * Math.PI) / 180) * 100} />
            ))}
          </g>
        )}
        {bg.shape === "confetti" && (
          <g opacity="0.45">
            <rect x="18" y="22" width="8" height="4" rx="2" fill={bg.sec} transform="rotate(24 22 24)" />
            <rect x="112" y="26" width="8" height="4" rx="2" fill="#F59E0B" transform="rotate(-30 116 28)" />
            <rect x="20" y="110" width="8" height="4" rx="2" fill="#10B981" transform="rotate(-18 24 112)" />
            <rect x="108" y="114" width="8" height="4" rx="2" fill="#DC2626" transform="rotate(35 112 116)" />
          </g>
        )}
        {bg.shape === "diamondsBg" && (
          <g fill="none" stroke={bg.sec} strokeWidth="1.8" opacity="0.2">
            <polygon points="70,12 128,70 70,128 12,70" />
            <polygon points="70,30 110,70 70,110 30,70" />
          </g>
        )}
        {bg.shape === "diagonal" && (
          <g stroke={bg.sec} strokeWidth="2" opacity="0.2">
            {[-20, 0, 20, 40, 60, 80, 100, 120].map((x) => (
              <line key={x} x1={x} y1="0" x2={x + 40} y2="140" />
            ))}
          </g>
        )}
        {bg.shape === "aurora" && (
          <g fill={bg.sec} opacity="0.2">
            <path d="M0 32 Q45 8 90 36 T140 20 L140 58 Q95 76 50 52 T0 66 Z" />
          </g>
        )}
        {bg.shape === "pinePattern" && (
          <g fill={bg.sec} opacity="0.2">
            <polygon points="22,102 12,126 32,126" />
            <polygon points="118,102 108,126 128,126" />
          </g>
        )}
        {bg.shape === "bokeh" && (
          <g fill={bg.sec} opacity="0.16">
            <circle cx="24" cy="30" r="16" />
            <circle cx="118" cy="36" r="20" />
            <circle cx="26" cy="116" r="14" />
            <circle cx="116" cy="112" r="18" />
          </g>
        )}
        {bg.shape === "horizon" && <rect x="0" y="96" width="140" height="44" fill={bg.sec} opacity="0.18" />}
        {bg.shape === "cornerGlow" && (
          <g fill={bg.sec} opacity="0.16">
            <circle cx="0" cy="0" r="56" />
            <circle cx="140" cy="140" r="56" />
          </g>
        )}
        {bg.shape === "frame" && (
          <rect x="10" y="10" width="120" height="120" rx="16" fill="none" stroke={bg.sec} strokeWidth="2.5" opacity="0.3" />
        )}
        {bg.shape === "nightSky" && (
          <g>
            <circle cx="112" cy="26" r="11" fill={bg.sec} opacity="0.35" />
            <circle cx="116" cy="23" r="9" fill={bg.pri} />
            <circle cx="26" cy="24" r="2.2" fill={bg.sec} opacity="0.45" />
            <circle cx="42" cy="18" r="1.8" fill={bg.sec} opacity="0.45" />
          </g>
        )}

        {/* 2. LATERALES (20 opciones — cero bordes negros) */}
        {sides.shape === "headphones" && (
          <g>
            <path d="M26 74 A44 44 0 0 1 114 74" fill="none" stroke={sides.sec} strokeWidth="6" strokeLinecap="round" />
            <rect x="18" y="62" width="13" height="28" rx="6.5" fill={sides.pri} />
            <rect x="109" y="62" width="13" height="28" rx="6.5" fill={sides.pri} />
          </g>
        )}
        {sides.shape === "cables" && (
          <g fill="none" stroke={sides.pri} strokeWidth="4.5" strokeLinecap="round">
            <path d="M32 68 C16 68 14 88 26 96" />
            <path d="M108 68 C124 68 126 88 114 96" />
            <circle cx="26" cy="96" r="4.5" fill={sides.sec} stroke="none" />
            <circle cx="114" cy="96" r="4.5" fill={sides.sec} stroke="none" />
          </g>
        )}
        {sides.shape === "elfEars" && (
          <g>
            <polygon points="34,64 10,54 28,82" fill={sides.pri} />
            <polygon points="106,64 130,54 112,82" fill={sides.pri} />
            <polygon points="30,66 18,60 28,76" fill={sides.sec} opacity="0.45" />
            <polygon points="110,66 122,60 112,76" fill={sides.sec} opacity="0.45" />
          </g>
        )}
        {sides.shape === "ornaments" && (
          <g>
            <line x1="22" y1="68" x2="22" y2="80" stroke={sides.sec} strokeWidth="2.5" />
            <circle cx="22" cy="88" r="9.5" fill={sides.pri} />
            <circle cx="19" cy="85" r="2.4" fill="#FFF" opacity="0.65" />
            <line x1="118" y1="68" x2="118" y2="80" stroke={sides.sec} strokeWidth="2.5" />
            <circle cx="118" cy="88" r="9.5" fill={sides.pri} />
            <circle cx="115" cy="85" r="2.4" fill="#FFF" opacity="0.65" />
          </g>
        )}
        {sides.shape === "wings" && (
          <g fill={sides.pri}>
            <path d="M32 72 Q10 52 12 76 Q16 90 32 86 Z" />
            <path d="M108 72 Q130 52 128 76 Q124 90 108 86 Z" />
          </g>
        )}
        {sides.shape === "thrusters" && (
          <g>
            <rect x="19" y="66" width="13" height="22" rx="5" fill={sides.pri} />
            <rect x="108" y="66" width="13" height="22" rx="5" fill={sides.pri} />
            <polygon points="21,88 30,88 25.5,100" fill={sides.sec} />
            <polygon points="110,88 119,88 114.5,100" fill={sides.sec} />
          </g>
        )}
        {sides.shape === "gears" && (
          <g>
            <circle cx="24" cy="76" r="10" fill={sides.pri} />
            <circle cx="24" cy="76" r="4" fill={sides.sec} />
            <circle cx="116" cy="76" r="10" fill={sides.pri} />
            <circle cx="116" cy="76" r="4" fill={sides.sec} />
          </g>
        )}
        {sides.shape === "bells" && (
          <g>
            <path d="M15 86 Q22 66 29 86 Z" fill={sides.pri} />
            <circle cx="22" cy="88" r="3" fill={sides.sec} />
            <path d="M111 86 Q118 66 125 86 Z" fill={sides.pri} />
            <circle cx="118" cy="88" r="3" fill={sides.sec} />
          </g>
        )}
        {sides.shape === "bolts" && (
          <g>
            <rect x="20" y="72" width="12" height="8" rx="2" fill={sides.sec} />
            <rect x="16" y="68" width="6" height="16" rx="3" fill={sides.pri} />
            <rect x="108" y="72" width="12" height="8" rx="2" fill={sides.sec} />
            <rect x="118" y="68" width="6" height="16" rx="3" fill={sides.pri} />
          </g>
        )}
        {sides.shape === "roundPads" && (
          <g>
            <circle cx="25" cy="76" r="9" fill={sides.pri} />
            <circle cx="115" cy="76" r="9" fill={sides.pri} />
          </g>
        )}
        {sides.shape === "squarePads" && (
          <g>
            <rect x="19" y="65" width="12" height="22" rx="4" fill={sides.pri} />
            <rect x="109" y="65" width="12" height="22" rx="4" fill={sides.pri} />
          </g>
        )}
        {sides.shape === "miniAntennas" && (
          <g>
            <line x1="25" y1="68" x2="25" y2="48" stroke={sides.sec} strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="25" cy="46" r="4.5" fill={sides.pri} />
            <line x1="115" y1="68" x2="115" y2="48" stroke={sides.sec} strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="115" cy="46" r="4.5" fill={sides.pri} />
          </g>
        )}
        {sides.shape === "earmuffs" && (
          <g>
            <path d="M24 72 A46 46 0 0 1 116 72" fill="none" stroke={sides.sec} strokeWidth="5" />
            <circle cx="23" cy="76" r="11" fill={sides.pri} />
            <circle cx="117" cy="76" r="11" fill={sides.pri} />
          </g>
        )}
        {sides.shape === "starsSide" && (
          <g fill={sides.pri}>
            <polygon points="22,66 25,73 32,73 26,77 28,84 22,80 16,84 18,77 12,73 19,73" />
            <polygon points="118,66 121,73 128,73 122,77 124,84 118,80 112,84 114,77 108,73 115,73" />
          </g>
        )}
        {sides.shape === "candySides" && (
          <g>
            <circle cx="22" cy="76" r="8" fill={sides.pri} />
            <circle cx="22" cy="76" r="4" fill={sides.sec} />
            <circle cx="118" cy="76" r="8" fill={sides.pri} />
            <circle cx="118" cy="76" r="4" fill={sides.sec} />
          </g>
        )}
        {sides.shape === "fins" && (
          <g fill={sides.pri}>
            <polygon points="32,62 12,76 32,90" />
            <polygon points="108,62 128,76 108,90" />
          </g>
        )}
        {sides.shape === "heartsSide" && (
          <g fill={sides.pri}>
            <circle cx="21" cy="76" r="7" />
            <circle cx="119" cy="76" r="7" />
            <circle cx="21" cy="76" r="3" fill={sides.sec} />
            <circle cx="119" cy="76" r="3" fill={sides.sec} />
          </g>
        )}
        {sides.shape === "speakersSide" && (
          <g>
            <rect x="17" y="62" width="14" height="28" rx="5" fill={sides.pri} />
            <circle cx="24" cy="70" r="3.5" fill={sides.sec} />
            <circle cx="24" cy="82" r="3.5" fill={sides.sec} />
            <rect x="109" y="62" width="14" height="28" rx="5" fill={sides.pri} />
            <circle cx="116" cy="70" r="3.5" fill={sides.sec} />
            <circle cx="116" cy="82" r="3.5" fill={sides.sec} />
          </g>
        )}
        {sides.shape === "ribbons" && (
          <g fill={sides.pri}>
            <polygon points="32,74 12,64 16,76 12,88" />
            <polygon points="108,74 128,64 124,76 128,88" />
          </g>
        )}

        {/* 3. SUPERIOR / ANTENA (20 opciones — sin borde negro) */}
        {top.shape === "antenna" && (
          <g>
            <line x1="70" y1="22" x2="70" y2="38" stroke={top.sec} strokeWidth="4" strokeLinecap="round" />
            <circle cx="70" cy="18" r="6.5" fill={top.pri} />
          </g>
        )}
        {top.shape === "twinAntenna" && (
          <g>
            <line x1="56" y1="20" x2="60" y2="38" stroke={top.sec} strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="56" cy="18" r="5" fill={top.pri} />
            <line x1="84" y1="20" x2="80" y2="38" stroke={top.sec} strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="84" cy="18" r="5" fill={top.pri} />
          </g>
        )}
        {top.shape === "radar" && (
          <g>
            <path d="M52 24 Q70 36 88 24" fill={top.pri} />
            <line x1="70" y1="28" x2="70" y2="38" stroke={top.sec} strokeWidth="4" />
            <circle cx="70" cy="16" r="4" fill={top.sec} />
          </g>
        )}
        {top.shape === "bulb" && (
          <g>
            <rect x="64" y="30" width="12" height="8" rx="2" fill={top.sec} />
            <circle cx="70" cy="21" r="10" fill={top.pri} />
            <circle cx="67" cy="18" r="2.8" fill="#FFF" opacity="0.7" />
          </g>
        )}
        {top.shape === "crown" && (
          <polygon points="46,39 51,18 62,29 70,13 78,29 89,18 94,39" fill={top.pri} />
        )}
        {top.shape === "starBethlehem" && (
          <g>
            <line x1="70" y1="26" x2="70" y2="39" stroke={top.sec} strokeWidth="3" />
            <polygon points="70,8 74,17 84,18 76,24 79,33 70,27 61,33 64,24 56,18 66,17" fill={top.pri} />
          </g>
        )}
        {top.shape === "pineTree" && (
          <g>
            <polygon points="70,10 56,28 84,28" fill={top.pri} />
            <polygon points="70,19 52,38 88,38" fill={top.pri} />
            <circle cx="70" cy="10" r="4" fill={top.sec} />
          </g>
        )}
        {top.shape === "giftBow" && (
          <g fill={top.pri}>
            <ellipse cx="58" cy="29" rx="12" ry="7" transform="rotate(-18 58 29)" />
            <ellipse cx="82" cy="29" rx="12" ry="7" transform="rotate(18 82 29)" />
            <circle cx="70" cy="31" r="6" fill={top.sec} />
          </g>
        )}
        {top.shape === "horns" && (
          <g fill={top.pri}>
            <path d="M46 40 Q36 22 48 16 Q50 28 56 38 Z" />
            <path d="M94 40 Q104 22 92 16 Q90 28 84 38 Z" />
          </g>
        )}
        {top.shape === "propeller" && (
          <g>
            <line x1="70" y1="25" x2="70" y2="38" stroke={top.sec} strokeWidth="3.5" />
            <ellipse cx="54" cy="24" rx="15" ry="4.5" fill={top.pri} />
            <ellipse cx="86" cy="24" rx="15" ry="4.5" fill={top.pri} />
            <circle cx="70" cy="24" r="4.5" fill={top.sec} />
          </g>
        )}
        {top.shape === "catEars" && (
          <g>
            <polygon points="44,42 50,18 64,38" fill={top.pri} />
            <polygon points="96,42 90,18 76,38" fill={top.pri} />
            <polygon points="49,38 52,24 60,36" fill={top.sec} opacity="0.55" />
            <polygon points="91,38 88,24 80,36" fill={top.sec} opacity="0.55" />
          </g>
        )}
        {top.shape === "mohawk" && (
          <g fill={top.pri}>
            <rect x="65" y="14" width="10" height="24" rx="5" />
            <rect x="53" y="22" width="9" height="18" rx="4.5" opacity="0.85" />
            <rect x="78" y="22" width="9" height="18" rx="4.5" opacity="0.85" />
          </g>
        )}
        {top.shape === "satellite" && (
          <g>
            <rect x="44" y="16" width="18" height="10" rx="3" fill={top.pri} />
            <rect x="78" y="16" width="18" height="10" rx="3" fill={top.pri} />
            <line x1="62" y1="21" x2="78" y2="21" stroke={top.sec} strokeWidth="3" />
            <line x1="70" y1="21" x2="70" y2="38" stroke={top.sec} strokeWidth="3" />
          </g>
        )}
        {top.shape === "candle" && (
          <g>
            <rect x="65" y="22" width="10" height="16" rx="2" fill={top.sec} />
            <path d="M70 10 Q76 17 70 22 Q64 17 70 10 Z" fill={top.pri} />
          </g>
        )}
        {top.shape === "bellTop" && (
          <g>
            <path d="M56 36 Q70 12 84 36 Z" fill={top.pri} />
            <circle cx="70" cy="38" r="4" fill={top.sec} />
          </g>
        )}
        {top.shape === "snowflakeTop" && (
          <g stroke={top.pri} strokeWidth="3" strokeLinecap="round">
            <line x1="70" y1="12" x2="70" y2="34" />
            <line x1="59" y1="23" x2="81" y2="23" />
            <line x1="62" y1="15" x2="78" y2="31" />
            <line x1="78" y1="15" x2="62" y2="31" />
          </g>
        )}
        {top.shape === "leafSprout" && (
          <g>
            <line x1="70" y1="24" x2="70" y2="38" stroke={top.pri} strokeWidth="3.5" />
            <ellipse cx="62" cy="22" rx="9" ry="5" fill={top.pri} transform="rotate(-25 62 22)" />
            <ellipse cx="78" cy="22" rx="9" ry="5" fill={top.pri} transform="rotate(25 78 22)" />
          </g>
        )}
        {top.shape === "beaniePom" && <circle cx="70" cy="26" r="10" fill={top.pri} />}
        {top.shape === "musicNote" && (
          <g fill={top.pri}>
            <circle cx="64" cy="28" r="5" />
            <rect x="68" y="13" width="3.5" height="16" />
            <path d="M68 13 L80 16 L80 21 L68 18 Z" />
          </g>
        )}

        {/* 4. CABEZA (20 formas — borde en color principal, cero negro) */}
        <g stroke={face.pri} strokeWidth="2.4" strokeLinejoin="round">
          {face.shape === "round" && (
            <>
              <circle cx="70" cy="76" r="38" fill={face.pri} />
              <path d="M40 94 A38 38 0 0 0 100 94 A36 26 0 0 1 40 94 Z" fill={faceShade} stroke="none" opacity="0.45" />
              <ellipse cx="56" cy="54" rx="12" ry="5" fill="#FFF" stroke="none" opacity="0.24" transform="rotate(-22 56 54)" />
            </>
          )}
          {face.shape === "square" && (
            <>
              <rect x="32" y="38" width="76" height="76" rx="15" fill={face.pri} />
              <rect x="34" y="96" width="72" height="16" rx="8" fill={faceShade} stroke="none" opacity="0.4" />
            </>
          )}
          {face.shape === "capsule" && <rect x="35" y="34" width="70" height="84" rx="34" fill={face.pri} />}
          {face.shape === "hex" && <polygon points="70,34 108,55 108,97 70,118 32,97 32,55" fill={face.pri} />}
          {face.shape === "tv" && (
            <>
              <rect x="28" y="40" width="84" height="70" rx="16" fill={face.pri} />
              <rect x="36" y="49" width="68" height="52" rx="10" fill={faceShade} opacity="0.38" stroke="none" />
            </>
          )}
          {face.shape === "diamond" && <polygon points="70,32 112,76 70,120 28,76" fill={face.pri} />}
          {face.shape === "octagon" && <polygon points="50,36 90,36 108,54 108,96 90,114 50,114 32,96 32,54" fill={face.pri} />}
          {face.shape === "ornament" && (
            <>
              <rect x="61" y="31" width="18" height="9" rx="2.5" fill={faceShade} stroke="none" />
              <circle cx="70" cy="77" r="38" fill={face.pri} />
              <path d="M33 77 Q70 90 107 77" fill="none" stroke={faceShade} strokeWidth="5" opacity="0.45" />
            </>
          )}
          {face.shape === "classic" && (
            <>
              <rect x="32" y="42" width="76" height="68" rx="22" fill={face.pri} />
              <rect x="44" y="106" width="52" height="10" rx="5" fill={faceShade} stroke="none" />
            </>
          )}
          {face.shape === "heartBot" && (
            <path d="M70 114 C40 94 28 74 34 54 C40 38 58 38 70 52 C82 38 100 38 106 54 C112 74 100 94 70 114 Z" fill={face.pri} />
          )}
          {face.shape === "shield" && (
            <path d="M34 40 L106 40 L106 78 Q106 104 70 118 Q34 104 34 78 Z" fill={face.pri} />
          )}
          {face.shape === "squircle" && <rect x="31" y="37" width="78" height="78" rx="28" fill={face.pri} />}
          {face.shape === "dome" && <path d="M32 108 L32 74 A38 38 0 0 1 108 74 L108 108 Q108 114 100 114 L40 114 Q32 114 32 108 Z" fill={face.pri} />}
          {face.shape === "trapezoid" && <polygon points="42,38 98,38 110,112 30,112" fill={face.pri} />}
          {face.shape === "wideBot" && <rect x="24" y="46" width="92" height="62" rx="18" fill={face.pri} />}
          {face.shape === "tallBot" && <rect x="40" y="30" width="60" height="88" rx="16" fill={face.pri} />}
          {face.shape === "starFace" && (
            <polygon points="70,28 84,52 112,58 92,78 96,108 70,95 44,108 48,78 28,58 56,52" fill={face.pri} />
          )}
          {face.shape === "gingerbread" && (
            <>
              <circle cx="70" cy="76" r="38" fill={face.pri} />
              <path d="M38 66 Q46 58 54 66 T70 66 T86 66 T102 66" fill="none" stroke="#FFF" strokeWidth="3.5" opacity="0.55" />
            </>
          )}
          {face.shape === "giftBox" && (
            <>
              <rect x="32" y="40" width="76" height="74" rx="10" fill={face.pri} />
              <rect x="64" y="40" width="12" height="74" fill={faceShade} stroke="none" opacity="0.45" />
              <rect x="32" y="72" width="76" height="10" fill={faceShade} stroke="none" opacity="0.45" />
            </>
          )}
          {face.shape === "snowman" && (
            <>
              <circle cx="70" cy="70" r="33" fill={face.pri} />
              <ellipse cx="70" cy="108" rx="34" ry="16" fill={faceShade} stroke="none" opacity="0.3" />
            </>
          )}
        </g>

        {/* 5. OJOS (20 estilos — sin bordes negros forzados) */}
        {eyes.shape === "eva" && (
          <g>
            <rect x="41" y="59" width="58" height="22" rx="11" fill={eyes.sec} />
            <ellipse cx="55" cy="70" rx="7" ry="6" fill={eyes.pri} />
            <ellipse cx="85" cy="70" rx="7" ry="6" fill={eyes.pri} />
          </g>
        )}
        {eyes.shape === "happy" && (
          <g fill="none" stroke={eyes.sec} strokeWidth="4" strokeLinecap="round">
            <path d="M46 72 Q55 60 64 72" />
            <path d="M76 72 Q85 60 94 72" />
          </g>
        )}
        {eyes.shape === "visor" && (
          <g>
            <rect x="38" y="61" width="64" height="18" rx="9" fill={eyes.sec} />
            <line x1="46" y1="70" x2="94" y2="70" stroke={eyes.pri} strokeWidth="4" strokeLinecap="round" />
          </g>
        )}
        {eyes.shape === "round" && (
          <g>
            <circle cx="55" cy="70" r="9.5" fill="#FFF" />
            <circle cx="85" cy="70" r="9.5" fill="#FFF" />
            <circle cx="55" cy="70" r="4.8" fill={eyes.pri} />
            <circle cx="85" cy="70" r="4.8" fill={eyes.pri} />
          </g>
        )}
        {eyes.shape === "wink" && (
          <g>
            <circle cx="55" cy="70" r="7" fill={eyes.sec} />
            <circle cx="57" cy="68" r="2.2" fill={eyes.pri} />
            <path d="M76 70 Q85 63 94 70" fill="none" stroke={eyes.sec} strokeWidth="3.8" strokeLinecap="round" />
          </g>
        )}
        {eyes.shape === "stars" && (
          <g fill={eyes.pri}>
            <polygon points="55,60 58,67 65,67 59,71 61,78 55,74 49,78 51,71 45,67 52,67" />
            <polygon points="85,60 88,67 95,67 89,71 91,78 85,74 79,78 81,71 75,67 82,67" />
          </g>
        )}
        {eyes.shape === "sleepy" && (
          <g>
            <rect x="45" y="66" width="20" height="7" rx="3.5" fill={eyes.sec} />
            <rect x="75" y="66" width="20" height="7" rx="3.5" fill={eyes.sec} />
            <line x1="48" y1="69" x2="62" y2="69" stroke={eyes.pri} strokeWidth="2" />
            <line x1="78" y1="69" x2="92" y2="69" stroke={eyes.pri} strokeWidth="2" />
          </g>
        )}
        {eyes.shape === "pixel" && (
          <g>
            <rect x="46" y="62" width="14" height="14" rx="2" fill={eyes.sec} />
            <rect x="80" y="62" width="14" height="14" rx="2" fill={eyes.sec} />
            <rect x="50" y="66" width="6" height="6" fill={eyes.pri} />
            <rect x="84" y="66" width="6" height="6" fill={eyes.pri} />
          </g>
        )}
        {eyes.shape === "hearts" && (
          <g fill={eyes.pri}>
            <path d="M55 77 C48 72 45 66 49 62 C52 60 55 63 55 65 C55 63 58 60 61 62 C65 66 62 72 55 77 Z" />
            <path d="M85 77 C78 72 75 66 79 62 C82 60 85 63 85 65 C85 63 88 60 91 62 C95 66 92 72 85 77 Z" />
          </g>
        )}
        {eyes.shape === "monocle" && (
          <g>
            <circle cx="55" cy="70" r="6" fill={eyes.sec} />
            <circle cx="85" cy="70" r="10" fill={eyes.pri} fillOpacity="0.35" stroke="#C59B27" strokeWidth="2.8" />
            <circle cx="85" cy="70" r="4" fill={eyes.sec} />
          </g>
        )}
        {eyes.shape === "holidayLights" && (
          <g>
            <rect x="40" y="60" width="60" height="20" rx="10" fill={eyes.sec} />
            <circle cx="53" cy="70" r="4.8" fill={eyes.pri} />
            <circle cx="70" cy="70" r="4.8" fill={eyes.pri} opacity="0.72" />
            <circle cx="87" cy="70" r="4.8" fill={eyes.pri} />
            <circle cx="51.5" cy="68.5" r="1.4" fill="#FFF" opacity="0.8" />
            <circle cx="68.5" cy="68.5" r="1.4" fill="#FFF" opacity="0.8" />
            <circle cx="85.5" cy="68.5" r="1.4" fill="#FFF" opacity="0.8" />
          </g>
        )}
        {eyes.shape === "treeGlasses" && (
          <g>
            <polygon points="55,56 44,78 66,78" fill="#15803D" />
            <polygon points="85,56 74,78 96,78" fill="#15803D" />
            <line x1="62" y1="69" x2="78" y2="69" stroke={eyes.pri} strokeWidth="3" />
          </g>
        )}
        {eyes.shape === "cyclops" && (
          <g>
            <circle cx="70" cy="70" r="14" fill={eyes.sec} />
            <circle cx="70" cy="70" r="7" fill={eyes.pri} />
            <circle cx="73" cy="67" r="2.2" fill="#FFF" />
          </g>
        )}
        {eyes.shape === "sensor" && (
          <g>
            <circle cx="52" cy="70" r="5.5" fill={eyes.pri} />
            <circle cx="70" cy="70" r="5.5" fill={eyes.sec} />
            <circle cx="88" cy="70" r="5.5" fill={eyes.pri} />
          </g>
        )}
        {eyes.shape === "angry" && (
          <g>
            <polygon points="45,64 63,70 45,74" fill={eyes.sec} />
            <polygon points="95,64 77,70 95,74" fill={eyes.sec} />
          </g>
        )}
        {eyes.shape === "surprised" && (
          <g>
            <circle cx="55" cy="70" r="10" fill="#FFF" />
            <circle cx="85" cy="70" r="10" fill="#FFF" />
            <circle cx="55" cy="70" r="3" fill={eyes.sec} />
            <circle cx="85" cy="70" r="3" fill={eyes.sec} />
          </g>
        )}
        {eyes.shape === "shades" && (
          <g>
            <rect x="40" y="61" width="26" height="17" rx="5" fill={eyes.sec} />
            <rect x="74" y="61" width="26" height="17" rx="5" fill={eyes.sec} />
            <line x1="66" y1="68" x2="74" y2="68" stroke={eyes.pri} strokeWidth="3" />
          </g>
        )}
        {eyes.shape === "spiral" && (
          <g fill="none" stroke={eyes.pri} strokeWidth="2.5">
            <circle cx="55" cy="70" r="8" />
            <circle cx="55" cy="70" r="4" />
            <circle cx="85" cy="70" r="8" />
            <circle cx="85" cy="70" r="4" />
          </g>
        )}
        {eyes.shape === "sparkles" && (
          <g fill={eyes.pri}>
            <polygon points="55,60 58,67 65,70 58,73 55,80 52,73 45,70 52,67" />
            <polygon points="85,60 88,67 95,70 88,73 85,80 82,73 75,70 82,67" />
          </g>
        )}
        {eyes.shape === "snowflakeEyes" && (
          <g stroke={eyes.pri} strokeWidth="2.4" strokeLinecap="round">
            <line x1="55" y1="62" x2="55" y2="78" /><line x1="47" y1="70" x2="63" y2="70" />
            <line x1="85" y1="62" x2="85" y2="78" /><line x1="77" y1="70" x2="93" y2="70" />
          </g>
        )}

        {/* 6. BOCA (20 opciones — sin borde negro forzado) */}
        {mouth.shape === "smile" && <path d="M52 91 Q70 104 88 91" fill="none" stroke={mouth.sec} strokeWidth="3.8" strokeLinecap="round" />}
        {mouth.shape === "bigSmile" && <path d="M48 89 Q70 109 92 89 Z" fill={mouth.pri} />}
        {mouth.shape === "grill" && (
          <g fill={mouth.pri} stroke={mouth.sec} strokeWidth="2">
            <rect x="48" y="88" width="44" height="14" rx="5" />
            <line x1="59" y1="88" x2="59" y2="102" />
            <line x1="70" y1="88" x2="70" y2="102" />
            <line x1="81" y1="88" x2="81" y2="102" />
          </g>
        )}
        {mouth.shape === "cat" && <path d="M54 93 Q62 100 70 93 Q78 100 86 93" fill="none" stroke={mouth.sec} strokeWidth="3.4" strokeLinecap="round" />}
        {mouth.shape === "eq" && (
          <g fill={mouth.pri}>
            <rect x="50" y="92" width="6" height="10" rx="2" />
            <rect x="60" y="88" width="6" height="14" rx="2" />
            <rect x="70" y="90" width="6" height="12" rx="2" />
            <rect x="80" y="93" width="6" height="9" rx="2" />
          </g>
        )}
        {mouth.shape === "surprised" && <circle cx="70" cy="95" r="7" fill={mouth.pri} />}
        {mouth.shape === "mustache" && <path d="M46 95 Q58 84 70 92 Q82 84 94 95 Q82 100 70 95 Q58 100 46 95 Z" fill={mouth.sec} />}
        {mouth.shape === "vampire" && (
          <g>
            <path d="M52 92 Q70 100 88 92" fill="none" stroke={mouth.sec} strokeWidth="3.2" strokeLinecap="round" />
            <polygon points="57,94 61,102 65,95" fill={mouth.pri} />
            <polygon points="75,95 79,102 83,94" fill={mouth.pri} />
          </g>
        )}
        {mouth.shape === "candyCane" && (
          <g>
            <path d="M56 93 Q70 101 84 93" fill="none" stroke={mouth.sec} strokeWidth="3.2" strokeLinecap="round" />
            <path d="M80 95 L92 106 Q97 110 93 115" fill="none" stroke="#DC2626" strokeWidth="5" strokeLinecap="round" />
            <path d="M80 95 L92 106" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeDasharray="3 4" />
          </g>
        )}
        {mouth.shape === "flat" && <line x1="54" y1="95" x2="86" y2="95" stroke={mouth.sec} strokeWidth="3.8" strokeLinecap="round" />}
        {mouth.shape === "smirk" && <path d="M56 96 Q74 98 86 90" fill="none" stroke={mouth.sec} strokeWidth="3.6" strokeLinecap="round" />}
        {mouth.shape === "zigzag" && <polyline points="50,95 57,90 64,98 71,90 78,98 85,90 90,95" fill="none" stroke={mouth.sec} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
        {mouth.shape === "speaker" && (
          <g fill={mouth.sec}>
            <circle cx="58" cy="94" r="2.2" /><circle cx="66" cy="94" r="2.2" /><circle cx="74" cy="94" r="2.2" /><circle cx="82" cy="94" r="2.2" />
            <circle cx="62" cy="99" r="2.2" /><circle cx="70" cy="99" r="2.2" /><circle cx="78" cy="99" r="2.2" />
          </g>
        )}
        {mouth.shape === "whistle" && <circle cx="75" cy="95" r="4.5" fill={mouth.sec} />}
        {mouth.shape === "tongue" && (
          <g>
            <path d="M54 92 Q70 100 86 92" fill="none" stroke={mouth.sec} strokeWidth="3.4" strokeLinecap="round" />
            <path d="M64 96 Q70 108 76 96 Z" fill="#F43F5E" />
          </g>
        )}
        {mouth.shape === "wave" && <path d="M50 95 Q57 89 64 95 T78 95 T90 95" fill="none" stroke={mouth.sec} strokeWidth="3.2" strokeLinecap="round" />}
        {mouth.shape === "dots3" && (
          <g fill={mouth.pri}>
            <circle cx="58" cy="95" r="3.5" /><circle cx="70" cy="95" r="3.5" /><circle cx="82" cy="95" r="3.5" />
          </g>
        )}
        {mouth.shape === "bowMouth" && (
          <g fill={mouth.pri}>
            <polygon points="58,91 70,95 58,99" /><polygon points="82,91 70,95 82,99" />
          </g>
        )}
        {mouth.shape === "hollySmile" && (
          <g>
            <path d="M52 92 Q70 102 88 92" fill="none" stroke={mouth.sec} strokeWidth="3.4" strokeLinecap="round" />
            <circle cx="88" cy="92" r="3.5" fill="#DC2626" />
          </g>
        )}

        {/* 7. ACCESORIOS NAVIDEÑOS (20 opciones — CERO bordes negros) */}
        {acc.shape === "santaHat" && (
          <g>
            <path d="M36 45 Q66 6 106 34 Q96 42 104 45 Z" fill={acc.pri} />
            <rect x="31" y="40" width="76" height="11" rx="5.5" fill={acc.sec} />
            <circle cx="107" cy="36" r="7.5" fill={acc.sec} />
          </g>
        )}
        {acc.shape === "elfHat" && (
          <g>
            <path d="M36 45 Q70 8 104 45 Z" fill={acc.pri} />
            <polygon points="34,45 46,37 58,45 70,37 82,45 94,37 106,45" fill={acc.sec} />
            <circle cx="70" cy="14" r="5" fill="#F59E0B" />
          </g>
        )}
        {acc.shape === "antlers" && (
          <g fill="none" stroke={acc.pri} strokeWidth="5" strokeLinecap="round">
            <path d="M46 42 L34 16 M39 28 L26 24 M42 22 L48 14" />
            <path d="M94 42 L106 16 M101 28 L114 24 M98 22 L92 14" />
          </g>
        )}
        {acc.shape === "scarf" && (
          <g>
            <rect x="36" y="106" width="68" height="14" rx="7" fill={acc.pri} />
            <rect x="82" y="114" width="15" height="20" rx="4" fill={acc.pri} />
            <line x1="48" y1="106" x2="48" y2="120" stroke={acc.sec} strokeWidth="4" />
            <line x1="68" y1="106" x2="68" y2="120" stroke={acc.sec} strokeWidth="4" />
            <line x1="82" y1="126" x2="97" y2="126" stroke={acc.sec} strokeWidth="3.5" />
          </g>
        )}
        {acc.shape === "santaBeard" && (
          <path d="M36 88 Q40 124 70 126 Q100 124 104 88 Q90 100 70 98 Q50 100 36 88 Z" fill={acc.sec} />
        )}
        {acc.shape === "fairyLights" && (
          <g>
            <path d="M32 48 Q70 60 108 48" fill="none" stroke={acc.sec} strokeWidth="2.4" />
            <circle cx="44" cy="52" r="4.5" fill="#EF4444" />
            <circle cx="62" cy="55" r="4.5" fill="#F59E0B" />
            <circle cx="78" cy="55" r="4.5" fill="#10B981" />
            <circle cx="96" cy="52" r="4.5" fill="#38BDF8" />
          </g>
        )}
        {acc.shape === "holly" && (
          <g>
            <ellipse cx="86" cy="40" rx="11" ry="5" fill="#15803D" transform="rotate(-24 86 40)" />
            <ellipse cx="100" cy="44" rx="11" ry="5" fill="#15803D" transform="rotate(20 100 44)" />
            <circle cx="92" cy="43" r="3.8" fill={acc.pri} />
            <circle cx="97" cy="46" r="3.4" fill={acc.pri} />
          </g>
        )}
        {acc.shape === "rudolphNose" && (
          <g>
            <circle cx="70" cy="83" r="8" fill={acc.pri} />
            <circle cx="67" cy="80" r="2.4" fill="#FFF" opacity="0.8" />
          </g>
        )}
        {acc.shape === "halo" && <ellipse cx="70" cy="20" rx="26" ry="7" fill="none" stroke={acc.pri} strokeWidth="4.2" />}
        {acc.shape === "glasses" && (
          <g fill={acc.sec} fillOpacity="0.22" stroke={acc.pri} strokeWidth="3.2">
            <rect x="42" y="59" width="24" height="20" rx="5" />
            <rect x="74" y="59" width="24" height="20" rx="5" />
            <line x1="66" y1="69" x2="74" y2="69" />
          </g>
        )}
        {acc.shape === "beanie" && (
          <g>
            <path d="M36 46 A34 26 0 0 1 104 46 Z" fill={acc.pri} />
            <rect x="33" y="42" width="74" height="10" rx="5" fill={acc.sec} />
            <circle cx="70" cy="18" r="6" fill={acc.sec} />
          </g>
        )}
        {acc.shape === "topHat" && (
          <g>
            <rect x="48" y="14" width="44" height="28" rx="4" fill={acc.pri} />
            <rect x="48" y="34" width="44" height="6" fill={acc.sec} />
            <rect x="34" y="39" width="72" height="7" rx="3.5" fill={acc.pri} />
          </g>
        )}
        {acc.shape === "bowTie" && (
          <g fill={acc.pri}>
            <polygon points="52,110 70,118 52,126" />
            <polygon points="88,110 70,118 88,126" />
            <circle cx="70" cy="118" r="5" fill={acc.sec} />
          </g>
        )}
        {acc.shape === "wreath" && (
          <g>
            <circle cx="70" cy="30" r="14" fill="none" stroke="#15803D" strokeWidth="7" />
            <circle cx="70" cy="43" r="4" fill={acc.pri} />
          </g>
        )}
        {acc.shape === "partyHat" && (
          <g>
            <polygon points="70,10 46,44 94,44" fill={acc.pri} />
            <circle cx="70" cy="10" r="5" fill={acc.sec} />
            <line x1="56" y1="32" x2="84" y2="32" stroke={acc.sec} strokeWidth="3.5" />
          </g>
        )}
        {acc.shape === "snowflakePin" && (
          <g stroke={acc.sec} strokeWidth="2.6" strokeLinecap="round">
            <circle cx="96" cy="48" r="9" fill={acc.pri} stroke="none" />
            <line x1="96" y1="42" x2="96" y2="54" />
            <line x1="90" y1="48" x2="102" y2="48" />
          </g>
        )}
        {acc.shape === "cheeks" && (
          <g fill={acc.pri} opacity="0.45">
            <ellipse cx="44" cy="84" rx="7" ry="4.5" />
            <ellipse cx="96" cy="84" rx="7" ry="4.5" />
          </g>
        )}
        {acc.shape === "sweaterCollar" && (
          <path d="M36 108 Q70 124 104 108 L104 122 Q70 134 36 122 Z" fill={acc.pri} />
        )}
        {acc.shape === "sunglasses" && (
          <g>
            <path d="M39 62 L66 62 L63 77 Q52 82 42 75 Z" fill={acc.pri} />
            <path d="M74 62 L101 62 L98 75 Q88 82 77 77 Z" fill={acc.pri} />
            <line x1="65" y1="65" x2="75" y2="65" stroke={acc.sec} strokeWidth="3.2" />
          </g>
        )}
      </svg>
    </div>
  );
}, areRobotPropsEqual);

export default RobotAvatar;
