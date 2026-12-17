/**
 * PUSIO.26 — PROGRESO DE PERSONAS (ESPECTRO EDITORIAL MODERNO) + CATÁLOGO DE TÍTULOS
 * Exclusivo para las personas (independiente de actividades/insumos).
 */

const HOST_EMAILS = new Set(["reyvelljk87@gmail.com"]);

export const PERSON_LEVEL_META = {
  stone: { key: "stone", label: "Sin confirmar", hint: "Aún falta confirmar asistencia" },
  green: { key: "green", label: "Iniciando", hint: "Confirmado, primer paso dado" },
  mandarin: { key: "mandarin", label: "En marcha", hint: "Ya participando en la planeación" },
  indigo: { key: "indigo", label: "En camino", hint: "Aporte sólido en varios pilares" },
  gold: { key: "gold", label: "Destacado", hint: "Casi todos los pilares cubiertos" },
  ruby: { key: "ruby", label: "Máximo", hint: "Todos los pilares cubiertos" }
};

export const TITLE_RANK_META = {
  base: { key: "base", label: "Inicial" },
  notable: { key: "notable", label: "Notable" },
  distinguished: { key: "distinguished", label: "Distinguido" },
  master: { key: "master", label: "Maestro" },
  legacy: { key: "legacy", label: "Legado" }
};

/**
 * Catálogo curado de 48 títulos (7 Inicial, 5 Notable, 6 Distinguido, 5 Maestro, 25 Legado).
 */
export const TITLE_CATALOG = [
  // Inicial (base) — 5 abiertos variados + 2 de primer paso
  { id: "invitado_chelem", label: "Viajero de Chelem", rank: "base", openPool: true, reqText: "Disponible para todos", check: () => true },
  { id: "en_modo_playa", label: "En Modo Playa", rank: "base", openPool: true, reqText: "Disponible para todos", check: () => true },
  { id: "invitado_puerto", label: "Invitado del Puerto", rank: "base", openPool: true, reqText: "Disponible para todos", check: () => true },
  { id: "espectador_costa", label: "Espectador de la Costa", rank: "base", openPool: true, reqText: "Disponible para todos", check: () => true },
  { id: "turista_decembrino", label: "Turista Decembrino", rank: "base", openPool: true, reqText: "Disponible para todos", check: () => true },
  { id: "confirmado_sol", label: "Confirmado al Sol", rank: "base", reqText: "Confirma tu asistencia", check: (m) => m.confirmed },
  { id: "espiritu_navideno", label: "Espíritu Decembrino", rank: "base", reqText: "Personaliza tu avatar", check: (m) => m.hasCustomRobot },

  // Notable (verde)
  { id: "voz_del_consejo", label: "Voz del Consejo", rank: "notable", reqText: "Vota en al menos 2 actividades", check: (m) => m.votesCount >= 2 },
  { id: "oraculo_voto", label: "Oráculo del Voto", rank: "notable", reqText: "Vota en al menos 5 actividades", check: (m) => m.votesCount >= 5 },
  { id: "aliado_posada", label: "Aliado de la Posada", rank: "notable", reqText: "Apúntate a llevar 1 insumo", check: (m) => m.suppliesCount >= 1 },
  { id: "copiloto_fiel", label: "Copiloto de Caravana", rank: "notable", reqText: "Reserva asiento en un coche", check: (m) => m.isPassenger },
  { id: "impulsor_plan", label: "Impulsor del Plan", rank: "notable", reqText: "Propón 1 actividad al itinerario", check: (m) => m.proposedCount >= 1 },

  // Distinguido (mandarina)
  { id: "guardian_hielera", label: "Guardián de la Hielera", rank: "distinguished", reqText: "Lleva 2 o más insumos", check: (m) => m.suppliesCount >= 2 },
  { id: "capitan_ruta", label: "Capitán de Ruta", rank: "distinguished", reqText: "Ofrece tu coche para la caravana", check: (m) => m.isDriver },
  { id: "arquitecto_plan", label: "Arquitecto del Plan", rank: "distinguished", reqText: "Propón 2 o más actividades", check: (m) => m.proposedCount >= 2 },
  { id: "guardian_cuentas", label: "Guardián de las Cuentas", rank: "distinguished", reqText: "Registra al menos 1 gasto real", check: (m) => m.expensesCount >= 1 },
  { id: "artesano_pusio", label: "Artesano de Pus.io", rank: "distinguished", reqText: "Postula un diseño al Concurso Pus.io", check: (m) => m.hasContestSub },
  { id: "equilibrio_puro", label: "En Equilibrio", rank: "distinguished", reqText: "Alcanza >=80% de tu cuota equitativa", check: (m) => m.equityPct >= 80 },

  // Maestro (índigo / dorado)
  { id: "maestro_parrilla", label: "Maestro de la Parrilla", rank: "master", reqText: "Lleva 3+ insumos y confirma asistencia", check: (m) => m.confirmed && m.suppliesCount >= 3 },
  { id: "estratega_total", label: "Estratega del Grupo", rank: "master", reqText: "Completa los 4 pilares de participación", check: (m) => m.pillarsDone === 4 },
  { id: "piloto_estelar", label: "Piloto Estelar VIP", rank: "master", reqText: "Conduce coche con pasajeros y confirma asistencia", check: (m) => m.isDriver && m.driverPassengers >= 1 && m.confirmed },
  { id: "padrino_posada", label: "Padrino de la Posada", rank: "master", reqText: "Supera el 100% de la cuota en gastos reales", check: (m) => m.equityPct >= 100 && m.expensesCount >= 1 },
  { id: "senor_del_quorum", label: "Señor del Quórum", rank: "master", reqText: "Vota en 8+ actividades y propón al menos 1", check: (m) => m.votesCount >= 8 && m.proposedCount >= 1 },

  // Legado (25 títulos únicos)
  { id: "leyenda_chelem", label: "Leyenda de Chelem", rank: "legacy", reqText: "4/4 pilares completos + 100% de equidad", check: (m) => m.pillarsDone === 4 && m.equityPct >= 100 },
  { id: "anfitrion_supremo", label: "Mente Maestra", rank: "legacy", exclusive: true, reqText: "Exclusivo del Organizador", check: (m) => m.isAdmin },
  { id: "autor_icono", label: "Autor del Ícono", rank: "legacy", reqText: "Lidera en votos el Concurso de Pus.io", check: (m) => m.isContestLeader },
  { id: "guardian_refugio", label: "Guardián del Refugio", rank: "legacy", exclusive: true, reqText: "Exclusivo del anfitrión de la casa en Chelem", check: (m) => m.isHost },
  { id: "pilar_posada", label: "Pilar de la Posada", rank: "legacy", reqText: "Conduce coche, aporta insumos y vota 5+ veces", check: (m) => m.isDriver && m.suppliesCount >= 1 && m.votesCount >= 5 },
  { id: "timonel_ruta", label: "Timonel de Ruta", rank: "legacy", reqText: "Conduce coche con 2+ pasajeros y aporta insumos", check: (m) => m.isDriver && m.driverPassengers >= 2 && m.suppliesCount >= 1 },
  { id: "bastion_grupo", label: "Bastión del Grupo", rank: "legacy", reqText: "4/4 pilares completos y registra 1+ gasto real", check: (m) => m.pillarsDone === 4 && m.expensesCount >= 1 },
  { id: "alma_fiesta", label: "Alma de la Fiesta", rank: "legacy", reqText: "Encárgate de 1+ actividad y confirma asistencia", check: (m) => m.confirmed && m.responsibleCount >= 1 },
  { id: "director_escena", label: "Director de Escena", rank: "legacy", reqText: "Encárgate de 2+ actividades", check: (m) => m.responsibleCount >= 2 },
  { id: "senor_costa", label: "Señor de la Costa", rank: "legacy", reqText: "4/4 pilares completos y vota en 6+ actividades", check: (m) => m.pillarsDone === 4 && m.votesCount >= 6 },
  { id: "emperador_asador", label: "Emperador del Asador", rank: "legacy", reqText: "Lleva 4+ insumos y está confirmado", check: (m) => m.confirmed && m.suppliesCount >= 4 },
  { id: "soberano_voto", label: "Soberano del Voto", rank: "legacy", reqText: "Vota en 10+ actividades del plan", check: (m) => m.votesCount >= 10 },
  { id: "guardian_horizonte", label: "Guardián del Horizonte", rank: "legacy", reqText: "Confirmado, con avatar personalizado y 4/4 pilares", check: (m) => m.confirmed && m.hasCustomRobot && m.pillarsDone === 4 },
  { id: "capitan_puerto", label: "Capitán del Puerto", rank: "legacy", reqText: "Ofrece coche con 4+ asientos y está confirmado", check: (m) => m.isDriver && m.driverSeats >= 4 && m.confirmed },
  { id: "embajador_chelem", label: "Embajador de Chelem", rank: "legacy", reqText: "Propón 3+ actividades al itinerario", check: (m) => m.proposedCount >= 3 },
  { id: "arquitecto_supremo", label: "Arquitecto Supremo", rank: "legacy", reqText: "Propón 2+ actividades que queden confirmadas", check: (m) => m.confirmedProposedCount >= 2 },
  { id: "capitan_a_bordo", label: "Capitán a Bordo", rank: "legacy", reqText: "Conduce tu coche con todos los asientos llenos", check: (m) => m.isCarFull },
  { id: "espiritu_creativo", label: "Espíritu Creativo", rank: "legacy", reqText: "4/4 pilares completos y participa en Concurso Pus.io", check: (m) => m.pillarsDone === 4 && m.hasContestSub },
  { id: "custodio_posada", label: "Custodio de la Posada", rank: "legacy", reqText: "Lleva 3+ insumos y registra 1+ gasto real", check: (m) => m.suppliesCount >= 3 && m.expensesCount >= 1 },
  { id: "estandar_oro", label: "Estándar de Oro", rank: "legacy", reqText: "Confirmado, vota 5+ veces y lleva 2+ insumos", check: (m) => m.confirmed && m.votesCount >= 5 && m.suppliesCount >= 2 },
  { id: "voz_soberana", label: "Voz Soberana", rank: "legacy", reqText: "Vota en 12+ actividades del itinerario", check: (m) => m.votesCount >= 12 },
  { id: "maestro_balance", label: "Maestro del Balance", rank: "legacy", reqText: "100% de cuota equitativa y lleva 2+ insumos", check: (m) => m.equityPct >= 100 && m.suppliesCount >= 2 },
  { id: "centinela_mar", label: "Centinela del Mar", rank: "legacy", reqText: "Confirmado, en caravana y 3+ insumos", check: (m) => m.confirmed && (m.isDriver || m.isPassenger) && m.suppliesCount >= 3 },
  { id: "faro_chelem", label: "Faro de Chelem", rank: "legacy", reqText: "Encárgate de 1+ actividad y lleva 2+ insumos", check: (m) => m.responsibleCount >= 1 && m.suppliesCount >= 2 },
  { id: "espiritu_puerto", label: "Espíritu del Puerto", rank: "legacy", reqText: "Alcanza el Nivel Máximo", check: (m) => m.isMaxLevel }
];

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function evaluatePersonProgress(user, bootstrap) {
  const email = (user?.email || "").toLowerCase();
  const isAdmin = user?.role === "admin";
  const isHost = HOST_EMAILS.has(email);
  const activities = bootstrap?.activities || [];
  const supplies = bootstrap?.supplies || [];
  const cars = bootstrap?.cars || [];
  const expenses = bootstrap?.expenses || [];
  const submissions = bootstrap?.contest_submissions || [];
  const balances = bootstrap?.settlement?.balances || [];

  const confirmed = user?.attendance === "confirmed";
  const votesCount = activities.reduce(
    (acc, a) => acc + ((a.votes || []).includes(email) || (a.downvotes || []).includes(email) ? 1 : 0),
    0
  );
  const proposedCount = activities.filter((a) => (a.author_email || "").toLowerCase() === email).length;
  const confirmedProposedCount = activities.filter(
    (a) => (a.author_email || "").toLowerCase() === email && a.decision_status === "confirmed"
  ).length;
  const responsibleCount = activities.filter(
    (a) => (a.responsible_email || "").toLowerCase() === email && a.decision_status !== "cancelled"
  ).length;
  const suppliesCount = supplies.filter((s) => (s.claimers || []).includes(email)).length;
  const expensesCount = expenses.filter((e) => (e.paid_by_email || "").toLowerCase() === email).length;
  const drivenCar = cars.find((c) => (c.driver_email || "").toLowerCase() === email) || null;
  const isDriver = Boolean(drivenCar);
  const driverSeats = drivenCar ? Number(drivenCar.seats || 0) : 0;
  const driverPassengers = drivenCar ? (drivenCar.passengers || []).length : 0;
  const isCarFull = Boolean(isDriver && driverSeats > 0 && driverPassengers >= driverSeats);
  const isPassenger = cars.some((c) => (c.passengers || []).some((p) => (p.email || "").toLowerCase() === email));
  const hasContestSub = submissions.some((s) => (s.author_email || "").toLowerCase() === email);
  const isContestLeader = Boolean(
    submissions.length > 0 &&
      submissions[0].votes_count > 0 &&
      (submissions[0].author_email || "").toLowerCase() === email
  );
  const hasCustomRobot = Boolean(user?.robot_config && Object.keys(user.robot_config).length > 0);
  const bal = balances.find((b) => (b.email || "").toLowerCase() === email);
  const equityPct = bal ? Number(bal.equity_pct || 0) : 0;

  // 4 Pilares claros
  const pillars = [
    { key: "attendance", label: "Asistencia", done: confirmed, detail: confirmed ? "Confirmado" : "Falta confirmar" },
    { key: "votes", label: "Votos", done: votesCount >= 2 || proposedCount >= 1, detail: `${votesCount} voto(s) · ${proposedCount} idea(s)` },
    { key: "supplies", label: "Aporte", done: suppliesCount >= 1 || expensesCount >= 1, detail: `${suppliesCount} insumo(s) · ${expensesCount} gasto(s)` },
    { key: "logistics", label: "Logística", done: isDriver || isPassenger || hasContestSub, detail: isDriver ? "Conductor" : isPassenger ? "Pasajero" : hasContestSub ? "Concurso Pus.io" : "Sin asignar" }
  ];
  const pillarsDone = pillars.filter((p) => p.done).length;
  const progressPct = Math.round((pillarsDone / 4) * 100);

  // Escala Edición Joya (0..5): Neutro -> Verde -> Mandarina -> Índigo -> Dorado -> Rubí Rosado (Máximo)
  let levelKey = "stone";
  if (pillarsDone === 4 && (equityPct >= 60 || isDriver || suppliesCount >= 2)) {
    levelKey = "ruby";
  } else if (pillarsDone === 4) {
    levelKey = "gold";
  } else if (pillarsDone === 3) {
    levelKey = "indigo";
  } else if (pillarsDone === 2) {
    levelKey = "mandarin";
  } else if (pillarsDone === 1 || confirmed) {
    levelKey = "green";
  } else {
    levelKey = "stone";
  }

  const metrics = {
    confirmed,
    votesCount,
    proposedCount,
    confirmedProposedCount,
    responsibleCount,
    suppliesCount,
    expensesCount,
    isDriver,
    driverSeats,
    driverPassengers,
    isCarFull,
    isPassenger,
    hasContestSub,
    isContestLeader,
    hasCustomRobot,
    equityPct,
    pillarsDone,
    isMaxLevel: levelKey === "ruby",
    isAdmin,
    isHost
  };

  const unlockedTitles = TITLE_CATALOG.filter((t) => t.check(metrics));
  const rankWeight = { base: 1, notable: 2, distinguished: 3, master: 4, legacy: 5 };
  const maxRankWeight = Math.max(...unlockedTitles.map((t) => rankWeight[t.rank] || 1), 1);
  const topCandidates = unlockedTitles.filter((t) => (rankWeight[t.rank] || 1) === maxRankWeight);

  // Priorizar título exclusivo (Admin / Anfitrión) o asignar de forma variada dentro del rango más alto
  const exclusiveMatch = topCandidates.find((t) => t.exclusive);
  const nonOpenTop = topCandidates.filter((t) => !t.openPool);
  let highestUnlocked;
  if (exclusiveMatch) {
    highestUnlocked = exclusiveMatch;
  } else if (nonOpenTop.length > 0) {
    highestUnlocked = nonOpenTop[hashString(email) % nonOpenTop.length];
  } else {
    highestUnlocked = topCandidates[hashString(email) % Math.max(1, topCandidates.length)] || TITLE_CATALOG[0];
  }

  const customLabel = (user?.custom_title || "").trim();
  const matchedCatalog = TITLE_CATALOG.find((t) => t.label.toLowerCase() === customLabel.toLowerCase());
  const activeTitle = customLabel
    ? { label: customLabel, rank: matchedCatalog ? matchedCatalog.rank : "notable" }
    : { label: highestUnlocked.label, rank: highestUnlocked.rank };

  return {
    email,
    isAdmin,
    isHost,
    pillars,
    pillarsDone,
    progressPct,
    level: PERSON_LEVEL_META[levelKey],
    metrics,
    unlockedTitles,
    activeTitle
  };
}

export function getTakenTitleMap(users) {
  const taken = new Map();
  (users || []).forEach((u) => {
    const t = (u.custom_title || "").trim().toLowerCase();
    if (t) taken.set(t, (u.email || "").toLowerCase());
  });
  return taken;
}

const UNIQUE_MEMBER_COLORS = [
  "#1F5E43", // Verde pino
  "#E11D48", // Rubí
  "#2563EB", // Azul cobalto
  "#D97706", // Ámbar dorado
  "#7C3AED", // Violeta
  "#0D9488", // Turquesa
  "#EA580C", // Mandarina
  "#4F46E5", // Índigo
  "#BE185D", // Frambuesa
  "#0284C7", // Azul océano
  "#15803D", // Verde bosque
  "#B45309", // Terracota
  "#9333EA", // Púrpura
  "#0F766E"  // Jade profundo
];

/**
 * Evalúa a todos los miembros del grupo garantizando:
 * - Un título único por persona (sin duplicados automáticos).
 * - Un color único asignado por miembro (`memberColor`).
 */
export function evaluateAllPeopleProgress(bootstrap) {
  const users = bootstrap?.users || [];
  const rankWeight = { base: 1, notable: 2, distinguished: 3, master: 4, legacy: 5 };
  const map = new Map();
  const usedLabels = new Set();

  // Paso 1: calcular métricas base y reservar títulos equipados manualmente o exclusivos
  users.forEach((u, idx) => {
    const em = (u.email || "").toLowerCase();
    const prog = evaluatePersonProgress(u, bootstrap);
    const customLabel = (u.custom_title || "").trim();
    const exclusiveUnlocked = prog.unlockedTitles.find((t) => t.exclusive);
    prog.memberColor = (u.aura_color && u.aura_color.startsWith("#"))
      ? u.aura_color
      : UNIQUE_MEMBER_COLORS[idx % UNIQUE_MEMBER_COLORS.length];

    if (customLabel) {
      usedLabels.add(customLabel.toLowerCase());
    } else if (exclusiveUnlocked) {
      prog.activeTitle = { label: exclusiveUnlocked.label, rank: exclusiveUnlocked.rank };
      usedLabels.add(exclusiveUnlocked.label.toLowerCase());
    }
    map.set(em, { user: u, prog, locked: Boolean(customLabel || exclusiveUnlocked) });
  });

  // Paso 2: asignar título único del rango más alto disponible a los demás
  const colorUsed = new Set();
  users.forEach((u, idx) => {
    const em = (u.email || "").toLowerCase();
    const entry = map.get(em);
    if (!entry) return;
    const { prog, locked } = entry;

    // Asegurar color único si dos usuarios traían el mismo por defecto
    if (colorUsed.has(prog.memberColor.toLowerCase())) {
      const alt = UNIQUE_MEMBER_COLORS.find((c) => !colorUsed.has(c.toLowerCase())) || UNIQUE_MEMBER_COLORS[idx % UNIQUE_MEMBER_COLORS.length];
      prog.memberColor = alt;
    }
    colorUsed.add(prog.memberColor.toLowerCase());

    if (locked) return;
    const sorted = [...prog.unlockedTitles].sort((a, b) => {
      const rw = (rankWeight[b.rank] || 1) - (rankWeight[a.rank] || 1);
      if (rw !== 0) return rw;
      return (a.openPool ? 1 : 0) - (b.openPool ? 1 : 0);
    });
    const picked = sorted.find((t) => !usedLabels.has(t.label.toLowerCase())) || sorted[0] || TITLE_CATALOG[0];
    prog.activeTitle = { label: picked.label, rank: picked.rank };
    usedLabels.add(picked.label.toLowerCase());
  });

  const result = new Map();
  map.forEach((v, k) => result.set(k, v.prog));
  return result;
}

const NON_COST_RE =
  /(laptop|controlador|bocina|sonido|consola|switch|nintendo|proyector|hdmi|dock|cable|extensi[oó]n|multicontacto|control|mando|equipo|material principal|accesorios|coordinaci[oó]n|montaje|hielera|micr[oó]fono)/i;

/**
 * Devuelve la lista deduplicada de insumos y juegos de mesa que lleva una persona,
 * más una pista minimalista (`teammatesHint`) de qué llevan sus compañeros en actividades compartidas.
 */
export function getPersonSuppliesSummary(targetEmail, bootstrap) {
  const email = (targetEmail || "").toLowerCase();
  const users = bootstrap?.users || [];
  const activities = bootstrap?.activities || [];
  const supplies = bootstrap?.supplies || [];
  const activityById = new Map();
  activities.forEach((a) => activityById.set(a.id, a));
  const nameByEmail = new Map();
  users.forEach((u) => nameByEmail.set((u.email || "").toLowerCase(), u.name));

  // Mapa rápido: activityId -> ["Alex (Pan)", "Luis (Carne)"] (solo compañeros distintos a `email`)
  const teammatesByActId = new Map();
  activities
    .filter((a) => a.decision_status !== "cancelled")
    .forEach((act) => {
      const pairs = [];
      (act.supplies || []).forEach((s) => {
        const others = (s.claimers || [])
          .map((em) => String(em).toLowerCase())
          .filter((em) => em !== email);
        if (others.length > 0) {
          const names = others.map((em) => nameByEmail.get(em) || em.split("@")[0]).join("/");
          pairs.push(`${names} (${s.name})`);
        }
      });
      if (pairs.length > 0) teammatesByActId.set(act.id, pairs);
    });

  const canonicalKey = (rawName) => {
    const low = (rawName || "").trim().toLowerCase();
    if (low.includes("coordinaci") || low.includes("montaje")) return "__coord_montaje__";
    if (low.includes("controlador dj") || low.includes("dj set") || low === "laptop") return "__dj_laptop__";
    if (low.includes("bocina")) return "__bocina__";
    return low;
  };
  const canonicalLabel = (key, rawName) => {
    if (key === "__dj_laptop__") return "Controlador DJ y Laptop";
    if (key === "__bocina__") return "Bocina / Equipo de sonido";
    if (key === "__coord_montaje__") return "Coordinación y montaje";
    return rawName.trim();
  };

  const byName = new Map();
  supplies
    .filter((s) => (s.claimers || []).some((em) => String(em).toLowerCase() === email))
    .forEach((s) => {
      const parent = s.activity_id ? activityById.get(s.activity_id) : null;
      if (parent && parent.decision_status === "cancelled") return;
      const rawName = (s.name || "").trim();
      if (!rawName) return;
      const key = canonicalKey(rawName);
      const src = parent ? parent.title : "Básico de casa";
      const actTeammates = parent ? teammatesByActId.get(parent.id) || [] : [];
      const isNonCost = Boolean(s.is_non_edible) || NON_COST_RE.test(rawName);
      const claimersCount = Math.max(1, (s.claimers || []).length);
      const estShare = isNonCost ? 0 : Math.round((Number(s.estimated_cost_mxn) || 0) / claimersCount);
      const existing = byName.get(key);
      if (existing) {
        if (!existing.sources.includes(src)) existing.sources.push(src);
        actTeammates.forEach((tm) => {
          if (!existing.teammates.includes(tm)) existing.teammates.push(tm);
        });
        if (s.qty_hint && existing.qty_hint && !existing.qty_hint.includes(s.qty_hint)) {
          existing.qty_hint = `${existing.qty_hint} + ${s.qty_hint}`;
        } else if (!existing.qty_hint && s.qty_hint) {
          existing.qty_hint = s.qty_hint;
        }
        if (!isNonCost) existing.estShare += estShare;
      } else {
        byName.set(key, {
          ...s,
          name: canonicalLabel(key, rawName),
          is_non_edible: isNonCost,
          sources: [src],
          teammates: [...actTeammates],
          estShare
        });
      }
    });

  activities
    .filter((a) => a.decision_status !== "cancelled")
    .forEach((a) => {
      (a.metadata?.boardGames || []).forEach((bg) => {
        if ((bg.ownerEmail || "").toLowerCase() !== email) return;
        const name = (bg.name || bg.title || "").trim();
        const key = name.toLowerCase();
        if (!key) return;
        const src = a.title || "Juegos de Mesa";
        const existing = byName.get(key);
        if (existing) {
          if (!existing.sources.includes(src)) existing.sources.push(src);
        } else {
          byName.set(key, {
            id: `bg_${a.id}_${bg.id}`,
            name,
            qty_hint: "",
            is_non_edible: true,
            sources: [src],
            teammates: [],
            estShare: 0
          });
        }
      });
    });

  return Array.from(byName.values()).map((it) => ({
    ...it,
    sourceLabel: it.sources.join(" · "),
    teammatesHint: it.teammates.slice(0, 3).join(", ") + (it.teammates.length > 3 ? ` +${it.teammates.length - 3}` : "")
  }));
}

/**
 * Devuelve una sola línea limpia de con quién viaja una persona.
 */
export function getPersonTravelLine(targetEmail, bootstrap) {
  const email = (targetEmail || "").toLowerCase();
  const cars = bootstrap?.cars || [];
  const users = bootstrap?.users || [];
  const userRow = users.find((u) => (u.email || "").toLowerCase() === email);
  const meta = userRow?.robot_config?._meta || {};

  const driven = cars.find((c) => (c.driver_email || "").toLowerCase() === email);
  if (driven) {
    const pax = (driven.passengers || []).map((p) => p.name).filter(Boolean);
    const vehicle = driven.vehicle_name || "su auto";
    const timePart = driven.departure_time ? ` · Salida ${driven.departure_time}` : "";
    const zonePart = driven.departure_zone ? ` (${driven.departure_zone})` : "";
    const withPart = pax.length > 0 ? ` · Con: ${pax.join(", ")}` : "";
    return `Conduce ${vehicle}${timePart}${zonePart}${withPart}`;
  }
  const ridden = cars.find((c) => (c.passengers || []).some((p) => (p.email || "").toLowerCase() === email));
  if (ridden) {
    const timePart = ridden.departure_time ? ` · Salida ${ridden.departure_time}` : "";
    const zonePart = ridden.departure_zone ? ` (${ridden.departure_zone})` : "";
    const others = (ridden.passengers || [])
      .filter((p) => (p.email || "").toLowerCase() !== email)
      .map((p) => p.name)
      .filter(Boolean);
    const withOthers = others.length > 0 ? ` + ${others.join(", ")}` : "";
    return `En coche de ${ridden.driver_name}${withOthers}${timePart}${zonePart}`;
  }
  if (meta.transport_mode === "own") {
    return meta.transport_time ? `Llega por su cuenta · ${meta.transport_time}` : "Llega por su cuenta";
  }
  return "Sin transporte definido aún";
}

export function getPersonUnifiedProgress(user, bootstrap) {
  const email = (user?.email || "").toLowerCase();
  const activities = (bootstrap?.activities || []).filter((a) => a.decision_status !== "cancelled");
  const cars = bootstrap?.cars || [];
  const meta = user?.robot_config?._meta || {};

  const votesCount = activities.reduce(
    (acc, a) => acc + ((a.votes || []).includes(email) || (a.downvotes || []).includes(email) ? 1 : 0),
    0
  );
  const totalActive = activities.length;
  const planDone = totalActive === 0 ? true : votesCount >= Math.min(3, totalActive);

  const isDriver = cars.some((c) => (c.driver_email || "").toLowerCase() === email);
  const isPassenger = cars.some((c) => (c.passengers || []).some((p) => (p.email || "").toLowerCase() === email));
  const isOwnTransport = meta.transport_mode === "own";
  const transportDone = isDriver || isPassenger || isOwnTransport;

  const hasCustomRobot = Boolean(
    user?.robot_config &&
      Object.keys(user.robot_config).some((k) => k !== "_meta")
  );
  const pusioDone = hasCustomRobot || Boolean((user?.custom_title || "").trim());

  const stepsDone = (planDone ? 1 : 0) + (transportDone ? 1 : 0) + (pusioDone ? 1 : 0);
  const pct = Math.round((stepsDone / 3) * 100);

  let statusLabel = "Pendiente";
  if (user?.attendance === "declined") {
    statusLabel = "No asiste";
  } else if (stepsDone === 3) {
    statusLabel = "Listo para Chelem";
  } else if (!planDone) {
    statusLabel = "Falta votar";
  } else if (!transportDone) {
    statusLabel = "Falta transporte";
  } else {
    statusLabel = "Falta tu Pus.io";
  }

  return {
    planDone,
    transportDone,
    pusioDone,
    stepsDone,
    pct,
    votesCount,
    totalActive,
    isDriver,
    isPassenger,
    isOwnTransport,
    statusLabel
  };
}
