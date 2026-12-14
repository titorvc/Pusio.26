/**
 * PUSIO.26 — MOTOR BOTTTS EDITORIAL NAVIDEÑO (7 CATEGORÍAS × 20 OPCIONES = 140)
 * - Cabeza: solo color principal (sin botón de color secundario)
 * - Resto de categorías: Color Primario + Color Secundario
 * - Cero bordes negros en los elementos
 * - Sin antenita por defecto (top.shape = 'none')
 */

export const STUDIO_CATEGORIES = [
  { key: "face", label: "Cabeza", hasSec: false, priLabel: "Color principal" },
  { key: "eyes", label: "Ojos", hasSec: true, priLabel: "Mirada / Brillo", secLabel: "Marco / Fondo" },
  { key: "mouth", label: "Boca", hasSec: true, priLabel: "Interior / Detalle", secLabel: "Trazo" },
  { key: "top", label: "Superior", hasSec: true, priLabel: "Elemento", secLabel: "Detalle" },
  { key: "sides", label: "Laterales", hasSec: true, priLabel: "Pieza lateral", secLabel: "Acento" },
  { key: "accessory", label: "Navidad", hasSec: true, priLabel: "Color principal", secLabel: "Detalle / Borde" },
  { key: "bg", label: "Fondo", hasSec: true, priLabel: "Fondo base", secLabel: "Patrón / Acento" }
];

export const STUDIO_SHAPES = {
  face: [
    { id: "round", label: "Redonda" },
    { id: "square", label: "Cuadrada" },
    { id: "capsule", label: "Cápsula" },
    { id: "hex", label: "Hexágono" },
    { id: "tv", label: "Retro TV" },
    { id: "diamond", label: "Diamante" },
    { id: "octagon", label: "Octágono" },
    { id: "ornament", label: "Esfera Nav." },
    { id: "classic", label: "Clásico" },
    { id: "heartBot", label: "Corazón" },
    { id: "shield", label: "Escudo" },
    { id: "squircle", label: "Squircle" },
    { id: "dome", label: "Domo" },
    { id: "trapezoid", label: "Trapecio" },
    { id: "wideBot", label: "Ancho" },
    { id: "tallBot", label: "Alto" },
    { id: "starFace", label: "Estrella" },
    { id: "gingerbread", label: "Galleta" },
    { id: "giftBox", label: "Regalo" },
    { id: "snowman", label: "Muñeco Nieve" }
  ],
  eyes: [
    { id: "eva", label: "Eva" },
    { id: "happy", label: "Felices" },
    { id: "visor", label: "Visor Cyber" },
    { id: "round", label: "Clásicos" },
    { id: "wink", label: "Guiño" },
    { id: "stars", label: "Estrellas" },
    { id: "sleepy", label: "Chill" },
    { id: "pixel", label: "Pixel" },
    { id: "hearts", label: "Corazones" },
    { id: "monocle", label: "Monóculo" },
    { id: "holidayLights", label: "Luces LED" },
    { id: "treeGlasses", label: "Lentes Pino" },
    { id: "cyclops", label: "Cíclope" },
    { id: "sensor", label: "Sensor 3" },
    { id: "angry", label: "Serio" },
    { id: "surprised", label: "Asombro" },
    { id: "shades", label: "Lentes Sol" },
    { id: "spiral", label: "Hipnosis" },
    { id: "sparkles", label: "Brillos" },
    { id: "snowflakeEyes", label: "Copos Nieve" }
  ],
  mouth: [
    { id: "none", label: "Ninguno" },
    { id: "smile", label: "Sonrisa" },
    { id: "bigSmile", label: "Gran Sonrisa" },
    { id: "grill", label: "Rejilla" },
    { id: "cat", label: "Gato" },
    { id: "eq", label: "Equalizer" },
    { id: "surprised", label: "Sorpresa" },
    { id: "mustache", label: "Bigote" },
    { id: "vampire", label: "Colmillos" },
    { id: "candyCane", label: "Bastón Dulce" },
    { id: "flat", label: "Minimal" },
    { id: "smirk", label: "Pícaro" },
    { id: "zigzag", label: "Zigzag" },
    { id: "speaker", label: "Bocina" },
    { id: "whistle", label: "Silbido" },
    { id: "tongue", label: "Lengua" },
    { id: "wave", label: "Onda" },
    { id: "dots3", label: "3 Puntos" },
    { id: "bowMouth", label: "Moñito" },
    { id: "hollySmile", label: "Sonrisa Acebo" }
  ],
  top: [
    { id: "none", label: "Ninguno" },
    { id: "antenna", label: "Antena" },
    { id: "twinAntenna", label: "Doble Antena" },
    { id: "radar", label: "Radar" },
    { id: "bulb", label: "Foco" },
    { id: "crown", label: "Corona" },
    { id: "starBethlehem", label: "Estrella Belén" },
    { id: "pineTree", label: "Pino Navideño" },
    { id: "giftBow", label: "Moño Regalo" },
    { id: "horns", label: "Cuernitos" },
    { id: "propeller", label: "Hélice" },
    { id: "catEars", label: "Orejas Gato" },
    { id: "mohawk", label: "Cresta" },
    { id: "satellite", label: "Satélite" },
    { id: "candle", label: "Velita Nav." },
    { id: "bellTop", label: "Campana" },
    { id: "snowflakeTop", label: "Copo Nieve" },
    { id: "leafSprout", label: "Brote" },
    { id: "beaniePom", label: "Pompón" },
    { id: "musicNote", label: "Nota Musical" }
  ],
  sides: [
    { id: "none", label: "Ninguno" },
    { id: "headphones", label: "Audífonos" },
    { id: "cables", label: "Cables" },
    { id: "elfEars", label: "Orejas Elfo" },
    { id: "ornaments", label: "Esferas Nav." },
    { id: "wings", label: "Alas" },
    { id: "thrusters", label: "Propulsores" },
    { id: "gears", label: "Engranes" },
    { id: "bells", label: "Campanitas" },
    { id: "bolts", label: "Tornillos" },
    { id: "roundPads", label: "Discos" },
    { id: "squarePads", label: "Bloques" },
    { id: "miniAntennas", label: "Mini Antenas" },
    { id: "earmuffs", label: "Orejeras" },
    { id: "starsSide", label: "Estrellitas" },
    { id: "candySides", label: "Caramelos" },
    { id: "fins", label: "Aletas" },
    { id: "heartsSide", label: "Corazones" },
    { id: "speakersSide", label: "Bocinas" },
    { id: "ribbons", label: "Listones" }
  ],
  accessory: [
    { id: "none", label: "Ninguno" },
    { id: "santaHat", label: "Gorro Santa" },
    { id: "elfHat", label: "Gorro Elfo" },
    { id: "antlers", label: "Cuernos Reno" },
    { id: "scarf", label: "Bufanda Nav." },
    { id: "santaBeard", label: "Barba Santa" },
    { id: "fairyLights", label: "Serie Luces" },
    { id: "holly", label: "Acebo" },
    { id: "rudolphNose", label: "Nariz Rodolfo" },
    { id: "halo", label: "Halo Ángel" },
    { id: "glasses", label: "Lentes" },
    { id: "beanie", label: "Gorro Invierno" },
    { id: "topHat", label: "Sombrero Copa" },
    { id: "bowTie", label: "Corbatín" },
    { id: "wreath", label: "Corona Nav." },
    { id: "partyHat", label: "Gorro Fiesta" },
    { id: "snowflakePin", label: "Broche Copo" },
    { id: "cheeks", label: "Chapitas" },
    { id: "sweaterCollar", label: "Cuello Suéter" },
    { id: "sunglasses", label: "Gafas Playa" }
  ],
  bg: [
    { id: "solid", label: "Sólido" },
    { id: "snow", label: "Nieve" },
    { id: "candyStripes", label: "Bastón Nav." },
    { id: "stars", label: "Estrellas" },
    { id: "sparkles", label: "Destellos" },
    { id: "waves", label: "Olas Chelem" },
    { id: "grid", label: "Cuadrícula" },
    { id: "rings", label: "Anillos" },
    { id: "dots", label: "Puntos" },
    { id: "sunburst", label: "Rayos" },
    { id: "confetti", label: "Confeti" },
    { id: "diamondsBg", label: "Rombos" },
    { id: "diagonal", label: "Diagonales" },
    { id: "aurora", label: "Aurora" },
    { id: "pinePattern", label: "Pinos" },
    { id: "bokeh", label: "Bokeh" },
    { id: "horizon", label: "Horizonte" },
    { id: "cornerGlow", label: "Halo Esquina" },
    { id: "frame", label: "Marco Fino" },
    { id: "nightSky", label: "Noche Chelem" }
  ]
};

export const EDITORIAL_SWATCHES = [
  "#0EA5E9", "#0284C7", "#2563EB", "#4F46E5",
  "#7C3AED", "#C026D3", "#DC2626", "#991B1B",
  "#C26D4A", "#D97706", "#C59B27", "#15803D",
  "#0D9488", "#18181B", "#64748B", "#F8FAFC",
  "#FEF3C7", "#E0F2FE"
];

function hslToHex(hslObj, fallback) {
  if (!hslObj || typeof hslObj !== "object") return fallback;
  const h = Number(hslObj.h ?? 200);
  const s = Math.max(0, Math.min(100, Number(hslObj.s ?? 70))) / 100;
  const l = Math.max(0, Math.min(100, Number(hslObj.l ?? 50))) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function darkenHex(hex, factor = 0.78) {
  if (typeof hex !== "string" || !hex.startsWith("#") || hex.length !== 7) return "#334155";
  const r = Math.round(parseInt(hex.slice(1, 3), 16) * factor);
  const g = Math.round(parseInt(hex.slice(3, 5), 16) * factor);
  const b = Math.round(parseInt(hex.slice(5, 7), 16) * factor);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export function normalizeRobotConfig(raw, seedStr = "pusio") {
  const hash = Array.from(String(seedStr || "p")).reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const defaultFacePri = EDITORIAL_SWATCHES[hash % 13];
  const defaults = {
    face: { shape: STUDIO_SHAPES.face[hash % STUDIO_SHAPES.face.length].id, pri: defaultFacePri, sec: darkenHex(defaultFacePri) },
    eyes: { shape: STUDIO_SHAPES.eyes[hash % STUDIO_SHAPES.eyes.length].id, pri: "#38BDF8", sec: "#1E293B" },
    mouth: { shape: STUDIO_SHAPES.mouth[1 + (hash % (STUDIO_SHAPES.mouth.length - 1))].id, pri: "#F8FAFC", sec: "#1E293B" },
    top: { shape: "none", pri: "#C59B27", sec: "#F8FAFC" },
    sides: { shape: STUDIO_SHAPES.sides[1 + (hash % (STUDIO_SHAPES.sides.length - 1))].id, pri: defaultFacePri, sec: "#F8FAFC" },
    accessory: { shape: hash % 2 === 0 ? "santaHat" : "none", pri: "#DC2626", sec: "#F8FAFC" },
    bg: { shape: "snow", pri: "#E0F2FE", sec: "#0284C7" }
  };

  if (!raw || typeof raw !== "object" || Object.keys(raw).length === 0) {
    return defaults;
  }

  const out = {};
  for (const cat of STUDIO_CATEGORIES.map((c) => c.key)) {
    const val = raw[cat];
    const allowed = new Set(STUDIO_SHAPES[cat].map((s) => s.id));
    if (val && typeof val === "object") {
      const rawShape = String(val.shape || "").trim();
      const mappedShape = allowed.has(rawShape)
        ? rawShape
        : STUDIO_SHAPES[cat].find((s) => rawShape.toLowerCase().includes(s.id.toLowerCase()))?.id || defaults[cat].shape;

      let pri = defaults[cat].pri;
      if (typeof val.pri === "string" && val.pri.startsWith("#")) pri = val.pri;
      else if (val.pri && typeof val.pri === "object") pri = hslToHex(val.pri, defaults[cat].pri);
      else if (typeof val.color === "string" && val.color.startsWith("#")) pri = val.color;

      let sec = cat === "face" ? darkenHex(pri) : defaults[cat].sec;
      if (cat !== "face") {
        if (typeof val.sec === "string" && val.sec.startsWith("#")) sec = val.sec;
        else if (val.sec && typeof val.sec === "object") sec = hslToHex(val.sec, defaults[cat].sec);
      }

      out[cat] = { shape: mappedShape, pri, sec };
    } else {
      out[cat] = { ...defaults[cat] };
    }
  }
  return out;
}

export function randomRobotConfig() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const facePri = pick(EDITORIAL_SWATCHES.slice(0, 14));
  const festiveAcc = pick(STUDIO_SHAPES.accessory.slice(1));
  return {
    face: { shape: pick(STUDIO_SHAPES.face).id, pri: facePri, sec: darkenHex(facePri) },
    eyes: { shape: pick(STUDIO_SHAPES.eyes).id, pri: pick(["#38BDF8", "#F59E0B", "#10B981", "#F43F5E", "#FFFFFF"]), sec: "#1E293B" },
    mouth: { shape: pick(STUDIO_SHAPES.mouth).id, pri: pick(["#F8FAFC", "#F59E0B", "#DC2626"]), sec: "#1E293B" },
    top: { shape: pick(STUDIO_SHAPES.top).id, pri: pick(["#C59B27", "#15803D", "#DC2626", "#0EA5E9"]), sec: "#F8FAFC" },
    sides: { shape: pick(STUDIO_SHAPES.sides).id, pri: pick([facePri, "#15803D", "#DC2626", "#C59B27"]), sec: "#F8FAFC" },
    accessory: { shape: festiveAcc.id, pri: pick(["#DC2626", "#15803D", "#C59B27", "#0284C7"]), sec: "#F8FAFC" },
    bg: { shape: pick(STUDIO_SHAPES.bg).id, pri: pick(["#E0F2FE", "#FEF3C7", "#FEE2E2", "#DCFCE7", "#F1F5F9"]), sec: pick(["#0284C7", "#DC2626", "#15803D", "#C59B27"]) }
  };
}
