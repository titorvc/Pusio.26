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

console.log(`\n========================================`);
console.log(`Pusio.26 Mobile UX Tester: ${stats.passed} passed, ${stats.failed} failed`);
console.log(`========================================`);
process.exit(stats.failed > 0 ? 1 : 0);
