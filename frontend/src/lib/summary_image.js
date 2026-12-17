/**
 * Generador de tarjeta PNG móvil (1200px Retina) de "Mi resumen" + Estado Gráfico del Grupo.
 * Altura calculada con precisión exacta (0 recortes) y Avatar SVG renderizado a resolución completa.
 */

const LEVEL_COLORS_LIGHT = {
  stone: "#CBD5E1",
  green: "#1F5E43",
  mandarin: "#F97316",
  indigo: "#4F46E5",
  gold: "#D97706",
  ruby: "#E11D48"
};

const LEVEL_COLORS_DARK = {
  stone: "#52525B",
  green: "#34D399",
  mandarin: "#FB923C",
  indigo: "#818CF8",
  gold: "#FBBF24",
  ruby: "#FB7185"
};

const RANK_COLORS_LIGHT = {
  base: "#64748B",
  notable: "#1F5E43",
  distinguished: "#EA580C",
  master: "#4F46E5",
  legacy: "#E11D48"
};

const RANK_COLORS_DARK = {
  base: "#A1A1AA",
  notable: "#34D399",
  distinguished: "#FB923C",
  master: "#818CF8",
  legacy: "#FB7185"
};

function tierColorForPct(pct, colors) {
  if (pct <= 0) return colors.stone;
  if (pct < 25) return colors.green;
  if (pct < 50) return colors.mandarin;
  if (pct < 75) return colors.indigo;
  if (pct < 100) return colors.gold;
  return colors.ruby;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function truncateText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function loadSvgElementAsImage(svgEl) {
  return new Promise((resolve) => {
    if (!svgEl) {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 600);
    try {
      const clone = svgEl.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", "160");
      clone.setAttribute("height", "160");
      const xml = new XMLSerializer().serializeToString(clone);
      const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
      const img = new Image();
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      img.src = url;
    } catch {
      finish(null);
    }
  });
}

export function dataUrlToBlob(dataUrl, BlobCtor) {
  const str = String(dataUrl || "");
  const commaIdx = str.indexOf(",");
  if (commaIdx < 0) return null;
  const header = str.slice(0, commaIdx);
  const b64 = str.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : "image/png";

  let bytes;
  if (typeof atob === "function") {
    const binary = atob(b64);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
  } else if (typeof Buffer !== "undefined") {
    bytes = new Uint8Array(Buffer.from(b64, "base64"));
  } else {
    return null;
  }

  const Ctor = BlobCtor || (typeof Blob !== "undefined" ? Blob : null);
  if (!Ctor) return null;
  return new Ctor([bytes], { type: mime });
}

export function createPngFile(blob, filename, FileCtor) {
  if (!blob) return null;
  const Ctor = FileCtor || (typeof File !== "undefined" ? File : null);
  if (typeof Ctor !== "function") return null;
  try {
    return new Ctor([blob], filename, { type: "image/png" });
  } catch {
    return null;
  }
}

export function isInAppWebView(nav) {
  const ua = String((nav && nav.userAgent) || "");
  return /\b(WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Messenger|Line\/|TikTok|BytedanceWebview|wv)\b/i.test(ua);
}

export function isIosDevice(nav) {
  const ua = String((nav && nav.userAgent) || "");
  const platform = String((nav && nav.platform) || "");
  const touchPoints = Number(nav && nav.maxTouchPoints) || 0;
  return /iPad|iPhone|iPod/i.test(ua) || (platform === "MacIntel" && touchPoints > 1);
}

export function isTouchOrMobileEnvironment(win, nav) {
  const ua = String((nav && nav.userAgent) || "");
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  if (isIosDevice(nav)) return true;
  if (win && typeof win.matchMedia === "function") {
    try {
      if (win.matchMedia("(pointer: coarse)").matches) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

export function triggerDomAnchorDownload(doc, href, filename) {
  if (!doc || !href) return false;
  try {
    const link = doc.createElement("a");
    link.download = filename;
    link.href = href;
    link.rel = "noopener";
    link.style.display = "none";
    const parent = doc.body || doc.documentElement;
    if (parent && typeof parent.appendChild === "function") {
      parent.appendChild(link);
    }
    link.click();
    if (parent && typeof parent.removeChild === "function" && link.parentNode === parent) {
      parent.removeChild(link);
    }
    return true;
  } catch {
    return false;
  }
}

export async function tryNativeFileShare(pngFile, shareTitle, navOverride) {
  const nav = navOverride || (typeof navigator !== "undefined" ? navigator : null);
  if (!pngFile || !nav || typeof nav.share !== "function") {
    return { status: "unsupported" };
  }
  try {
    if (typeof nav.canShare === "function" && !nav.canShare({ files: [pngFile] })) {
      return { status: "unsupported" };
    }
  } catch {
    return { status: "unsupported" };
  }
  try {
    await nav.share({ files: [pngFile], title: shareTitle });
    return { status: "shared" };
  } catch (err) {
    if (err && err.name === "AbortError") {
      return { status: "cancelled" };
    }
    try {
      await nav.share({ files: [pngFile] });
      return { status: "shared" };
    } catch (err2) {
      if (err2 && err2.name === "AbortError") {
        return { status: "cancelled" };
      }
      return { status: "failed", error: err2 || err };
    }
  }
}

/**
 * Flujo Opción B para exportar PNG en celular y escritorio:
 * - WebViews (WhatsApp/Instagram/Facebook): abre vista previa directa (evita bloqueo silencioso).
 * - Móvil con Web Share de archivos: intenta compartir síncronamente; si falla (ej. NotAllowedError), abre vista previa.
 * - iOS sin Web Share de archivos: abre vista previa (enlace real + mantener presionado para Guardar en Fotos).
 * - Escritorio o Android sin Web Share: descarga directa con <a download> adjunto al DOM + revocación segura (60s).
 */
export async function sharePreviewImage(preview) {
  if (!preview) return { status: "unsupported" };
  if (preview.pngFile) {
    return tryNativeFileShare(preview.pngFile, preview.shareTitle || "Resumen Pusio.26");
  }
  return { status: "unsupported" };
}

export async function exportCanvasPng({
  canvas,
  filename,
  shareTitle = "Resumen Pusio.26",
  onFallbackPreview = null,
  env = null
}) {
  if (!canvas) return { ok: false, method: "error" };
  const win = (env && env.window) || (typeof window !== "undefined" ? window : null);
  const doc = (env && env.document) || (typeof document !== "undefined" ? document : null);
  const nav = (env && env.navigator) || (typeof navigator !== "undefined" ? navigator : null);
  const urlApi = (env && env.URL) || (typeof URL !== "undefined" ? URL : null);

  const dataUrl = canvas.toDataURL("image/png");
  const blob = dataUrlToBlob(dataUrl, env && env.Blob);
  const pngFile = blob ? createPngFile(blob, filename, env && env.File) : null;
  const objectUrl =
    blob && urlApi && typeof urlApi.createObjectURL === "function"
      ? urlApi.createObjectURL(blob)
      : null;

  const canShare = Boolean(pngFile && nav && typeof nav.share === "function");
  const previewPayload = { dataUrl, objectUrl, blob, pngFile, filename, shareTitle, canShare };
  const isWebView = isInAppWebView(nav);
  const isIos = isIosDevice(nav);
  const isMobile = isTouchOrMobileEnvironment(win, nav);

  if (isWebView && typeof onFallbackPreview === "function") {
    onFallbackPreview(previewPayload);
    return { ok: true, method: "preview" };
  }

  if (isMobile && pngFile && nav && typeof nav.share === "function") {
    const shareRes = await tryNativeFileShare(pngFile, shareTitle, nav);
    if (shareRes.status === "shared") {
      if (objectUrl && urlApi && typeof urlApi.revokeObjectURL === "function") {
        setTimeout(() => { try { urlApi.revokeObjectURL(objectUrl); } catch {} }, 60000);
      }
      return { ok: true, method: "shared" };
    }
    if (shareRes.status === "cancelled") {
      if (objectUrl && urlApi && typeof urlApi.revokeObjectURL === "function") {
        setTimeout(() => { try { urlApi.revokeObjectURL(objectUrl); } catch {} }, 5000);
      }
      return { ok: true, method: "cancelled" };
    }
    if (typeof onFallbackPreview === "function") {
      onFallbackPreview(previewPayload);
      return { ok: true, method: "preview" };
    }
  }

  if (isMobile && isIos && typeof onFallbackPreview === "function") {
    onFallbackPreview(previewPayload);
    return { ok: true, method: "preview" };
  }

  const downloadHref = objectUrl || dataUrl;
  const downloaded = triggerDomAnchorDownload(doc, downloadHref, filename);
  if (downloaded) {
    if (objectUrl && urlApi && typeof urlApi.revokeObjectURL === "function") {
      setTimeout(() => { try { urlApi.revokeObjectURL(objectUrl); } catch {} }, 60000);
    }
    return { ok: true, method: "download" };
  }

  if (typeof onFallbackPreview === "function") {
    onFallbackPreview(previewPayload);
    return { ok: true, method: "preview" };
  }
  return { ok: false, method: "error" };
}

function drawMiniRing(ctx, cx, cy, r, pct, color, trackColor, valueText, labelText, palette) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = trackColor;
  ctx.lineWidth = 5;
  ctx.stroke();

  const clamped = Math.max(4, Math.min(100, pct));
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * clamped) / 100);
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.font = '700 13px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(valueText, cx, cy + 5);

  ctx.font = '600 10px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(labelText.toUpperCase(), cx, cy + r + 18);
  ctx.textAlign = "left";
}

export async function downloadSummaryCardPng({
  name,
  attendanceLabel,
  titleLabel,
  titleRank,
  levelKey = "stone",
  progressPct = 0,
  ringColor = "",
  pillars = [],
  avatarSvgEl = null,
  travelLine,
  supplies = [],
  suppliesEstTotal = 0,
  responsible = [],
  groupStats = { confirmedUsers: 0, totalUsers: 12, usedSeats: 0, totalSeats: 16, confirmedActs: 0, estimatedPerPerson: 0 },
  onFallbackPreview = null
}) {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  const levelColors = isDark ? LEVEL_COLORS_DARK : LEVEL_COLORS_LIGHT;
  const rankColors = isDark ? RANK_COLORS_DARK : RANK_COLORS_LIGHT;
  const palette = isDark
    ? {
        canvas: "#09090B",
        card: "#131316",
        subtle: "#1B1B20",
        border: "#27272A",
        ink: "#F4F4F5",
        inkSec: "#A1A1AA",
        inkMuted: "#71717A",
        accent: "#34D399"
      }
    : {
        canvas: "#F9FAFB",
        card: "#FFFFFF",
        subtle: "#F3F4F6",
        border: "#E5E7EB",
        ink: "#111827",
        inkSec: "#4B5563",
        inkMuted: "#6B7280",
        accent: "#1F5E43"
      };

  const heroColor =
    levelKey === "ruby" && typeof ringColor === "string" && ringColor.startsWith("#")
      ? ringColor
      : levelColors[levelKey] || palette.accent;

  const avatarImg = await loadSvgElementAsImage(avatarSvgEl);

  const W = 600; // @2x = 1200px móvil Retina (aireado, cero cortes)
  const pad = 36;
  const innerW = W - pad * 2;

  // Cálculo exacto de altura sumando cada bloque real + 44px de respiro inferior
  const headerTop = 54 + 22 + 108 + 26 + 18 + 26 + 12; // 266 hasta inicio de lista Lo que llevo
  const suppliesBlockH = supplies.length === 0 ? 40 : supplies.length * 52;
  const respBlockH = responsible.length > 0 ? 44 + responsible.length * 32 : 0;
  const groupBlockH = 26 + 138 + 44; // margen + caja 138 + padding inferior tarjeta y canvas
  const H = headerTop + suppliesBlockH + respBlockH + groupBlockH;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.scale(scale, scale);

  // Fondo exterior
  ctx.fillStyle = palette.canvas;
  ctx.fillRect(0, 0, W, H);

  // Tarjeta principal
  drawRoundedRect(ctx, 16, 16, W - 32, H - 32, 22);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Franja fina superior de color
  ctx.save();
  drawRoundedRect(ctx, 16, 16, W - 32, H - 32, 22);
  ctx.clip();
  ctx.fillStyle = heroColor;
  ctx.fillRect(16, 16, W - 32, 5);
  ctx.restore();

  let y = 54;

  // Brand + Fecha
  ctx.font = '800 21px "Archivo", "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText("Pusio", pad, y);
  const pusioW = ctx.measureText("Pusio").width;
  ctx.fillStyle = palette.accent;
  ctx.fillText(".26", pad + pusioW, y);

  ctx.font = '600 10.5px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.textAlign = "right";
  ctx.fillText("CHELEM PUERTO · 19 DIC 2026", W - pad, y - 2);
  ctx.textAlign = "left";

  // Hero personal con Avatar + Anillo + Pilares
  y += 22;
  drawRoundedRect(ctx, pad, y, innerW, 108, 16);
  ctx.fillStyle = palette.subtle;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  const avCx = pad + 54;
  const avCy = y + 54;
  const avR = 33;
  const ringR = 39;

  ctx.beginPath();
  ctx.arc(avCx, avCy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  const clampedProg = Math.max(5, Math.min(100, Number(progressPct) || 0));
  ctx.beginPath();
  ctx.arc(avCx, avCy, ringR, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * clampedProg) / 100);
  ctx.strokeStyle = heroColor;
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.stroke();

  if (avatarImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatarImg, avCx - avR, avCy - avR, avR * 2, avR * 2);
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
    ctx.fillStyle = heroColor;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.font = '700 22px "Inter", sans-serif';
    ctx.fillText((name || "P")[0].toUpperCase(), avCx, avCy + 8);
    ctx.textAlign = "left";
  }

  const infoX = pad + 108;
  ctx.font = '700 20px "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(truncateText(ctx, name || "Invitado", innerW - 210), infoX, y + 36);

  ctx.textAlign = "right";
  ctx.font = '600 11.5px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.inkSec;
  ctx.fillText(attendanceLabel || "Confirmado", W - pad - 18, y + 34);
  ctx.textAlign = "left";

  ctx.font = '600 11px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = rankColors[titleRank] || palette.inkMuted;
  ctx.fillText(truncateText(ctx, (titleLabel || "").toUpperCase(), innerW - 130), infoX, y + 57);

  // 4 pilares distribuidos uniformemente sin salirse del ancho
  const pillY = y + 84;
  const pillAreaW = innerW - 120;
  const pillStep = pillAreaW / 4;
  (pillars || []).slice(0, 4).forEach((p, idx) => {
    const px = infoX + idx * pillStep;
    ctx.beginPath();
    ctx.arc(px + 4, pillY - 3, 4, 0, Math.PI * 2);
    ctx.fillStyle = p.done ? heroColor : palette.border;
    ctx.fill();
    ctx.font = '500 10.5px "Inter", sans-serif';
    ctx.fillStyle = p.done ? palette.inkSec : palette.inkMuted;
    ctx.fillText(p.label, px + 12, pillY);
  });

  // Línea VIAJA CON
  y += 108 + 26;
  ctx.font = '700 11px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(truncateText(ctx, (travelLine || "SIN COCHE ASIGNADO AÚN").toUpperCase(), innerW), pad, y);

  // Sección LO QUE LLEVO
  y += 18;
  ctx.strokeStyle = palette.border;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();

  y += 26;
  ctx.font = '700 11px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(`LO QUE LLEVO (${supplies.length})`, pad, y);
  if (suppliesEstTotal > 0) {
    ctx.textAlign = "right";
    ctx.fillStyle = heroColor;
    ctx.fillText(`~$${suppliesEstTotal} MXN`, W - pad, y);
    ctx.textAlign = "left";
  }

  y += 12;
  if (supplies.length === 0) {
    y += 26;
    ctx.font = '400 13px "Inter", sans-serif';
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText("Sin insumos asignados todavía.", pad, y);
    y += 14;
  } else {
    supplies.forEach((s, idx) => {
      y += 24;
      ctx.font = '600 14px "Inter", sans-serif';
      ctx.fillStyle = palette.ink;
      ctx.fillText(truncateText(ctx, s.name, innerW - 92), pad, y);

      const tagText = s.estShare > 0 ? `~$${s.estShare}` : "Equipo";
      ctx.font = '600 11px "Plus Jakarta Sans", "Inter", sans-serif';
      const tw = ctx.measureText(tagText).width + 16;
      drawRoundedRect(ctx, W - pad - tw, y - 14, tw, 20, 999);
      ctx.fillStyle = palette.subtle;
      ctx.fill();
      ctx.textAlign = "right";
      ctx.fillStyle = s.estShare > 0 ? palette.ink : palette.accent;
      ctx.fillText(tagText, W - pad - 8, y);
      ctx.textAlign = "left";

      y += 17;
      const sub = `${s.sourceLabel}${s.teammatesHint ? ` · También: ${s.teammatesHint}` : ""}`;
      ctx.font = '400 11.5px "Inter", sans-serif';
      ctx.fillStyle = palette.inkMuted;
      ctx.fillText(truncateText(ctx, sub, innerW - 14), pad, y);

      y += 11;
      if (idx < supplies.length - 1) {
        ctx.strokeStyle = palette.border;
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(W - pad, y);
        ctx.stroke();
      }
    });
  }

  // Sección A MI CARGO
  if (responsible.length > 0) {
    y += 18;
    ctx.strokeStyle = palette.border;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();

    y += 26;
    ctx.font = '700 11px "Plus Jakarta Sans", "Inter", sans-serif';
    ctx.fillStyle = palette.ink;
    ctx.fillText(`A MI CARGO (${responsible.length})`, pad, y);

    responsible.forEach((a) => {
      y += 32;
      ctx.font = '600 13.5px "Inter", sans-serif';
      ctx.fillStyle = palette.ink;
      ctx.fillText(truncateText(ctx, a.title, innerW - 76), pad, y);
      ctx.textAlign = "right";
      ctx.font = '600 12px "Plus Jakarta Sans", "Inter", sans-serif';
      ctx.fillStyle = palette.inkMuted;
      ctx.fillText(a.approx_time || "", W - pad, y);
      ctx.textAlign = "left";
    });
  }

  // BLOQUE GRÁFICO: ESTADO DEL GRUPO (3 mini-anillos cromáticos + estimado/persona)
  y += 26;
  drawRoundedRect(ctx, pad, y, innerW, 138, 16);
  ctx.fillStyle = palette.subtle;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.font = '700 10.5px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText("ESTADO DEL GRUPO", pad + 18, y + 24);

  ctx.textAlign = "right";
  ctx.fillStyle = palette.ink;
  ctx.fillText(`ESTIMADO ~$${Math.round(groupStats.estimatedPerPerson || 0)} / PERS.`, W - pad - 18, y + 24);
  ctx.textAlign = "left";

  const attPct = groupStats.totalUsers > 0 ? Math.round((groupStats.confirmedUsers / groupStats.totalUsers) * 100) : 0;
  const seatPct = groupStats.totalSeats > 0 ? Math.round((groupStats.usedSeats / groupStats.totalSeats) * 100) : 0;
  const planPct = Math.min(100, Math.round(((groupStats.confirmedActs || 0) / 8) * 100));

  const ringY = y + 76;
  const colW = innerW / 3;
  drawMiniRing(
    ctx,
    pad + colW * 0.5,
    ringY,
    27,
    attPct,
    tierColorForPct(attPct, levelColors),
    palette.border,
    `${groupStats.confirmedUsers}/${groupStats.totalUsers}`,
    "Asistentes",
    palette
  );
  drawMiniRing(
    ctx,
    pad + colW * 1.5,
    ringY,
    27,
    seatPct,
    tierColorForPct(seatPct, levelColors),
    palette.border,
    `${groupStats.usedSeats}/${groupStats.totalSeats}`,
    "Asientos",
    palette
  );
  drawMiniRing(
    ctx,
    pad + colW * 2.5,
    ringY,
    27,
    planPct,
    tierColorForPct(planPct, levelColors),
    palette.border,
    `${groupStats.confirmedActs}`,
    "Planes",
    palette
  );

  const slug = String(name || "invitado")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const filename = `pusio26-resumen-${slug || "mi-pase"}.png`;
  return exportCanvasPng({
    canvas,
    filename,
    shareTitle: `Pase de ${name || "Invitado"} · Pusio.26`,
    onFallbackPreview
  });
}

/**
 * Generador de tarjeta PNG móvil (1200px Retina) únicamente del ESTADO DEL GRUPO,
 * pensada para compartir en WhatsApp y motivar participación.
 */
export async function downloadGroupSummaryPng({
  daysLeft = 0,
  confirmedUsers = 0,
  totalUsers = 12,
  usedSeats = 0,
  totalSeats = 16,
  confirmedActs = [],
  topProposed = [],
  estimatedPerPerson = 0,
  onFallbackPreview = null
}) {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  const levelColors = isDark ? LEVEL_COLORS_DARK : LEVEL_COLORS_LIGHT;
  const palette = isDark
    ? {
        canvas: "#09090B",
        card: "#131316",
        subtle: "#1B1B20",
        border: "#27272A",
        ink: "#F4F4F5",
        inkSec: "#A1A1AA",
        inkMuted: "#71717A",
        accent: "#34D399"
      }
    : {
        canvas: "#F9FAFB",
        card: "#FFFFFF",
        subtle: "#F3F4F6",
        border: "#E5E7EB",
        ink: "#111827",
        inkSec: "#4B5563",
        inkMuted: "#6B7280",
        accent: "#1F5E43"
      };

  const W = 600;
  const pad = 36;
  const innerW = W - pad * 2;
  const shownConfirmed = confirmedActs.slice(0, 6);
  const shownProposed = topProposed.slice(0, 4);

  const topH = 54 + 26 + 144; // brand + caja 3 anillos
  const confH = shownConfirmed.length > 0 ? 44 + shownConfirmed.length * 36 : 62;
  const propH = shownProposed.length > 0 ? 44 + shownProposed.length * 42 : 0;
  const footerH = 66;
  const H = topH + confH + propH + footerH + 28;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.scale(scale, scale);

  ctx.fillStyle = palette.canvas;
  ctx.fillRect(0, 0, W, H);

  drawRoundedRect(ctx, 16, 16, W - 32, H - 32, 22);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Franja superior verde pino
  ctx.save();
  drawRoundedRect(ctx, 16, 16, W - 32, H - 32, 22);
  ctx.clip();
  ctx.fillStyle = palette.accent;
  ctx.fillRect(16, 16, W - 32, 5);
  ctx.restore();

  let y = 54;

  // Brand + Cuenta regresiva
  ctx.font = '800 22px "Archivo", "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText("Pusio", pad, y);
  const pusioW = ctx.measureText("Pusio").width;
  ctx.fillStyle = palette.accent;
  ctx.fillText(".26", pad + pusioW, y);

  const badgeText = daysLeft > 0 ? `FALTAN ${daysLeft} DÍAS · CHELEM` : "CHELEM PUERTO · 19 DIC";
  ctx.font = '700 10.5px "Plus Jakarta Sans", "Inter", sans-serif';
  const bw = ctx.measureText(badgeText).width + 20;
  drawRoundedRect(ctx, W - pad - bw, y - 16, bw, 22, 999);
  ctx.fillStyle = palette.subtle;
  ctx.fill();
  ctx.textAlign = "right";
  ctx.fillStyle = palette.accent;
  ctx.fillText(badgeText, W - pad - 10, y - 1);
  ctx.textAlign = "left";

  // Caja principal con 3 mini-anillos cromáticos
  y += 26;
  drawRoundedRect(ctx, pad, y, innerW, 144, 16);
  ctx.fillStyle = palette.subtle;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.font = '700 10.5px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText("AVANCE DE LA POSADA", pad + 18, y + 25);

  ctx.textAlign = "right";
  ctx.fillStyle = palette.ink;
  ctx.fillText(`ESTIMADO ~$${Math.round(estimatedPerPerson || 0)} / PERS.`, W - pad - 18, y + 25);
  ctx.textAlign = "left";

  const attPct = totalUsers > 0 ? Math.round((confirmedUsers / totalUsers) * 100) : 0;
  const seatPct = totalSeats > 0 ? Math.round((usedSeats / totalSeats) * 100) : 0;
  const planPct = Math.min(100, Math.round((confirmedActs.length / 8) * 100));

  const ringY = y + 80;
  const colW = innerW / 3;
  drawMiniRing(ctx, pad + colW * 0.5, ringY, 28, attPct, tierColorForPct(attPct, levelColors), palette.border, `${confirmedUsers}/${totalUsers}`, "Asistentes", palette);
  drawMiniRing(ctx, pad + colW * 1.5, ringY, 28, seatPct, tierColorForPct(seatPct, levelColors), palette.border, `${usedSeats}/${totalSeats}`, "Asientos", palette);
  drawMiniRing(ctx, pad + colW * 2.5, ringY, 28, planPct, tierColorForPct(planPct, levelColors), palette.border, `${confirmedActs.length}`, "Confirmados", palette);

  // Plan confirmado
  y += 144 + 26;
  ctx.font = '700 11px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(`PLAN CONFIRMADO (${confirmedActs.length})`, pad, y);

  if (shownConfirmed.length === 0) {
    y += 26;
    ctx.font = '400 12.5px "Inter", sans-serif';
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText("Todavía sin planes confirmados — faltan votos para cerrar el itinerario.", pad, y);
    y += 10;
  } else {
    shownConfirmed.forEach((a) => {
      y += 32;
      ctx.beginPath();
      ctx.arc(pad + 4, y - 4, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.accent;
      ctx.fill();

      ctx.font = '600 13.5px "Inter", sans-serif';
      ctx.fillStyle = palette.ink;
      ctx.fillText(truncateText(ctx, a.title, innerW - 90), pad + 15, y);

      ctx.textAlign = "right";
      ctx.font = '600 12px "Plus Jakarta Sans", "Inter", sans-serif';
      ctx.fillStyle = palette.inkMuted;
      ctx.fillText(a.approx_time || "", W - pad, y);
      ctx.textAlign = "left";
    });
  }

  // En votación (a punto de confirmarse)
  if (shownProposed.length > 0) {
    y += 20;
    ctx.strokeStyle = palette.border;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();

    y += 24;
    ctx.font = '700 11px "Plus Jakarta Sans", "Inter", sans-serif';
    ctx.fillStyle = palette.ink;
    ctx.fillText("EN VOTACIÓN · FALTAN POCOS VOTOS", pad, y);

    shownProposed.forEach((a) => {
      const netVotes = Math.max(0, (a.votes || []).length - (a.downvotes || []).length);
      const qTarget = a.quorum_target || 5;
      const pct = Math.min(100, Math.round((netVotes / qTarget) * 100));
      const barCol = levelColors[a.chromatic_tier] || tierColorForPct(pct, levelColors);

      y += 26;
      ctx.font = '600 13px "Inter", sans-serif';
      ctx.fillStyle = palette.ink;
      ctx.fillText(truncateText(ctx, a.title, innerW - 85), pad, y);

      ctx.textAlign = "right";
      ctx.font = '600 11.5px "Plus Jakarta Sans", "Inter", sans-serif';
      ctx.fillStyle = barCol;
      ctx.fillText(`${netVotes}/${qTarget} votos`, W - pad, y);
      ctx.textAlign = "left";

      y += 9;
      drawRoundedRect(ctx, pad, y, innerW, 5, 3);
      ctx.fillStyle = palette.border;
      ctx.fill();
      if (pct > 0) {
        drawRoundedRect(ctx, pad, y, Math.max(10, (innerW * pct) / 100), 5, 3);
        ctx.fillStyle = barCol;
        ctx.fill();
      }
      y += 6;
    });
  }

  // Footer CTA
  y += 26;
  ctx.strokeStyle = palette.border;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();

  y += 26;
  ctx.textAlign = "center";
  ctx.font = '600 11.5px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillStyle = palette.inkSec;
  ctx.fillText("Entra a Pusio.26 para votar, apartar tu coche y elegir qué llevas", W / 2, y);
  ctx.textAlign = "left";

  return exportCanvasPng({
    canvas,
    filename: "pusio26-resumen-grupo.png",
    shareTitle: "Estado del Grupo · Pusio.26",
    onFallbackPreview
  });
}

/**
 * Tarjeta vertical limpia (WhatsApp / Stories) combinada:
 * - Muñequito grande arriba + nombre + título desbloqueado + color elegido
 * - Transporte (coche / hora / punto o por su cuenta)
 * - Lo que lleva (equipo/juegos) + planes en los que participa (destacando responsable)
 * - Estado compacto del grupo (quiénes ya votaron + planes confirmados)
 */
export async function generateCombinedSummaryPng({
  name,
  titleLabel,
  accentColor = "#4F46E5",
  statusLabel = "Listo para Chelem",
  progressPct = 100,
  travelLine = "Sin transporte definido aún",
  myItems = [],
  myPlans = [],
  groupVotedCount = 0,
  groupTotalCount = 1,
  confirmedPlansCount = 0,
  avatarSvgEl = null,
  theme = "light",
  onFallbackPreview = null
}) {
  const isDark = theme === "dark";
  const palette = isDark
    ? {
        bg: "#09090B",
        card: "#131316",
        subtle: "#1C1C21",
        border: "#27272A",
        ink: "#FAFAFA",
        inkSec: "#D4D4D8",
        inkMuted: "#A1A1AA"
      }
    : {
        bg: "#F8FAFC",
        card: "#FFFFFF",
        subtle: "#F1F5F9",
        border: "#E2E8F0",
        ink: "#0F172A",
        inkSec: "#334155",
        inkMuted: "#64748B"
      };

  const accent = accentColor && accentColor.startsWith("#") ? accentColor : "#4F46E5";
  const shownItems = myItems.slice(0, 6);
  const shownPlans = myPlans.slice(0, 7);

  const W = 540;
  const pad = 28;
  const innerW = W - pad * 2;

  // Cálculo dinámico exacto de altura (0 recortes)
  const heroH = 232;
  const transportH = 74;
  const itemsH = shownItems.length > 0 ? 44 + shownItems.length * 26 + 14 : 62;
  const plansH = shownPlans.length > 0 ? 44 + shownPlans.length * 26 + 14 : 62;
  const groupH = 92;
  const footerH = 44;
  const H = 26 + heroH + 14 + transportH + 14 + itemsH + 14 + plansH + 14 + groupH + footerH;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  // Fondo
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);

  // Franja superior del color elegido
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 6);

  let y = 26;

  // --- HERO: MUÑEQUITO ARRIBA + NOMBRE + TÍTULO ---
  drawRoundedRect(ctx, pad, y, innerW, heroH, 20);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Brand top-left & status top-right
  ctx.font = '800 15px "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText("Pusio", pad + 18, y + 26);
  const pw = ctx.measureText("Pusio").width;
  ctx.fillStyle = accent;
  ctx.fillText(".26", pad + 18 + pw, y + 26);

  ctx.font = '700 10.5px "Inter", sans-serif';
  const stText = `${statusLabel.toUpperCase()} · ${progressPct}%`;
  const stW = ctx.measureText(stText).width + 18;
  drawRoundedRect(ctx, pad + innerW - 18 - stW, y + 11, stW, 22, 999);
  ctx.fillStyle = palette.subtle;
  ctx.fill();
  ctx.textAlign = "right";
  ctx.fillStyle = accent;
  ctx.fillText(stText, pad + innerW - 27, y + 25.5);
  ctx.textAlign = "left";

  // Avatar circular centrado grande
  const avSize = 112;
  const avCx = W / 2;
  const avCy = y + 96;
  ctx.beginPath();
  ctx.arc(avCx, avCy, avSize / 2 + 5, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();

  const avImg = await loadSvgElementAsImage(avatarSvgEl);
  ctx.save();
  ctx.beginPath();
  ctx.arc(avCx, avCy, avSize / 2, 0, Math.PI * 2);
  ctx.clip();
  if (avImg) {
    ctx.drawImage(avImg, avCx - avSize / 2, avCy - avSize / 2, avSize, avSize);
  } else {
    ctx.fillStyle = palette.subtle;
    ctx.fillRect(avCx - avSize / 2, avCy - avSize / 2, avSize, avSize);
    ctx.textAlign = "center";
    ctx.font = '800 40px "Inter", sans-serif';
    ctx.fillStyle = accent;
    ctx.fillText((name || "P")[0].toUpperCase(), avCx, avCy + 14);
  }
  ctx.restore();

  // Nombre + Título elegido
  ctx.textAlign = "center";
  ctx.font = '800 22px "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(truncateText(ctx, name || "Invitado", innerW - 40), W / 2, y + 184);

  if (titleLabel) {
    ctx.font = '700 12px "Inter", sans-serif';
    const tw = Math.min(innerW - 48, ctx.measureText(titleLabel).width + 24);
    drawRoundedRect(ctx, W / 2 - tw / 2, y + 195, tw, 24, 999);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(truncateText(ctx, titleLabel, tw - 16), W / 2, y + 211);
  }
  ctx.textAlign = "left";

  // --- BLOQUE 1: TRANSPORTE ---
  y += heroH + 14;
  drawRoundedRect(ctx, pad, y, innerW, transportH, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.font = '700 10.5px "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText("TRANSPORTE Y SALIDA", pad + 18, y + 24);

  ctx.font = '600 14px "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(truncateText(ctx, travelLine, innerW - 36), pad + 18, y + 50);

  // --- BLOQUE 2: LO QUE LLEVO ---
  y += transportH + 14;
  drawRoundedRect(ctx, pad, y, innerW, itemsH, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.font = '700 10.5px "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(`LO QUE LLEVO (${myItems.length})`, pad + 18, y + 24);

  if (shownItems.length === 0) {
    ctx.font = '400 13px "Inter", sans-serif';
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText("Sin equipo asignado (compras del súper cubiertas)", pad + 18, y + 46);
  } else {
    let iy = y + 48;
    shownItems.forEach((it) => {
      ctx.beginPath();
      ctx.arc(pad + 22, iy - 4, 3, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();

      ctx.font = '600 13px "Inter", sans-serif';
      ctx.fillStyle = palette.ink;
      ctx.fillText(truncateText(ctx, it.name, innerW - 48), pad + 32, iy);
      iy += 26;
    });
  }

  // --- BLOQUE 3: PLANES EN LOS QUE PARTICIPO ---
  y += itemsH + 14;
  drawRoundedRect(ctx, pad, y, innerW, plansH, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.font = '700 10.5px "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(`EN LO QUE PARTICIPO (${myPlans.length})`, pad + 18, y + 24);

  if (shownPlans.length === 0) {
    ctx.font = '400 13px "Inter", sans-serif';
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText("Aún sin planes votados", pad + 18, y + 46);
  } else {
    let py = y + 48;
    shownPlans.forEach((p) => {
      ctx.beginPath();
      ctx.arc(pad + 22, py - 4, 3, 0, Math.PI * 2);
      ctx.fillStyle = p.isResponsible ? "#D97706" : accent;
      ctx.fill();

      ctx.font = '600 13px "Inter", sans-serif';
      ctx.fillStyle = palette.ink;
      const rightTag = p.isResponsible ? "★ A cargo" : p.approx_time || "";
      ctx.fillText(truncateText(ctx, p.title, innerW - 115), pad + 32, py);

      if (rightTag) {
        ctx.textAlign = "right";
        ctx.font = '700 11px "Inter", sans-serif';
        ctx.fillStyle = p.isResponsible ? "#D97706" : palette.inkMuted;
        ctx.fillText(rightTag, pad + innerW - 18, py);
        ctx.textAlign = "left";
      }
      py += 26;
    });
  }

  // --- BLOQUE 4: ESTADO COMPACTO DEL GRUPO ---
  y += plansH + 14;
  drawRoundedRect(ctx, pad, y, innerW, groupH, 16);
  ctx.fillStyle = palette.subtle;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  const groupPct = groupTotalCount > 0 ? Math.round((groupVotedCount / groupTotalCount) * 100) : 0;
  ctx.font = '700 10.5px "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText("ESTADO ACTUAL DEL GRUPO", pad + 18, y + 24);

  ctx.textAlign = "right";
  ctx.fillStyle = palette.ink;
  ctx.fillText(`${confirmedPlansCount} planes aprobados`, pad + innerW - 18, y + 24);
  ctx.textAlign = "left";

  ctx.font = '600 13px "Inter", sans-serif';
  ctx.fillStyle = palette.ink;
  ctx.fillText(`${groupVotedCount} de ${groupTotalCount} ya votaron (${groupPct}%)`, pad + 18, y + 50);

  // Barra de progreso del grupo
  const barW = innerW - 36;
  drawRoundedRect(ctx, pad + 18, y + 64, barW, 10, 999);
  ctx.fillStyle = palette.border;
  ctx.fill();
  if (groupPct > 0) {
    drawRoundedRect(ctx, pad + 18, y + 64, Math.max(14, (barW * groupPct) / 100), 10, 999);
    ctx.fillStyle = accent;
    ctx.fill();
  }

  // Footer
  ctx.textAlign = "center";
  ctx.font = '600 11px "Inter", sans-serif';
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText("Posada Chelem 2026 · Pusio.26", W / 2, H - 16);
  ctx.textAlign = "left";

  const safeSlug = String(name || "mi-resumen")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return exportCanvasPng({
    canvas,
    filename: `pusio26-${safeSlug || "resumen"}.png`,
    shareTitle: `Resumen de ${name || "Pusio.26"}`,
    onFallbackPreview
  });
}
