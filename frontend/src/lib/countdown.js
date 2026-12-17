/**
 * Utilidades de cuenta regresiva en vivo, clasificación de súper y mensaje de WhatsApp.
 */

const EQUIPMENT_RE =
  /(laptop|controlador|bocina|sonido|consola|switch|nintendo|proyector|hdmi|dock|cable|extensi[oó]n|multicontacto|control|mando|equipo|material principal|accesorios|coordinaci[oó]n|montaje|hielera|micr[oó]fono|mesa|silla|asador|parrilla|carb[oó]n encendido|juego|cartas|baraja|bal[oó]n|pelota)/i;

export function isEquipmentSupply(supply) {
  if (!supply) return false;
  if (supply.is_non_edible) return true;
  return EQUIPMENT_RE.test(String(supply.name || ""));
}

export function computeCountdown(targetIso, nowMs = Date.now()) {
  if (!targetIso) {
    return { expired: false, days: 0, hours: 0, minutes: 0, seconds: 0, compact: "--", short: "--" };
  }
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { expired: false, days: 0, hours: 0, minutes: 0, seconds: 0, compact: "--", short: "--" };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0, compact: "00:00:00", short: "Cerrado" };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n) => String(n).padStart(2, "0");

  const compact = days > 0
    ? `${days}d ${pad(hours)}h ${pad(minutes)}m`
    : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  const short = days > 0 ? `${days}d ${hours}h` : `${hours}h ${pad(minutes)}m`;

  return { expired: false, days, hours, minutes, seconds, compact, short };
}

export function classifySuperCategory(rawName) {
  const s = String(rawName || "").toLowerCase();
  if (/(hielo|refresco|coca|agua|cerveza|chela|alcohol|ron|tequila|mezcal|vodka|vino|jugo|mineral|squirt|clamato|hielos|bebida)/.test(s)) {
    return "Bebidas y Hielo";
  }
  if (/(carne|pollo|arrachera|chistorra|salchicha|chorizo|bistec|costilla|hamburguesa|jam[oó]n|tocino|pescado|camar[oó]n|marisco|queso|longaniza)/.test(s)) {
    return "Carnes y Parrilla";
  }
  if (/(pan|tortilla|tostada|totopo|papas|sabritas|botana|cacahuate|galleta|pastel|postre|dulce|chocolate|bombon|bomb[oó]n|churro|bolillo|medias noches)/.test(s)) {
    return "Botanas, Pan y Postres";
  }
  if (/(lim[oó]n|cebolla|tomate|jitomate|chile|aguacate|cilantro|lechuga|fruta|verdura|pi[ñn]a|naranja|pepino|salsa|guacamole|aderezo|catsup|mostaza|mayonesa|sal|aceite)/.test(s)) {
    return "Frutas, Verduras y Salsas";
  }
  if (/(vaso|plato|servilleta|cubierto|tenedor|bolsa|basura|aluminio|carb[oó]n|ocote|encendedor|papel|limpieza|jab[oó]n|trapo)/.test(s)) {
    return "Desechables y Carbón";
  }
  return "Otros del Súper";
}

export const SUPER_CATEGORY_ORDER = [
  "Bebidas y Hielo",
  "Carnes y Parrilla",
  "Botanas, Pan y Postres",
  "Frutas, Verduras y Salsas",
  "Desechables y Carbón",
  "Otros del Súper"
];

export function buildSupermarketGroups(bootstrap) {
  const activities = bootstrap?.activities || [];
  const supplies = bootstrap?.supplies || [];
  const actById = new Map(activities.map((a) => [a.id, a]));

  const items = [];
  supplies.forEach((s) => {
    if (isEquipmentSupply(s)) return;
    const parent = s.activity_id ? actById.get(s.activity_id) : null;
    if (parent && parent.decision_status === "cancelled") return;
    items.push({
      ...s,
      sourceTitle: parent ? parent.title : "Básico de casa",
      sourceStatus: parent ? parent.decision_status : "confirmed",
      category: classifySuperCategory(s.name)
    });
  });

  const grouped = new Map();
  SUPER_CATEGORY_ORDER.forEach((cat) => grouped.set(cat, []));
  items.forEach((it) => {
    const arr = grouped.get(it.category) || [];
    arr.push(it);
    grouped.set(it.category, arr);
  });

  return SUPER_CATEGORY_ORDER
    .map((cat) => ({
      category: cat,
      items: (grouped.get(cat) || []).sort((a, b) => a.name.localeCompare(b.name, "es"))
    }))
    .filter((g) => g.items.length > 0);
}

export function buildSupermarketPlainText(groups, checkedSet) {
  const lines = ["🛒 LISTA DEL SÚPER — POSADA CHELEM 2026", ""];
  groups.forEach((g) => {
    const pending = g.items.filter((it) => !checkedSet.has(it.id));
    if (pending.length === 0) return;
    lines.push(`▸ ${g.category.toUpperCase()}`);
    pending.forEach((it) => {
      const qty = it.qty_hint ? ` (${it.qty_hint})` : it.target_qty > 1 ? ` (×${it.target_qty})` : "";
      const src = it.sourceTitle && it.sourceTitle !== "Básico de casa" ? ` — ${it.sourceTitle}` : "";
      lines.push(`  [ ] ${it.name}${qty}${src}`);
    });
    lines.push("");
  });
  return lines.join("\n").trim();
}

export function buildWhatsAppGroupMessage(urlOverride = "") {
  const link = urlOverride || (typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "https://pusio26.app");
  return [
    "🎄 *POSADA CHELEM 2026 — ÚLTIMO DÍA PARA DECIDIR* 🏖️",
    "",
    "Mañana viernes voy al súper, así que *hoy jueves a las 11:59 PM cerramos votaciones* para dejar todo definido.",
    "",
    "Entra aquí (te toma 2 minutos):",
    `👉 ${link}`,
    "",
    "*Solo son 3 pasos:*",
    "1️⃣ Vota *Sí / No* en los planes, apúntate como responsable si te rifas y marca si llevas equipo o juego de mesa.",
    "2️⃣ Elige *en qué coche te vas* para ver hora y punto de salida (o marca si llegas por tu cuenta).",
    "3️⃣ Arma tu *Pus.io*, elige tu título desbloqueado y *descarga tu tarjeta resumen* para mandarla aquí al grupo 📸",
    "",
    "¡A las 11:59 PM se cierra la app y con eso nos vamos al súper! 🛒🔥"
  ].join("\n");
}
