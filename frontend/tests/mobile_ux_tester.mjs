#!/usr/bin/env node
/**
 * Tester automatizado para Pusio.26:
 *  1. Exportación de imagen PNG en móvil (Opción B):
 *     - iOS Safari con Web Share -> comparte File síncrono sin abrir modal
 *     - iOS Safari con Web Share fallido (NotAllowedError) -> abre modal de vista previa automáticamente
 *     - WebView de WhatsApp / Instagram -> abre modal de vista previa directo (evita bloqueo silencioso)
 *     - Escritorio -> descarga directa con <a download> adjunto al DOM
 *  2. Latencia de clic / UI Optimista (0ms de espera de red):
 *     - Verifica los 8 reductores optimistas (voto, insumo, responsable, juegos de mesa,
 *       asiento de coche, asistencia y voto de concurso), inmutabilidad y latencia < 2ms.
 *
 * Uso:
 *   node frontend/tests/mobile_ux_tester.mjs
 */

import assert from "node:assert/strict";
import {
  dataUrlToBlob,
  isInAppWebView,
  isIosDevice,
  exportCanvasPng
} from "../src/lib/summary_image.js";
import {
  applyOptimisticVote,
  applyOptimisticSupplyClaim,
  applyOptimisticResponsible,
  applyOptimisticBoardGameVote,
  applyOptimisticBoardGameOwner,
  applyOptimisticCarPassenger,
  applyOptimisticAttendance,
  applyOptimisticContestVote
} from "../src/lib/optimistic.js";

const VALID_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const stats = { passed: 0, failed: 0 };

async function runTest(name, fn) {
  try {
    await fn();
    stats.passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    stats.failed += 1;
    console.error(`[FAIL] ${name}\n       ${err && err.stack ? err.stack : err}`);
  }
}

class FakeFile {
  constructor(parts, name, opts) {
    this.parts = parts;
    this.name = name;
    this.type = opts?.type || "";
  }
}

function createFakeEnv(ua, extraNav = {}) {
  const domState = { appended: false, clickedWhileInDom: false, removed: false, href: "", download: "" };
  const body = {
    appendChild(el) {
      domState.appended = true;
      el.parentNode = body;
    },
    removeChild(el) {
      domState.removed = true;
      el.parentNode = null;
    }
  };
  return {
    domState,
    env: {
      window: { matchMedia: () => ({ matches: /iPhone|Android|Mobile/i.test(ua) }) },
      document: {
        body,
        createElement() {
          return {
            style: {},
            parentNode: null,
            click() {
              domState.clickedWhileInDom = this.parentNode === body;
              domState.href = this.href;
              domState.download = this.download;
            }
          };
        }
      },
      navigator: { userAgent: ua, ...extraNav },
      URL: {
        createObjectURL: () => "blob:pusio26-test-png",
        revokeObjectURL: () => {}
      },
      File: FakeFile
    }
  };
}

const fakeCanvas = { toDataURL: () => VALID_PNG_DATA_URL };

// ============================================================================
// 1. Pruebas de Exportación PNG Móvil (Opción B)
// ============================================================================
await runTest("SummaryImage: dataUrlToBlob síncrono produce cabecera PNG válida (89 50 4E 47)", async () => {
  const blob = dataUrlToBlob(VALID_PNG_DATA_URL);
  assert.ok(blob);
  assert.equal(blob.type, "image/png");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual(Array.from(bytes.slice(0, 4)), [0x89, 0x50, 0x4e, 0x47]);
});

await runTest("SummaryImage (Opción B): iOS Safari con Web Share comparte File y NO abre modal", async () => {
  let sharedFile = null;
  let previewOpened = false;
  const { env } = createFakeEnv(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
    {
      platform: "iPhone",
      maxTouchPoints: 5,
      canShare: (p) => Boolean(p?.files?.length === 1),
      share: async (p) => { sharedFile = p.files[0]; }
    }
  );
  assert.equal(isIosDevice(env.navigator), true);
  const res = await exportCanvasPng({
    canvas: fakeCanvas,
    filename: "pusio26-resumen-tito.png",
    shareTitle: "Pase de Tito · Pusio.26",
    onFallbackPreview: () => { previewOpened = true; },
    env
  });
  assert.equal(res.ok, true);
  assert.equal(res.method, "shared");
  assert.equal(sharedFile?.name, "pusio26-resumen-tito.png");
  assert.equal(previewOpened, false);
});

await runTest("SummaryImage (Opción B): iOS Safari si navigator.share falla -> abre modal de vista previa", async () => {
  let previewPayload = null;
  const { env } = createFakeEnv(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1",
    {
      platform: "iPhone",
      maxTouchPoints: 5,
      canShare: () => true,
      share: async () => {
        const err = new Error("NotAllowedError");
        err.name = "NotAllowedError";
        throw err;
      }
    }
  );
  const res = await exportCanvasPng({
    canvas: fakeCanvas,
    filename: "pusio26-resumen-tito.png",
    onFallbackPreview: (p) => { previewPayload = p; },
    env
  });
  assert.equal(res.ok, true);
  assert.equal(res.method, "preview");
  assert.ok(previewPayload?.dataUrl?.startsWith("data:image/png"));
  assert.equal(previewPayload?.objectUrl, "blob:pusio26-test-png");
});

await runTest("SummaryImage (Opción B): WhatsApp WebView abre modal de vista previa directo", async () => {
  let previewPayload = null;
  const { env } = createFakeEnv(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile/15E148 WhatsApp/2.24.6"
  );
  assert.equal(isInAppWebView(env.navigator), true);
  const res = await exportCanvasPng({
    canvas: fakeCanvas,
    filename: "pusio26-resumen-grupo.png",
    onFallbackPreview: (p) => { previewPayload = p; },
    env
  });
  assert.equal(res.ok, true);
  assert.equal(res.method, "preview");
  assert.equal(previewPayload?.filename, "pusio26-resumen-grupo.png");
});

await runTest("SummaryImage (Opción B): Escritorio descarga directo con <a download> adjunto al DOM", async () => {
  let previewOpened = false;
  const { env, domState } = createFakeEnv(
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36"
  );
  const res = await exportCanvasPng({
    canvas: fakeCanvas,
    filename: "pusio26-resumen-grupo.png",
    onFallbackPreview: () => { previewOpened = true; },
    env
  });
  assert.equal(res.ok, true);
  assert.equal(res.method, "download");
  assert.equal(previewOpened, false);
  assert.equal(domState.appended, true);
  assert.equal(domState.clickedWhileInDom, true);
  assert.equal(domState.removed, true);
  assert.equal(domState.download, "pusio26-resumen-grupo.png");
});

// ============================================================================
// 2. Pruebas de UI Optimista y Benchmark de Latencia (<2ms vs 600-1600ms red)
// ============================================================================
function makeBootstrapFixture() {
  return {
    me: { email: "tito@test.com", name: "Tito", attendance: "pending", role: "admin" },
    users: [
      { email: "tito@test.com", name: "Tito", attendance: "pending" },
      { email: "luis@test.com", name: "Luis", attendance: "confirmed" }
    ],
    activities: [
      {
        id: 10,
        title: "Carnita asada",
        votes: ["luis@test.com"],
        downvotes: [],
        responsible_email: null,
        responsible_name: null,
        board_games: [{ id: "g1", name: "Catan", votes: [], owner_email: null, owner_name: null }]
      }
    ],
    supplies: [{ id: 20, name: "Hielo", target_qty: 2, claimers: ["luis@test.com"], coverage_pct: 50 }],
    cars: [
      { id: 1, driver_email: "luis@test.com", seats: 3, passengers: [] },
      { id: 2, driver_email: "ana@test.com", seats: 3, passengers: [] }
    ],
    contest_submissions: [
      { id: 100, owner_email: "luis@test.com", voters: [], votes_count: 0 },
      { id: 101, owner_email: "tito@test.com", voters: [], votes_count: 0 }
    ]
  };
}

await runTest("OptimisticUI: voto arriba/abajo/toggle actualiza estado al instante e inmutablemente", () => {
  const base = makeBootstrapFixture();
  const t0 = performance.now();
  const s1 = applyOptimisticVote(base, 10, "up");
  const dt = performance.now() - t0;
  assert.deepEqual(base.activities[0].votes, ["luis@test.com"], "No debe mutar el estado original");
  assert.deepEqual(s1.activities[0].votes, ["luis@test.com", "tito@test.com"]);
  assert.ok(dt < 5, `Actualización optimista debe tomar <5ms, tardó ${dt.toFixed(3)}ms`);

  const s2 = applyOptimisticVote(s1, 10, "down");
  assert.deepEqual(s2.activities[0].votes, ["luis@test.com"]);
  assert.deepEqual(s2.activities[0].downvotes, ["tito@test.com"]);

  const s3 = applyOptimisticVote(s2, 10, "down");
  assert.deepEqual(s3.activities[0].downvotes, []);
});

await runTest("OptimisticUI: apartar/liberar insumo, responsable, juegos de mesa, coche, asistencia y concurso", () => {
  const base = makeBootstrapFixture();

  // Insumo
  const sClaim = applyOptimisticSupplyClaim(base, 20);
  assert.deepEqual(sClaim.supplies[0].claimers, ["luis@test.com", "tito@test.com"]);
  assert.equal(sClaim.supplies[0].coverage_pct, 100);
  const sUnclaim = applyOptimisticSupplyClaim(sClaim, 20);
  assert.deepEqual(sUnclaim.supplies[0].claimers, ["luis@test.com"]);
  assert.equal(sUnclaim.supplies[0].coverage_pct, 50);

  // Responsable
  const sResp = applyOptimisticResponsible(base, 10);
  assert.equal(sResp.activities[0].responsible_email, "tito@test.com");
  const sUnResp = applyOptimisticResponsible(sResp, 10);
  assert.equal(sUnResp.activities[0].responsible_email, null);

  // Juegos de mesa
  const sBgVote = applyOptimisticBoardGameVote(base, 10, "g1");
  assert.deepEqual(sBgVote.activities[0].board_games[0].votes, ["tito@test.com"]);
  const sBgOwn = applyOptimisticBoardGameOwner(base, 10, "g1");
  assert.equal(sBgOwn.activities[0].board_games[0].owner_email, "tito@test.com");

  // Coche (subirse -> cambiarse -> bajarse)
  const sCar1 = applyOptimisticCarPassenger(base, 1);
  assert.equal(sCar1.cars[0].passengers.length, 1);
  const sCar2 = applyOptimisticCarPassenger(sCar1, 2);
  assert.equal(sCar2.cars[0].passengers.length, 0);
  assert.equal(sCar2.cars[1].passengers.length, 1);
  const sCarLeave = applyOptimisticCarPassenger(sCar2, 2);
  assert.equal(sCarLeave.cars[1].passengers.length, 0);

  // Asistencia
  const sAtt = applyOptimisticAttendance(base, "confirmed");
  assert.equal(sAtt.me.attendance, "confirmed");
  assert.equal(sAtt.users[0].attendance, "confirmed");

  // Concurso (voto válido a otro + bloqueo de auto-voto)
  const sSelfVote = applyOptimisticContestVote(base, 101);
  assert.equal(sSelfVote.contest_submissions[1].votes_count, 0, "Debe ignorar auto-voto");
  const sVote = applyOptimisticContestVote(base, 100);
  assert.equal(sVote.contest_submissions[0].votes_count, 1);
});

await runTest("OptimisticUI (regresión contrato backend): metadata.boardGames, anyCarDriver y author_email", () => {
  const liveShape = {
    me: { email: "tito@test.com", name: "Tito", attendance: "confirmed", role: "admin" },
    users: [
      { email: "tito@test.com", name: "Tito", attendance: "confirmed" },
      { email: "alex@test.com", name: "Alex", attendance: "confirmed" }
    ],
    activities: [
      {
        id: 50,
        title: "Noche de juegos",
        votes: ["alex@test.com"],
        downvotes: [],
        metadata: {
          boardGames: [
            { id: "bg_live_1", name: "Catan", votes: ["alex@test.com"], ownerEmail: "", ownerName: "" }
          ]
        }
      }
    ],
    supplies: [],
    cars: [
      { id: 11, driver_email: "tito@test.com", seats: 3, passengers: [] },
      { id: 12, driver_email: "alex@test.com", seats: 3, passengers: [] }
    ],
    contest_submissions: [
      { id: 201, author_email: "alex@test.com", voters: [], votes_count: 0 },
      { id: 202, author_email: "tito@test.com", voters: [], votes_count: 0 }
    ]
  };

  // metadata.boardGames vote + immutability + <5ms
  const t0 = performance.now();
  const bgVoted = applyOptimisticBoardGameVote(liveShape, 50, "bg_live_1");
  const dt = performance.now() - t0;
  assert.deepEqual(liveShape.activities[0].metadata.boardGames[0].votes, ["alex@test.com"], "No debe mutar metadata.boardGames original");
  assert.deepEqual(bgVoted.activities[0].metadata.boardGames[0].votes, ["alex@test.com", "tito@test.com"]);
  assert.ok(dt < 5, `Actualización optimista de metadata.boardGames debe tomar <5ms, tardó ${dt.toFixed(3)}ms`);

  const bgUnvoted = applyOptimisticBoardGameVote(bgVoted, 50, "bg_live_1");
  assert.deepEqual(bgUnvoted.activities[0].metadata.boardGames[0].votes, ["alex@test.com"]);

  // metadata.boardGames ownerEmail / ownerName toggle
  const bgOwned = applyOptimisticBoardGameOwner(liveShape, 50, "bg_live_1");
  assert.equal(bgOwned.activities[0].metadata.boardGames[0].ownerEmail, "tito@test.com");
  assert.equal(bgOwned.activities[0].metadata.boardGames[0].ownerName, "Tito");
  assert.equal(liveShape.activities[0].metadata.boardGames[0].ownerEmail, "", "No debe mutar ownerEmail original");

  const bgUnowned = applyOptimisticBoardGameOwner(bgOwned, 50, "bg_live_1");
  assert.equal(bgUnowned.activities[0].metadata.boardGames[0].ownerEmail, "");
  assert.equal(bgUnowned.activities[0].metadata.boardGames[0].ownerName, "");

  // anyCarDriver guard: conductor de coche 11 no puede subirse al coche 12
  const carBlocked = applyOptimisticCarPassenger(liveShape, 12);
  assert.equal(carBlocked, liveShape, "Conductor de otro coche no debe poder unirse como pasajero");
  assert.equal(carBlocked.cars[1].passengers.length, 0);

  // author_email contest self-vote guard + voto válido a otro
  const selfBlocked = applyOptimisticContestVote(liveShape, 202);
  assert.equal(selfBlocked.contest_submissions[1].votes_count, 0, "Debe bloquear auto-voto usando author_email");
  const otherVoted = applyOptimisticContestVote(liveShape, 201);
  assert.equal(otherVoted.contest_submissions[0].votes_count, 1);
  assert.deepEqual(otherVoted.contest_submissions[0].voters, ["tito@test.com"]);
});

await runTest("OptimisticUI (regresión bordes y ActivityDrawer): arreglos vacíos, sin metadata y sincronía act.supplies", () => {
  const emptyState = {
    me: { email: "tito@test.com", name: "Tito", role: "member" },
    users: [],
    activities: [{ id: 1, title: "Sin metadata" }],
    supplies: [],
    cars: [],
    contest_submissions: []
  };
  assert.equal(applyOptimisticBoardGameVote(emptyState, 1, "g1").activities[0].id, 1);
  assert.equal(applyOptimisticBoardGameOwner(emptyState, 1, "g1").activities[0].id, 1);
  assert.equal(applyOptimisticCarPassenger(emptyState, 99), emptyState);
  assert.equal(applyOptimisticContestVote(emptyState, 99), emptyState);

  // Al apartar/liberar un insumo, debe actualizar tanto bootstrap.supplies como bootstrap.activities[i].supplies (usado por ActivityDrawer)
  const withActivitySupplies = {
    me: { email: "tito@test.com", name: "Tito", role: "member" },
    supplies: [{ id: 77, activity_id: 10, name: "Hielera", target_qty: 1, claimers: [], coverage_pct: 0 }],
    activities: [
      {
        id: 10,
        title: "Carnita",
        decision_status: "confirmed",
        supply_coverage_pct: 0,
        supplies: [{ id: 77, activity_id: 10, name: "Hielera", target_qty: 1, claimers: [], coverage_pct: 0 }]
      }
    ]
  };
  const claimed = applyOptimisticSupplyClaim(withActivitySupplies, 77);
  assert.deepEqual(claimed.supplies[0].claimers, ["tito@test.com"]);
  assert.deepEqual(
    claimed.activities[0].supplies[0].claimers,
    ["tito@test.com"],
    "applyOptimisticSupplyClaim debe sincronizar activities[i].supplies para que ActivityDrawer refleje el cambio en 0ms"
  );
  assert.equal(withActivitySupplies.activities[0].supplies[0].claimers.length, 0, "No debe mutar act.supplies original");
});

await runTest("OptimisticUI (regresión Milestone 2): chromatic_tier/quorum, supply coverage y no-unvote en concurso", () => {
  // 1. Voto en actividad: actualiza chromatic_tier y promueve a confirmed al llegar a 5 votos netos
  const baseAct = {
    me: { email: "tito@test.com", name: "Tito", role: "member" },
    quorum_threshold: 5,
    activities: [
      {
        id: 1,
        title: "Fogata",
        decision_status: "proposed",
        auto_confirm_locked: false,
        quorum_target: 5,
        votes: ["a@test.com", "b@test.com", "c@test.com", "d@test.com"],
        downvotes: [],
        chromatic_tier: "gold",
        supplies: []
      },
      {
        id: 2,
        title: "Locked",
        decision_status: "proposed",
        auto_confirm_locked: true,
        quorum_target: 5,
        votes: ["a@test.com", "b@test.com", "c@test.com", "d@test.com"],
        downvotes: [],
        chromatic_tier: "gold",
        supplies: []
      }
    ]
  };
  const promoted = applyOptimisticVote(baseAct, 1, "up");
  assert.equal(promoted.activities[0].decision_status, "confirmed");
  assert.equal(promoted.activities[0].chromatic_tier, "ruby");
  assert.equal(promoted.activities[0].progress_phase, "supplies");

  const locked = applyOptimisticVote(baseAct, 2, "up");
  assert.equal(locked.activities[1].decision_status, "proposed", "auto_confirm_locked no debe auto-confirmarse");
  assert.equal(locked.activities[1].chromatic_tier, "ruby");

  // 2. Supply claim en actividad confirmada sincroniza supply_coverage_pct y chromatic_tier
  const confirmedSup = {
    me: { email: "tito@test.com", name: "Tito", role: "member" },
    supplies: [{ id: 88, activity_id: 10, name: "Hielo", target_qty: 1, claimers: [], coverage_pct: 0, chromatic_tier: "stone" }],
    activities: [
      {
        id: 10,
        title: "Carnita",
        decision_status: "confirmed",
        supply_coverage_pct: 0,
        chromatic_tier: "stone",
        supplies: [{ id: 88, activity_id: 10, name: "Hielo", target_qty: 1, claimers: [], coverage_pct: 0, chromatic_tier: "stone" }]
      }
    ]
  };
  const claimed = applyOptimisticSupplyClaim(confirmedSup, 88);
  assert.equal(claimed.supplies[0].chromatic_tier, "ruby");
  assert.equal(claimed.activities[0].supply_coverage_pct, 100);
  assert.equal(claimed.activities[0].chromatic_tier, "ruby");

  // 3. Concurso: re-clic en diseño ya votado NO des-vota, y cambiar voto mueve limpiamente
  const contestState = {
    me: { email: "tito@test.com", name: "Tito", role: "member" },
    contest_submissions: [
      { id: 1, author_email: "luis@test.com", voters: ["tito@test.com"], votes_count: 1 },
      { id: 2, author_email: "alex@test.com", voters: [], votes_count: 0 }
    ]
  };
  const reclick = applyOptimisticContestVote(contestState, 1);
  assert.equal(reclick, contestState, "Re-clic en el mismo diseño no debe des-votar");
  assert.equal(reclick.contest_submissions[0].votes_count, 1);

  const switched = applyOptimisticContestVote(contestState, 2);
  assert.equal(switched.contest_submissions[0].votes_count, 0);
  assert.equal(switched.contest_submissions[1].votes_count, 1);
  assert.deepEqual(switched.contest_submissions[1].voters, ["tito@test.com"]);
});

console.log(`\n========================================`);
console.log(`Pusio.26 Mobile UX Tester: ${stats.passed} passed, ${stats.failed} failed`);
console.log(`========================================`);
process.exit(stats.failed > 0 ? 1 : 0);
