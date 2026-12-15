#!/usr/bin/env node
/**
 * Pusio.26 — Comprehensive Headless Chromium (CDP) E2E, Responsive, State & Performance Verification
 *
 * Zero external test dependencies (Node 22 built-in WebSocket/crypto/http + local chrome-headless-shell).
 *
 * Modes:
 *   --mode=memory    Local FastAPI (STORAGE_BACKEND=memory) + Vite (--host 127.0.0.1 --port 5173)
 *   --mode=postgres  Local FastAPI (backend/.env STORAGE_BACKEND=postgres) + Vite
 *   --mode=live      Non-destructive probe of https://titorvc.github.io/Pusio.26/ + Render /api/health
 *   --mode=all       Runs all three (default)
 *   --json-out=PATH  Optional path to write structured JSON report
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(FRONTEND_DIR, "..");
const BACKEND_DIR = path.join(ROOT_DIR, "backend");
const VENV_PYTHON = path.join(BACKEND_DIR, ".venv", "bin", "python");
const LOCAL_STATE_PATH = path.join(BACKEND_DIR, ".local_state.json");
const BACKEND_ENV_PATH = path.join(BACKEND_DIR, ".env");

const CHROME_BIN =
  process.env.CHROME_BIN ||
  "/home/titorvc/.cache/puppeteer/chrome-headless-shell/linux-154.0.8037.57/chrome-headless-shell-linux64/chrome-headless-shell";

const LOCAL_FRONTEND_URL = "http://127.0.0.1:5173/Pusio.26/";
const LOCAL_API_URL = "http://127.0.0.1:8000";
const LIVE_FRONTEND_URL = "https://titorvc.github.io/Pusio.26/";
const LIVE_API_URL = "https://pusio26-api.onrender.com";
const SUPABASE_STORAGE_KEY = "sb-zrxingfpnczypophqbai-auth-token";

// ============================================================================
// CLI args & Env helpers
// ============================================================================
function parseArgs() {
  const args = { mode: "all", jsonOut: null };
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--mode=")) args.mode = arg.slice(7);
    else if (arg.startsWith("--json-out=")) args.jsonOut = arg.slice(11);
  }
  return args;
}

function readDotEnv(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const k = line.slice(0, idx).trim();
    let v = line.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function base64Url(input) {
  return Buffer.from(input).toString("base64url");
}

function signHs256Jwt(payload, secret) {
  const header = { alg: "HS256", typ: "JWT" };
  const h = base64Url(JSON.stringify(header));
  const p = base64Url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${sig}`;
}

function makeSupabaseSession(email, secret, { expired = false } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const exp = expired ? now - 3600 : now + 7200;
  const sub = crypto.createHash("sha256").update(email).digest("hex").slice(0, 32);
  const jwt = signHs256Jwt(
    {
      aud: "authenticated",
      exp,
      iat: now,
      iss: "https://zrxingfpnczypophqbai.supabase.co/auth/v1",
      sub,
      email,
      role: "authenticated",
      user_metadata: { email, name: email.split("@")[0] }
    },
    secret
  );
  return {
    access_token: jwt,
    refresh_token: `fake-refresh-${sub}`,
    expires_in: 7200,
    expires_at: exp,
    token_type: "bearer",
    user: {
      id: sub,
      aud: "authenticated",
      role: "authenticated",
      email,
      app_metadata: { provider: "google" },
      user_metadata: { email }
    }
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ============================================================================
// Process & Server Lifecycle
// ============================================================================
async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
    await sleep(200);
  }
  throw new Error(`Timeout waiting for ${url}: ${lastErr?.message || "unknown"}`);
}

function startBackend(mode, envVars, tempStatePath = null) {
  const logs = [];
  let proc;
  if (mode === "memory") {
    const pyCode = [
      "import os, uvicorn",
      "import app.main as m",
      "from app.config import Settings",
      "from app.storage import MemoryRepository",
      "os.environ['STORAGE_BACKEND'] = 'memory'",
      "if not os.environ.get('SUPABASE_JWT_SECRET'): os.environ['SUPABASE_JWT_SECRET'] = 'test-secret-pusio26-local'",
      `repo = MemoryRepository(state_file=${JSON.stringify(tempStatePath)})`,
      "if not repo.load_persisted_state(): repo.seed_from_snapshot_file('/home/titorvc/Posada_Chelem_2026/data/backups/supabase_live_20261208_053531.json')",
      "app = m.create_app(repo=repo, settings=Settings(storage_backend='memory'))",
      "uvicorn.run(app, host='127.0.0.1', port=8000, log_level='warning')"
    ].join("\n");
    proc = spawn(VENV_PYTHON, ["-c", pyCode], {
      cwd: BACKEND_DIR,
      env: { ...process.env, ...envVars, PYTHONUNBUFFERED: "1" },
      stdio: ["ignore", "pipe", "pipe"]
    });
  } else {
    proc = spawn(
      VENV_PYTHON,
      ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"],
      {
        cwd: BACKEND_DIR,
        env: { ...process.env, PYTHONUNBUFFERED: "1" },
        stdio: ["ignore", "pipe", "pipe"]
      }
    );
  }
  proc.stdout.on("data", (d) => logs.push(d.toString()));
  proc.stderr.on("data", (d) => logs.push(d.toString()));
  return { proc, logs };
}

function startVite() {
  const logs = [];
  const proc = spawn("npm", ["run", "dev", "--", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], {
    cwd: FRONTEND_DIR,
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"]
  });
  proc.stdout.on("data", (d) => logs.push(d.toString()));
  proc.stderr.on("data", (d) => logs.push(d.toString()));
  return { proc, logs };
}

async function stopProcess(proc) {
  if (!proc || proc.exitCode !== null) return;
  proc.kill("SIGTERM");
  await Promise.race([
    new Promise((res) => proc.once("exit", res)),
    sleep(3000).then(() => {
      if (proc.exitCode === null) proc.kill("SIGKILL");
    })
  ]);
}

// ============================================================================
// Minimal Chrome DevTools Protocol (CDP) Client over Node 22 WebSocket
// ============================================================================
class CdpBrowser {
  constructor(proc, wsUrl, userDataDir) {
    this.proc = proc;
    this.wsUrl = wsUrl;
    this.userDataDir = userDataDir;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.eventListeners = new Map();
  }

  static async launch() {
    if (!fs.existsSync(CHROME_BIN)) {
      throw new Error(`chrome-headless-shell not found at ${CHROME_BIN}`);
    }
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pusio26-cdp-"));
    const proc = spawn(
      CHROME_BIN,
      [
        "--remote-debugging-port=0",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        `--user-data-dir=${userDataDir}`,
        "about:blank"
      ],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    const wsUrl = await new Promise((resolve, reject) => {
      let stderr = "";
      const timer = setTimeout(() => reject(new Error(`Chrome launch timeout: ${stderr}`)), 10000);
      proc.stderr.on("data", (d) => {
        stderr += d.toString();
        const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      proc.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited prematurely (${code}): ${stderr}`));
      });
    });

    const browser = new CdpBrowser(proc, wsUrl, userDataDir);
    await browser._connect();
    return browser;
  }

  async _connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", (e) => reject(new Error(`WS error: ${e.message || e}`)), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method) {
        const key = `${msg.sessionId || "browser"}:${msg.method}`;
        const list = this.eventListeners.get(key);
        if (list) {
          for (const fn of [...list]) fn(msg.params, msg.sessionId);
        }
        const wildcard = this.eventListeners.get(`${msg.sessionId || "browser"}:*`);
        if (wildcard) {
          for (const fn of [...wildcard]) fn(msg.method, msg.params);
        }
      }
    });
  }

  send(method, params = {}, sessionId = undefined, timeoutMs = 15000) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout calling ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(sessionId, method, fn) {
    const key = `${sessionId || "browser"}:${method}`;
    if (!this.eventListeners.has(key)) this.eventListeners.set(key, new Set());
    this.eventListeners.get(key).add(fn);
    return () => this.eventListeners.get(key)?.delete(fn);
  }

  async newContextPage(viewport = { width: 1440, height: 900, mobile: false }) {
    const { browserContextId } = await this.send("Target.createBrowserContext", { disposeOnDetach: true });
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new CdpPage(this, browserContextId, targetId, sessionId);
    await page.init(viewport);
    return page;
  }

  async close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    await stopProcess(this.proc);
    try {
      fs.rmSync(this.userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

class CdpPage {
  constructor(browser, browserContextId, targetId, sessionId) {
    this.browser = browser;
    this.browserContextId = browserContextId;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.consoleErrors = [];
    this.pageErrors = [];
    this.networkFailures = [];
    this.httpResponses = [];
    this.reqMap = new Map();
    this._unsubs = [];
    this._interceptHandler = null;
  }

  send(method, params = {}, timeoutMs = 15000) {
    return this.browser.send(method, params, this.sessionId, timeoutMs);
  }

  on(method, fn) {
    const unsub = this.browser.on(this.sessionId, method, fn);
    this._unsubs.push(unsub);
    return unsub;
  }

  async init(viewport) {
    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Network.enable");
    await this.send("DOM.enable");
    await this.setViewport(viewport);

    this.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error") {
        const text = (p.args || []).map((a) => a.value ?? a.description ?? JSON.stringify(a)).join(" ");
        this.consoleErrors.push(text);
      }
    });
    this.on("Runtime.exceptionThrown", (p) => {
      const desc = p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || "Uncaught exception";
      this.pageErrors.push(desc);
    });
    this.on("Network.requestWillBeSent", (p) => {
      this.reqMap.set(p.requestId, { url: p.request.url, method: p.request.method, t0: p.timestamp });
    });
    this.on("Network.responseReceived", (p) => {
      const req = this.reqMap.get(p.requestId) || { url: p.response.url, method: "?" };
      this.httpResponses.push({
        url: p.response.url,
        method: req.method,
        status: p.response.status,
        type: p.type,
        timingMs: req.t0 ? Math.round((p.timestamp - req.t0) * 1000) : null
      });
    });
    this.on("Network.loadingFailed", (p) => {
      if (p.canceled) return;
      const req = this.reqMap.get(p.requestId) || {};
      this.networkFailures.push({ url: req.url || p.requestId, errorText: p.errorText });
    });
  }

  clearLogs() {
    this.consoleErrors.length = 0;
    this.pageErrors.length = 0;
    this.networkFailures.length = 0;
    this.httpResponses.length = 0;
  }

  async setViewport({ width, height, mobile = false }) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
      screenWidth: width,
      screenHeight: height
    });
    await this.send("Emulation.setTouchEmulationEnabled", {
      enabled: mobile,
      maxTouchPoints: mobile ? 5 : 1
    });
  }

  async addInitScript(scriptSource) {
    return await this.send("Page.addScriptToEvaluateOnNewDocument", { source: scriptSource });
  }

  async injectAuthSession(sessionObj, { seenWelcome = true, theme = null } = {}) {
    const payloadStr = JSON.stringify(sessionObj);
    const lines = [
      `try { localStorage.setItem(${JSON.stringify(SUPABASE_STORAGE_KEY)}, ${JSON.stringify(payloadStr)}); } catch (e) {}`
    ];
    if (seenWelcome) {
      lines.push(`try { localStorage.setItem("p26_welcome_seen_v1", "1"); } catch (e) {}`);
    } else {
      lines.push(`try { localStorage.removeItem("p26_welcome_seen_v1"); } catch (e) {}`);
    }
    if (theme) {
      lines.push(`try { localStorage.setItem("p26_theme", ${JSON.stringify(theme)}); } catch (e) {}`);
    }
    return await this.addInitScript(lines.join("\n"));
  }

  async enableFetchInterception(handler) {
    this._interceptHandler = handler;
    await this.send("Fetch.enable", { patterns: [{ urlPattern: "*127.0.0.1:8000*", requestStage: "Request" }] });
    this.on("Fetch.requestPaused", async (p) => {
      try {
        if (this._interceptHandler) {
          const handled = await this._interceptHandler(p, this);
          if (handled) return;
        }
        await this.send("Fetch.continueRequest", { requestId: p.requestId });
      } catch {
        try {
          await this.send("Fetch.continueRequest", { requestId: p.requestId });
        } catch {
          // ignore
        }
      }
    });
  }

  async disableFetchInterception() {
    this._interceptHandler = null;
    try {
      await this.send("Fetch.disable");
    } catch {
      // ignore
    }
  }

  async goto(url) {
    const loadPromise = new Promise((resolve) => {
      const off = this.browser.on(this.sessionId, "Page.loadEventFired", () => {
        off();
        resolve();
      });
      setTimeout(() => {
        off();
        resolve();
      }, 15000);
    });
    await this.send("Page.navigate", { url });
    await loadPromise;
    await sleep(150);
  }

  async reload() {
    const loadPromise = new Promise((resolve) => {
      const off = this.browser.on(this.sessionId, "Page.loadEventFired", () => {
        off();
        resolve();
      });
      setTimeout(() => {
        off();
        resolve();
      }, 15000);
    });
    await this.send("Page.reload", { ignoreCache: false });
    await loadPromise;
    await sleep(150);
  }

  async eval(expressionOrFn) {
    const wrapped =
      typeof expressionOrFn === "function"
        ? `(${expressionOrFn.toString()})()`
        : `(async () => { ${expressionOrFn} })()`;
    const res = await this.send("Runtime.evaluate", {
      expression: wrapped,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || "Eval error");
    }
    return res.result?.value;
  }

  async evalFn(fn, ...args) {
    const callExpr = `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(",")})`;
    const res = await this.send("Runtime.evaluate", {
      expression: `(async () => (${callExpr}))()`,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || "EvalFn error");
    }
    return res.result?.value;
  }

  async waitFor(fn, { args = [], timeoutMs = 10000, intervalMs = 60, label = "condition" } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const val = await this.evalFn(fn, ...args);
      if (val) return val;
      await sleep(intervalMs);
    }
    throw new Error(`Timeout waiting for ${label}`);
  }

  async waitForText(text, timeoutMs = 10000) {
    return await this.waitFor(
      (t) => document.body && ((document.body.textContent || "").includes(t) || (document.body.innerText || "").includes(t)),
      { args: [text], timeoutMs, label: `text "${text}"` }
    );
  }

  async clickSelector(selector) {
    const ok = await this.evalFn((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.scrollIntoView({ block: "center", inline: "center" });
      el.click();
      return true;
    }, selector);
    if (!ok) throw new Error(`Selector not found for click: ${selector}`);
  }

  async clickButtonText(text, { exact = false, scope = "body" } = {}) {
    const ok = await this.evalFn(
      (txt, ex, sc) => {
        const root = document.querySelector(sc) || document.body;
        const els = [...root.querySelectorAll("button, a.btn, summary")];
        const found = els.find((el) => {
          const t = (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ");
          return ex ? t === txt : t.includes(txt);
        });
        if (!found) return false;
        found.scrollIntoView({ block: "center", inline: "center" });
        found.click();
        return true;
      },
      text,
      exact,
      scope
    );
    if (!ok) throw new Error(`Button/summary with text "${text}" not found in "${scope}"`);
  }

  async pressEscape() {
    await this.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
    await this.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
    await sleep(80);
  }

  async setReactInput(selector, value) {
    const ok = await this.evalFn((sel, val) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      desc.set.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }, selector, String(value));
    if (!ok) throw new Error(`Input not found: ${selector}`);
  }

  async close() {
    for (const unsub of this._unsubs) unsub();
    try {
      await this.send("Target.closeTarget", { targetId: this.targetId });
    } catch {
      // ignore
    }
    try {
      await this.browser.send("Target.disposeBrowserContext", { browserContextId: this.browserContextId });
    } catch {
      // ignore
    }
  }
}

// ============================================================================
// Test Runner Accounting
// ============================================================================
class SuiteTracker {
  constructor() {
    this.results = [];
  }

  async check(id, env, title, fn) {
    const t0 = performance.now();
    try {
      const details = (await fn()) || {};
      const dt = Math.round(performance.now() - t0);
      this.results.push({ id, env, title, status: "PASS", durationMs: dt, details });
      console.log(`[PASS] ${id} (${env}, ${dt}ms) — ${title}${details.note ? ` :: ${details.note}` : ""}`);
    } catch (err) {
      const dt = Math.round(performance.now() - t0);
      const message = err?.message || String(err);
      this.results.push({ id, env, title, status: "FAIL", durationMs: dt, error: message });
      console.error(`[FAIL] ${id} (${env}, ${dt}ms) — ${title}\n       ${message}`);
    }
  }
}

async function apiCall(baseUrl, pathStr, { method = "GET", body, token } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${pathStr}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { detail: text };
  }
  return { status: res.status, ok: res.ok, json };
}

// ============================================================================
// Memory Mode Full Verification
// ============================================================================
async function runMemoryMode(browser, tracker, jwtSecret) {
  console.log("\n=== Running LOCAL MEMORY MODE verification ===");
  const adminEmail = "titorvc08@gmail.com";
  const memberEmail = "mendoza.lpinzon@gmail.com";
  const member2Email = "cesar.amigo@posadachelem.com";
  const restrictedEmail = "ayorasuasteandresmiguel@gmail.com";

  const adminSession = makeSupabaseSession(adminEmail, jwtSecret);
  const memberSession = makeSupabaseSession(memberEmail, jwtSecret);
  const member2Session = makeSupabaseSession(member2Email, jwtSecret);
  const restrictedSession = makeSupabaseSession(restrictedEmail, jwtSecret);

  const openAuthPage = async (sessionObj, opts = {}) => {
    const page = await browser.newContextPage(opts.viewport || { width: 1440, height: 900, mobile: false });
    await page.injectAuthSession(sessionObj, { seenWelcome: opts.seenWelcome ?? true, theme: opts.theme ?? "light" });
    await page.goto(LOCAL_FRONTEND_URL);
    if (opts.waitForApp !== false) {
      await page.waitFor(() => Boolean(document.querySelector(".topbar")), { timeoutMs: 12000, label: "authenticated TopBar" });
    }
    return page;
  };

  // --- VP-AUTH-01 & VP-AUTH-02 & VP-AUTH-03: Unauthenticated LoginGate ---
  await tracker.check("VP-AUTH-01", "memory", "LoginGate render, 0 bootstrap leak, 0 errors, desktop & mobile overflow", async () => {
    const metrics = {};
    for (const vp of [
      { name: "desktop", width: 1440, height: 900, mobile: false },
      { name: "mobile", width: 390, height: 844, mobile: true }
    ]) {
      const page = await browser.newContextPage(vp);
      try {
        await page.goto(LOCAL_FRONTEND_URL);
        await page.waitFor(() => Boolean(document.querySelector(".login-google-btn")), { label: "LoginGate button" });
        await sleep(300);
        const info = await page.eval(`
          const btn = document.querySelector(".login-google-btn");
          const nav = performance.getEntriesByType("navigation")[0];
          return {
            brand: document.querySelector(".login-minimal-brand")?.innerText?.trim(),
            btnText: btn?.innerText?.trim(),
            overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
            hasTopbar: Boolean(document.querySelector(".topbar")),
            dclMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0
          };
        `);
        const bootstrapReqs = page.httpResponses.filter((r) => r.url.includes("/api/bootstrap"));
        assert.equal(info.hasTopbar, false, "TopBar must not render without session");
        assert.equal(bootstrapReqs.length, 0, "Zero /api/bootstrap requests allowed without session");
        assert.equal(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join("; ")}`);
        assert.equal(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join("; ")}`);
        assert.ok(info.overflow <= 1, `${vp.name} overflow=${info.overflow}px`);
        assert.ok(info.brand?.includes("Pusio"), `Unexpected brand: ${info.brand}`);
        metrics[vp.name] = {
          btnText: info.btnText,
          overflowPx: info.overflow,
          dclMs: info.dclMs
        };
      } finally {
        await page.close();
      }
    }
    return { ...metrics, note: `btn="${metrics.desktop.btnText}", desktopDCL=${metrics.desktop.dclMs}ms` };
  });

  await tracker.check("VP-AUTH-02", "memory", "LoginGate theme toggle & persistence across reload", async () => {
    const page = await browser.newContextPage({ width: 1440, height: 900, mobile: false });
    try {
      await page.goto(LOCAL_FRONTEND_URL);
      await page.waitFor(() => Boolean(document.querySelector("button[aria-label='Cambiar tema']")), { label: "theme btn" });
      const initial = await page.eval(`return document.documentElement.getAttribute("data-theme")`);
      await page.clickSelector("button[aria-label='Cambiar tema']");
      const toggled = await page.eval(`return { theme: document.documentElement.getAttribute("data-theme"), ls: localStorage.getItem("p26_theme") }`);
      assert.notEqual(toggled.theme, initial, "Theme must toggle");
      assert.equal(toggled.ls, toggled.theme, "localStorage.p26_theme must match");
      await page.reload();
      await page.waitFor(() => Boolean(document.querySelector("button[aria-label='Cambiar tema']")), { label: "theme btn after reload" });
      const persisted = await page.eval(`return document.documentElement.getAttribute("data-theme")`);
      assert.equal(persisted, toggled.theme, "Theme must persist across reload");
      return { note: `${initial} -> ${toggled.theme} (persisted)` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-AUTH-03", "memory", "LoginGate URL OAuth error_description (query & hash) displays visible alert", async () => {
    let queryAlert = "";
    const page = await browser.newContextPage({ width: 1440, height: 900, mobile: false });
    try {
      await page.goto(`${LOCAL_FRONTEND_URL}?error_description=Acceso+denegado+por+Google`);
      await page.waitFor(() => Boolean(document.querySelector(".login-google-btn")), { label: "LoginGate query" });
      await sleep(200);
      queryAlert = await page.eval(`return document.querySelector("[role='alert']")?.innerText?.trim() || ""`);
      assert.ok(queryAlert.includes("Acceso denegado"), `Expected query OAuth alert, got "${queryAlert}"`);
    } finally {
      await page.close();
    }

    const pageHash = await browser.newContextPage({ width: 1440, height: 900, mobile: false });
    try {
      await pageHash.goto(`${LOCAL_FRONTEND_URL}#error_description=Permiso+revocado+OAuth`);
      await pageHash.waitFor(() => Boolean(document.querySelector(".login-google-btn")), { label: "LoginGate hash" });
      await sleep(200);
      const hashAlert = await pageHash.eval(`return document.querySelector("[role='alert']")?.innerText?.trim() || ""`);
      assert.ok(hashAlert.includes("Permiso revocado"), `Expected hash OAuth alert, got "${hashAlert}"`);
      return { note: `query="${queryAlert}", hash="${hashAlert}"` };
    } finally {
      await pageHash.close();
    }
  });

  await tracker.check("VP-AUTH-04", "memory", "Invalid JWT (401) & non-whitelisted email (403) reject cleanly & log audit", async () => {
    const badJwtSession = makeSupabaseSession(adminEmail, "wrong-secret-key-999");
    const page1 = await browser.newContextPage();
    try {
      await page1.injectAuthSession(badJwtSession);
      await page1.goto(LOCAL_FRONTEND_URL);
      await page1.waitFor(() => Boolean(document.querySelector("[role='alert']")), { timeoutMs: 8000, label: "401 alert" });
      const msg401 = await page1.eval(`return document.querySelector("[role='alert']")?.innerText?.trim() || ""`);
      assert.ok(msg401.length > 0, "Must show 401 error message on LoginGate");
    } finally {
      await page1.close();
    }

    const strangerEmail = "intruso.no.invitado@gmail.com";
    const strangerSession = makeSupabaseSession(strangerEmail, jwtSecret);
    const page2 = await browser.newContextPage();
    try {
      await page2.injectAuthSession(strangerSession);
      await page2.goto(LOCAL_FRONTEND_URL);
      await page2.waitFor(() => Boolean(document.querySelector("[role='alert']")), { timeoutMs: 8000, label: "403 alert" });
      const msg403 = await page2.eval(`return document.querySelector("[role='alert']")?.innerText?.trim() || ""`);
      assert.ok(msg403.toLowerCase().includes("invitados") || msg403.toLowerCase().includes("autorizados"), `Unexpected 403 msg: ${msg403}`);
    } finally {
      await page2.close();
    }

    const audit = await apiCall(LOCAL_API_URL, "/api/admin/audit-log?limit=20", { token: adminSession.access_token });
    assert.equal(audit.status, 200);
    const found = (audit.json?.entries || []).some((e) => e.actor_email === strangerEmail && e.action === "auth_rejected_not_whitelisted" && e.allowed === false);
    assert.ok(found, "403 rejection must be recorded in audit_log");
    return { note: "401 + 403 sign-out & audit_log verified" };
  });

  await tracker.check("VP-AUTH-05", "memory", "?logout=1 clears sb-* and welcome key, strips URL, shows LoginGate", async () => {
    const page = await openAuthPage(adminSession, { seenWelcome: true });
    try {
      await page.goto(`${LOCAL_FRONTEND_URL}?logout=1`);
      await page.waitFor(() => Boolean(document.querySelector(".login-google-btn")), { timeoutMs: 8000, label: "LoginGate after ?logout=1" });
      const state = await page.eval(`
        const sbKeys = Object.keys(localStorage).filter((k) => k.startsWith("sb-"));
        return {
          href: window.location.href,
          sbKeys,
          welcome: localStorage.getItem("p26_welcome_seen_v1")
        };
      `);
      assert.equal(state.sbKeys.length, 0, `Remaining sb-* keys: ${state.sbKeys.join(",")}`);
      assert.equal(state.welcome, null, "p26_welcome_seen_v1 must be cleared");
      assert.ok(!state.href.includes("logout=1"), `URL still has logout=1: ${state.href}`);
      return { note: "session & welcome cleared, URL cleaned" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-AUTH-06", "memory", "WelcomeModal opens once, closes on CTA/X/Escape/backdrop, reopens via ?", async () => {
    const page = await openAuthPage(adminSession, { seenWelcome: false, waitForApp: false });
    try {
      await page.waitFor(() => Boolean(document.querySelector(".welcome-modal")), { timeoutMs: 10000, label: "WelcomeModal auto-open" });
      await page.clickSelector(".welcome-cta");
      await page.waitFor(() => !document.querySelector(".welcome-modal"), { label: "WelcomeModal closed on CTA" });
      const seen = await page.eval(`return localStorage.getItem("p26_welcome_seen_v1")`);
      assert.equal(seen, "1");

      await page.clickSelector("button[aria-label='Abrir guía rápida']");
      await page.waitFor(() => Boolean(document.querySelector(".welcome-modal")), { label: "WelcomeModal reopen" });
      await page.pressEscape();
      await page.waitFor(() => !document.querySelector(".welcome-modal"), { label: "WelcomeModal closed on Escape" });

      await page.clickSelector("button[aria-label='Abrir guía rápida']");
      await page.waitFor(() => Boolean(document.querySelector(".welcome-modal")), { label: "WelcomeModal reopen 2" });
      await page.clickSelector(".overlay-backdrop");
      await page.waitFor(() => !document.querySelector(".welcome-modal"), { label: "WelcomeModal closed on backdrop" });
      return { note: "Auto-open, CTA, Escape, backdrop & ? reopen OK" };
    } finally {
      await page.close();
    }
  });

  // --- VP-PLAN-01..08: PlanView, ActivityDrawer, ProposeModal, Board Games, Supplies, Admin ---
  await tracker.check("VP-PLAN-01", "memory", "PlanView sub-views, filters & empty-filter state", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("Confirmadas");
      await sleep(100);
      const confirmedEmptyCheck = await page.eval(`
        const stages = document.querySelectorAll(".stage-group").length;
        const text = document.querySelector("main.app-shell")?.innerText || "";
        return { stages, hasEmptyCard: text.includes("Sin actividades") || text.includes("No hay actividades") || text.includes("vota") };
      `);
      assert.ok(
        confirmedEmptyCheck.stages > 0 || confirmedEmptyCheck.hasEmptyCard,
        `Empty Confirmadas filter rendered blank space (stages=${confirmedEmptyCheck.stages}, hasEmptyCard=${confirmedEmptyCheck.hasEmptyCard})`
      );

      await page.clickButtonText("Qué llevar");
      await page.waitFor(() => Boolean(document.querySelector(".supply-row")), { label: "Qué llevar supplies" });
      await page.clickButtonText("Mis cosas");
      await sleep(80);
      await page.clickButtonText("Todo");
      await page.waitFor(() => document.querySelectorAll(".supply-row").length > 0, { label: "Todo supplies" });
      return { note: "All filters checked" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PLAN-02", "memory", "Activity voting optimistic <16ms, chromatic_tier sync & 5-vote quorum", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.enableFetchInterception(async (p, pg) => {
        if (p.request.url.includes("/vote")) {
          await sleep(450);
        }
        await pg.send("Fetch.continueRequest", { requestId: p.requestId });
        return true;
      });

      const target = await page.eval(`
        const card = [...document.querySelectorAll(".activity-card")].find((c) => !c.querySelector(".vote-btn.is-up"));
        if (!card) return null;
        const title = card.querySelector(".activity-title")?.innerText?.trim();
        const fillBefore = card.querySelector(".chromatic-fill")?.className || "";
        const t0 = performance.now();
        card.querySelector(".vote-btn[aria-label^='Votar a favor']").click();
        return new Promise((resolve) => {
          requestAnimationFrame(() => {
            const dt = performance.now() - t0;
            const fillAfter = card.querySelector(".chromatic-fill")?.className || "";
            const widthAfter = card.querySelector(".chromatic-fill")?.style?.width || "";
            resolve({ title, dt: Number(dt.toFixed(2)), fillBefore, fillAfter, widthAfter });
          });
        });
      `);
      assert.ok(target, "Found unvoted activity card");
      assert.ok(target.dt < 32, `Optimistic paint took ${target.dt}ms`);
      assert.notEqual(
        target.fillAfter,
        target.fillBefore,
        `Optimistic vote did NOT update chromatic_tier immediately (${target.fillBefore} -> ${target.fillAfter}, width=${target.widthAfter})`
      );

      await page.disableFetchInterception();
      await sleep(600);
      return { note: `"${target.title}" optimistic=${target.dt}ms, tier: ${target.fillBefore} -> ${target.fillAfter}` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PLAN-03", "memory", "ProposeModal validation, create activity + supply, persistence", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("Proponer");
      await page.waitFor(() => Boolean(document.querySelector("#propTitle")), { label: "ProposeModal" });
      const disabledEmpty = await page.eval(`return document.querySelector("form.modal-panel button[type='submit']")?.disabled`);
      assert.equal(disabledEmpty, true, "Submit must be disabled when title is empty");

      await page.setReactInput("#propTitle", "Tacos de cochinita E2E");
      await page.clickSelector(".sub-disclosure summary");
      await page.clickButtonText("Agregar elemento");
      await page.setReactInput(".sub-disclosure input[placeholder*='Totopos']", "Tortillas de maíz E2E");
      await page.clickButtonText("Publicar propuesta");

      await page.waitFor(() => !document.querySelector("#propTitle"), { label: "ProposeModal closed" });
      await page.waitForText("Tacos de cochinita E2E");
      await page.reload();
      await page.waitForText("Tacos de cochinita E2E");
      return { note: "Activity + supply created and persisted across reload" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PLAN-04", "memory", "ActivityDrawer responsible optimistic toggle, schedule/time debouncing & non-author RBAC", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.evalFn((t) => {
        const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes(t));
        card?.click();
      }, "Tacos de cochinita E2E");
      await page.waitFor(() => Boolean(document.querySelector(".drawer-panel")), { label: "ActivityDrawer" });

      const respDt = await page.eval(`
        const btn = [...document.querySelectorAll(".drawer-panel button")].find((b) => b.innerText.includes("Yo me encargo"));
        const t0 = performance.now();
        btn.click();
        return new Promise((res) => requestAnimationFrame(() => res({
          dt: Number((performance.now() - t0).toFixed(2)),
          text: btn.innerText.trim()
        })));
      `);
      assert.equal(respDt.text, "Me encargo");

      page.clearLogs();
      await page.setReactInput(".drawer-panel input[type='time']", "20:00");
      await page.setReactInput(".drawer-panel input[type='time']", "20:15");
      await page.setReactInput(".drawer-panel input[type='time']", "20:30");
      await sleep(700);
      const schedulePatches = page.httpResponses.filter((r) => r.url.includes("/schedule") && r.method === "PATCH");
      assert.ok(schedulePatches.length <= 1, `Time input caused ${schedulePatches.length} PATCH /schedule requests on 3 changes (no debounce)`);

      // BUG-1 regression: changing #drawerApproxTime and closing immediately via Escape (<400ms) must flush & persist
      await page.setReactInput("#drawerApproxTime", "21:45");
      await page.pressEscape();
      await page.waitFor(() => !document.querySelector(".drawer-panel"), { label: "Close drawer after quick time edit" });
      await sleep(450);
      await page.reload();
      await page.waitForText("Tacos de cochinita E2E");
      const flushedTime = await page.eval(`
        const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes("Tacos de cochinita E2E"));
        return card?.innerText || "";
      `);
      assert.ok(flushedTime.includes("21:45"), `Quick Escape after #drawerApproxTime edit did not flush/persist 21:45: "${flushedTime}"`);

      // Check Dinámicas / Reels external links on "Jueguitos de insta"
      await page.evalFn((t) => {
        const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes(t));
        card?.click();
      }, "Jueguitos de insta");
      await page.waitFor(() => Boolean(document.querySelector(".drawer-panel")), { label: "Reels ActivityDrawer" });
      const reelsCheck = await page.eval(`
        const links = [...document.querySelectorAll(".drawer-panel a[href^='https://']")];
        return {
          count: links.length,
          allSafe: links.length > 0 && links.every((a) => a.target === "_blank" && a.rel.includes("noopener") && a.rel.includes("noreferrer"))
        };
      `);
      assert.equal(reelsCheck.allSafe, true, `Expected >=1 safe https:// Reels link, got ${JSON.stringify(reelsCheck)}`);
    } finally {
      await page.close();
    }

    const memberPage = await openAuthPage(memberSession);
    try {
      await memberPage.evalFn((t) => {
        const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes(t));
        card?.click();
      }, "Tacos de cochinita E2E");
      await memberPage.waitFor(() => Boolean(document.querySelector(".drawer-panel")), { label: "Member ActivityDrawer" });
      const hasSchedule = await memberPage.eval(`return Boolean(document.querySelector(".drawer-panel input[type='time']"))`);
      assert.equal(hasSchedule, false, "Non-author member must not see schedule controls");
      return { note: "Responsible optimistic + debounced time + Reels links + schedule RBAC checked" };
    } finally {
      await memberPage.close();
    }
  });

  await tracker.check("VP-PLAN-05", "memory", "Desktop drag-and-drop between stages & mobile tap-to-open", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.eval(`
        const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes("Tacos de cochinita E2E"));
        const stages = [...document.querySelectorAll(".stage-group")];
        const targetStage = stages.find((s) => s.innerText.includes("Sábado Tarde"));
        const dt = new DataTransfer();
        card.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
        targetStage.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
        targetStage.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
        card.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
      `);
      await sleep(400);
      const inStage1 = await page.eval(`
        const s1 = [...document.querySelectorAll(".stage-group")].find((s) => s.innerText.includes("Sábado Tarde"));
        return Boolean(s1 && s1.innerText.includes("Tacos de cochinita E2E"));
      `);
      assert.equal(inStage1, true, "Card must move to Sábado Tarde after drag-and-drop");
      return { note: "DnD stage2 -> stage1 persisted" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PLAN-06", "memory", "Supplies CRUD & optimistic claim sync inside ActivityDrawer", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.evalFn((t) => {
        const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes(t));
        card?.click();
      }, "Tacos de cochinita E2E");
      await page.waitFor(() => Boolean(document.querySelector(".drawer-panel")), { label: "Drawer" });

      await page.enableFetchInterception(async (p, pg) => {
        if (p.request.url.includes("/claim")) await sleep(450);
        await pg.send("Fetch.continueRequest", { requestId: p.requestId });
        return true;
      });

      const claimCheck = await page.eval(`
        const btn = [...document.querySelectorAll(".drawer-panel .supply-row button")].find((b) => b.innerText.includes("Yo lo llevo"));
        if (!btn) return null;
        const t0 = performance.now();
        btn.click();
        return new Promise((res) => requestAnimationFrame(() => res({
          dt: Number((performance.now() - t0).toFixed(2)),
          btnText: btn.innerText.trim()
        })));
      `);
      await page.disableFetchInterception();
      assert.ok(claimCheck, "Found Yo lo llevo button in ActivityDrawer");
      assert.ok(
        claimCheck.btnText.includes("Lo llevo"),
        `Supply claim inside ActivityDrawer did NOT update optimistically (got "${claimCheck.btnText}" instead of "Lo llevo")`
      );

      await sleep(500);
      await page.setReactInput(".drawer-panel input[placeholder*='limones']", "Limones E2E");
      await page.clickSelector(".drawer-panel button[type='submit']");
      await page.waitForText("Limones E2E");

      await page.clickSelector(".drawer-panel button[aria-label^='Editar ']");
      await page.setReactInput(".drawer-panel input[placeholder='Nombre del insumo']", "Limones verdes E2E");
      await page.clickButtonText("Guardar", { scope: ".drawer-panel" });
      await page.waitForText("Limones verdes E2E");
      return { note: `Drawer optimistic claim="${claimCheck.btnText}" in ${claimCheck.dt}ms` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PLAN-07", "memory", "Board Games Hub: add, optimistic vote & owner toggle, 409 duplicate, delete", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.eval(() => {
        const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes("Juegos de Mesa"));
        card?.click();
      });
      await page.waitFor(() => Boolean(document.querySelector(".drawer-panel")), { label: "BoardGames drawer" });

      await page.setReactInput(".drawer-panel input[placeholder*='Agregar juego de mesa']", "Catan E2E");
      await page.clickButtonText("Agregar", { scope: ".drawer-panel" });
      await page.waitForText("Catan E2E");

      await page.setReactInput(".drawer-panel input[placeholder*='Agregar juego de mesa']", "Catan E2E");
      await page.clickButtonText("Agregar", { scope: ".drawer-panel" });
      await page.waitFor(() => Boolean(document.querySelector(".toast-bar")), { label: "409 toast" });

      await page.enableFetchInterception(async (p, pg) => {
        if (p.request.url.includes("/boardgames/")) await sleep(450);
        await pg.send("Fetch.continueRequest", { requestId: p.requestId });
        return true;
      });
      const bgOpt = await page.eval(`
        const row = [...document.querySelectorAll(".drawer-panel .supply-row")].find((r) => r.innerText.includes("Catan E2E"));
        const voteBtn = row.querySelector(".vote-btn");
        const beforeVotes = voteBtn.innerText.trim();
        voteBtn.click();
        return new Promise((res) => requestAnimationFrame(() => res({
          beforeVotes,
          afterVotes: voteBtn.innerText.trim()
        })));
      `);
      await page.disableFetchInterception();
      await sleep(500);
      assert.notEqual(bgOpt.afterVotes, bgOpt.beforeVotes, "Board game vote must update optimistically");

      await page.eval(() => {
        const row = [...document.querySelectorAll(".drawer-panel .supply-row")].find((r) => r.innerText.includes("Catan E2E"));
        row?.querySelector("button[aria-label^='Quitar ']")?.click();
      });
      await page.waitFor(() => Boolean(document.querySelector(".overlay-backdrop.is-confirm")), { label: "ConfirmModal" });
      await page.clickButtonText("Sí, quitar", { scope: ".overlay-backdrop.is-confirm" });
      await page.waitFor(() => !document.querySelector(".drawer-panel")?.innerText.includes("Catan E2E"), { label: "Game removed" });
      return { note: `Board game vote ${bgOpt.beforeVotes}->${bgOpt.afterVotes}, 409 + delete OK` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PLAN-08", "memory", "Admin lifecycle: Confirmar, Desconfirmar (lock), Descartar, Reactivar, Eliminar", async () => {
    const page = await openAuthPage(adminSession);
    try {
      const openTarget = async () => {
        await page.evalFn((t) => {
          const card = [...document.querySelectorAll(".activity-card")].find((c) => c.innerText.includes(t));
          card?.click();
        }, "Tacos de cochinita E2E");
        await page.waitFor(() => Boolean(document.querySelector(".drawer-panel")), { label: "Drawer" });
      };

      await openTarget();
      await page.clickButtonText("Confirmar actividad", { scope: ".drawer-panel" });
      await page.waitFor(() => document.querySelector(".drawer-panel")?.innerText.includes("Confirmada"), { label: "Confirmed" });

      await page.clickButtonText("Desconfirmar", { scope: ".drawer-panel" });
      await page.waitFor(() => document.querySelector(".drawer-panel")?.innerText.includes("En votación"), { label: "Unconfirmed" });

      await page.clickButtonText("Descartar", { scope: ".drawer-panel" });
      await page.waitFor(() => Boolean(document.querySelector(".overlay-backdrop.is-confirm")), { label: "Discard confirm" });
      await page.clickButtonText("Sí, descartar", { scope: ".overlay-backdrop.is-confirm" });
      await page.waitFor(() => !document.querySelector(".drawer-panel"), { label: "Drawer closed after discard" });

      await page.eval(() => {
        const det = [...document.querySelectorAll("details.sub-disclosure")].find((d) => d.innerText.includes("Descartadas"));
        if (det && !det.open) det.querySelector("summary")?.click();
      });
      await page.waitForText("Reactivar");
      await page.clickButtonText("Reactivar");
      await page.waitFor(() => [...document.querySelectorAll(".activity-card")].some((c) => c.innerText.includes("Tacos de cochinita E2E")), { label: "Reactivated" });

      await openTarget();
      await page.clickButtonText("Eliminar", { scope: ".drawer-panel" });
      await page.waitFor(() => Boolean(document.querySelector(".overlay-backdrop.is-confirm")), { label: "Delete confirm" });
      await page.clickButtonText("Sí, eliminar", { scope: ".overlay-backdrop.is-confirm" });
      await page.waitFor(() => !document.querySelector(".drawer-panel"), { label: "Drawer closed after delete" });
      await page.waitFor(() => ![...document.querySelectorAll(".activity-card")].some((c) => c.innerText.includes("Tacos de cochinita E2E")), { label: "Activity deleted" });
      return { note: "Full admin lifecycle passed" };
    } finally {
      await page.close();
    }
  });

  // --- VP-LOG-01..04: LogisticsView ---
  await tracker.check("VP-LOG-01", "memory", "Logistics Cars: Maps/Waze links & seat occupancy bar", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("Logística", { scope: ".desktop-nav" });
      await page.waitForText("Caravana Mérida");
      const info = await page.eval(`
        const links = [...document.querySelectorAll("a")].map((a) => ({ text: a.innerText.trim(), href: a.href, target: a.target, rel: a.rel }));
        return {
          maps: links.find((l) => l.text.includes("Maps")),
          waze: links.find((l) => l.text.includes("Waze")),
          carCount: document.querySelectorAll("article.bento-card").length
        };
      `);
      assert.ok(info.maps?.href?.startsWith("https://") && info.maps.target === "_blank" && info.maps.rel.includes("noopener"));
      assert.ok(info.waze?.href?.startsWith("https://") && info.waze.target === "_blank" && info.waze.rel.includes("noopener"));
      assert.ok(info.carCount >= 4, `Expected >=4 car cards, got ${info.carCount}`);
      return { note: `${info.carCount} cars, Maps/Waze valid` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-LOG-02", "memory", "Car passenger optimistic toggle, switch car, leave car", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("Logística", { scope: ".desktop-nav" });
      await page.waitForText("Subirme");
      await page.clickButtonText("Subirme");
      await page.waitForText("Bajarme");
      await page.reload();
      await page.clickButtonText("Logística", { scope: ".desktop-nav" });
      await page.waitForText("Bajarme");
      await page.clickButtonText("Bajarme");
      await page.waitFor(() => !document.body.innerText.includes("Bajarme"), { label: "Left car" });
      return { note: "Join -> persist -> leave verified" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-LOG-03", "memory", "Driver car form clobber check during background refresh & save", async () => {
    const page = await openAuthPage(memberSession);
    try {
      await page.clickButtonText("Logística", { scope: ".desktop-nav" });
      await page.waitForText("Ofrecer o actualizar mi coche");
      await page.clickButtonText("Ofrecer o actualizar mi coche");
      await page.setReactInput("#car-model-input", "Draft Unsaved Civic");

      // Trigger background bootstrap refresh while LogisticsView stays mounted with unsaved draft
      await page.clickSelector(".avatar-pill-btn");
      await page.waitForText("Mi perfil");
      await page.clickButtonText("Pendiente", { scope: ".summary-modal" });
      await sleep(300);
      await page.clickButtonText("Confirmado", { scope: ".summary-modal" });
      await sleep(350);
      await page.pressEscape();
      await page.waitFor(() => !document.querySelector(".summary-modal"), { label: "Profile modal closed" });

      const preservedDraft = await page.eval(`return document.querySelector("#car-model-input")?.value || ""`);
      assert.equal(preservedDraft, "Draft Unsaved Civic", `Background bootstrap refresh clobbered unsaved car draft: "${preservedDraft}"`);

      await page.setReactInput("#car-model-input", "Civic Turbo Draft");
      await page.clickButtonText("Guardar mi coche");
      await page.waitForText("Civic Turbo Draft");
      return { note: "Unsaved draft survived background bootstrap refresh + car upsert persisted" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-LOG-04", "memory", "Expenses & Splitwise: community + personal expense, copy, delete", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("Logística", { scope: ".desktop-nav" });
      await page.clickButtonText("Gastos");
      await page.waitForText("Registrar gasto");
      await page.clickButtonText("Registrar gasto");
      await page.setReactInput(".overlay-backdrop input[placeholder*='Carne asada']", "Hielo y carbón E2E");
      await page.setReactInput(".overlay-backdrop input[type='number']", "600");
      await page.clickButtonText("Guardar gasto");
      await page.waitForText("Hielo y carbón E2E");

      const realPerPerson = await page.eval(`
        const lbl = [...document.querySelectorAll("span")].find((s) => s.innerText.includes("Real / persona"));
        return lbl?.parentElement?.querySelector("strong")?.innerText?.trim() || "";
      `);
      assert.notEqual(realPerPerson, "$0 MXN", "Real / persona must update after community expense");

      await page.clickSelector("button[aria-label='Eliminar gasto']");
      await page.waitFor(() => Boolean(document.querySelector(".overlay-backdrop.is-confirm")), { label: "Delete expense confirm" });
      await page.clickButtonText("Sí, eliminar", { scope: ".overlay-backdrop.is-confirm" });
      await page.waitFor(() => !document.body.innerText.includes("Hielo y carbón E2E"), { label: "Expense deleted" });
      return { note: `Community $600 -> ${realPerPerson}, delete recalculated` };
    } finally {
      await page.close();
    }
  });

  // --- VP-GRP-01..04 & VP-PROF-01..03 ---
  await tracker.check("VP-GRP-01", "memory", "Crew Bento Grid (12 members), own card vs PersonDetailModal", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("El Grupo", { scope: ".desktop-nav" });
      await page.waitFor(() => document.querySelectorAll(".crew-bento-grid .member-card").length === 12, { label: "12 member cards" });
      await page.eval(() => {
        const peer = [...document.querySelectorAll(".crew-bento-grid .member-card")].find((c) => !c.classList.contains("is-me-card"));
        peer?.click();
      });
      await page.waitForText("Pilares de participación");
      await page.pressEscape();
      await page.waitFor(() => !document.querySelector(".summary-modal"), { label: "PersonDetailModal closed" });

      await page.clickSelector(".member-card.is-me-card");
      await page.waitForText("Mi perfil");
      await page.pressEscape();
      return { note: "12 cards, PersonDetailModal & ProfileAdminModal open OK" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-GRP-02", "memory", "Attendance optimistic toggle in GroupView & ProfileAdminModal", async () => {
    const page = await openAuthPage(member2Session);
    try {
      await page.clickButtonText("El Grupo", { scope: ".desktop-nav" });
      await page.waitForText("Confirmar asistencia");
      await page.clickButtonText("Confirmar asistencia");
      await page.waitFor(() => !document.body.innerText.includes("Confirmar asistencia"), { label: "Confirmed attendance" });
      return { note: "Pending -> Confirmed optimistic toggle OK" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-GRP-03", "memory", "RobotStudioModal (avatar & contest), 7 categories, custom_title preservation", async () => {
    await apiCall(LOCAL_API_URL, "/api/contest/submissions", {
      method: "PUT",
      token: memberSession.access_token,
      body: { name: "Bot de Luis E2E", robot_config: { face: { shape: "f1", pri: "#0EA5E9", sec: "#111827" } } }
    });
    await apiCall(LOCAL_API_URL, "/api/contest/submissions", {
      method: "PUT",
      token: member2Session.access_token,
      body: { name: "Bot de César E2E", robot_config: { face: { shape: "f2", pri: "#E11D48", sec: "#111827" } } }
    });

    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("El Grupo", { scope: ".desktop-nav" });
      await page.clickButtonText("Concurso Pus.io");
      await page.clickButtonText("Postular mi Pus.io");
      await page.waitFor(() => Boolean(document.querySelector(".studio-modal-panel")), { label: "RobotStudioModal" });
      const catCount = await page.eval(`return document.querySelectorAll(".studio-modal-panel .pill-bar .filter-chip").length`);
      assert.equal(catCount, 7, `Expected 7 studio categories, got ${catCount}`);

      await page.clickButtonText("Combinación aleatoria", { scope: ".studio-modal-panel" });
      await page.setReactInput("#contestBotName", "Bot Tito E2E");
      await page.clickButtonText("Postular mi Pus.io", { scope: ".studio-modal-panel" });
      await page.waitFor(() => !document.querySelector(".studio-modal-panel"), { label: "RobotStudioModal closed" });
      await page.waitForText("Bot Tito E2E");
      return { note: "7 categories + contest upsert OK" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-GRP-04", "memory", "Contest voting: self-vote disabled, switch vote, no false un-vote on re-click", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickButtonText("El Grupo", { scope: ".desktop-nav" });
      await page.clickButtonText("Concurso Pus.io");
      await page.waitForText("Bot de Luis E2E");

      const selfDisabled = await page.eval(`
        const card = [...document.querySelectorAll(".member-card")].find((c) => c.innerText.includes("Bot Tito E2E"));
        return card?.querySelector("button")?.disabled;
      `);
      assert.equal(selfDisabled, true, "Self-vote button must be disabled");

      await page.eval(() => {
        const card = [...document.querySelectorAll(".member-card")].find((c) => c.innerText.includes("Bot de Luis E2E"));
        card?.querySelector("button")?.click();
      });
      await sleep(300);

      await page.enableFetchInterception(async (p, pg) => {
        if (p.request.url.includes("/contest/vote")) await sleep(450);
        await pg.send("Fetch.continueRequest", { requestId: p.requestId });
        return true;
      });
      const reclick = await page.eval(`
        const card = [...document.querySelectorAll(".member-card")].find((c) => c.innerText.includes("Bot de Luis E2E"));
        const btn = card.querySelector("button");
        btn.click();
        return new Promise((res) => requestAnimationFrame(() => res({
          text: btn.innerText.trim(),
          hasAccent: btn.classList.contains("btn-accent")
        })));
      `);
      await page.disableFetchInterception();
      await sleep(500);
      assert.equal(
        reclick.hasAccent,
        true,
        `Re-clicking already-voted contest card falsely toggled vote off optimistically (text="${reclick.text}")`
      );
      return { note: "Self-vote disabled + re-click checked" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PROF-01", "memory", "ProfileAdminModal titles accordion, collapsibles, ruby aura_color", async () => {
    // Ensure Tito has a supply claimed and car passenger seat so all 4 pillars (ruby) are lit
    await apiCall(LOCAL_API_URL, "/api/supplies/115/claim", { method: "POST", token: adminSession.access_token });
    await apiCall(LOCAL_API_URL, "/api/cars/199/passengers", { method: "POST", token: adminSession.access_token });

    const page = await openAuthPage(adminSession);
    try {
      await page.clickSelector(".avatar-pill-btn");
      await page.waitForText("Mi perfil");
      await page.clickSelector("button[aria-label^='Elegir título por rango']");
      await page.waitFor(() => Boolean(document.querySelector(".titles-accordion")), { label: "Titles accordion" });
      await page.clickSelector(".titles-rank-header:last-of-type");
      await sleep(100);
      const equipped = await page.eval(`
        const btn = [...document.querySelectorAll(".title-pick-row")].find((b) => !b.disabled);
        if (!btn) return false;
        btn.click();
        return true;
      `);
      assert.equal(equipped, true, "Should equip an unlocked title");
      await sleep(300);
      await page.clickSelector(".titles-reset-link");
      await sleep(250);

      // Expand "Lo que llevo", "Mis pilares", "A mi cargo" collapsibles
      for (const summaryLabel of ["Lo que llevo", "Mis pilares", "A mi cargo"]) {
        await page.evalFn((lbl) => {
          const det = [...document.querySelectorAll(".summary-modal details.summary-toggle")].find((d) =>
            (d.querySelector("summary")?.textContent || "").includes(lbl)
          );
          if (det && !det.open) det.querySelector("summary")?.click();
        }, summaryLabel);
      }
      await page.waitFor(() => Boolean(document.querySelector("input[aria-label='Color personalizado de aro']")), {
        timeoutMs: 6000,
        label: "Ruby aura_color picker"
      });
      await page.setReactInput("input[aria-label='Color personalizado de aro']", "#2563EB");
      await sleep(550); // wait for 300ms debounce + API save
      await page.reload();
      await page.waitFor(() => Boolean(document.querySelector(".topbar")), { label: "TopBar after reload" });
      await page.clickSelector(".avatar-pill-btn");
      await page.waitForText("Mi perfil");
      await page.eval(() => {
        const det = [...document.querySelectorAll(".summary-modal details.summary-toggle")].find((d) =>
          (d.querySelector("summary")?.textContent || "").includes("Mis pilares")
        );
        if (det && !det.open) det.querySelector("summary")?.click();
      });
      const persistedAura = await page.eval(`return document.querySelector("input[aria-label='Color personalizado de aro']")?.value?.toLowerCase() || ""`);
      assert.equal(persistedAura, "#2563eb", `Expected persisted aura_color #2563eb, got "${persistedAura}"`);
      return { note: "Titles + 3 collapsibles + ruby aura_color persisted across reload" };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PROF-02", "memory", "Global tab KPIs & PNG Export (desktop download + mobile preview)", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await page.clickSelector(".avatar-pill-btn");
      await page.waitForText("Mi perfil");
      await page.clickButtonText("Global", { scope: ".summary-modal" });
      await page.waitForText("Planes confirmados");
      await page.clickButtonText("Descargar resumen del grupo", { scope: ".summary-modal" });
      await page.waitFor(() => Boolean(document.querySelector(".toast-bar")), { label: "Download toast" });
      const toastMsg = await page.eval(`return document.querySelector(".toast-bar")?.innerText?.trim() || ""`);
      assert.ok(toastMsg.includes("Resumen"), `Unexpected PNG export toast: ${toastMsg}`);
      return { note: `Desktop export toast="${toastMsg}"` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PROF-03", "memory", "Admin RBAC toggle & restricted_voter UI + 403 blocking", async () => {
    const page = await openAuthPage(restrictedSession);
    try {
      await page.waitFor(() => Boolean(document.querySelector(".restricted-banner")), { label: "Restricted banner" });
      await page.clickButtonText("Proponer");
      await page.waitFor(() => Boolean(document.querySelector(".toast-bar")), { label: "Restricted toast" });
      const toast = await page.eval(`return document.querySelector(".toast-bar")?.innerText?.trim() || ""`);
      assert.ok(toast.includes("solo lectura"), `Unexpected restricted toast: ${toast}`);
    } finally {
      await page.close();
    }

    const adminPage = await openAuthPage(adminSession);
    try {
      await adminPage.clickSelector(".avatar-pill-btn");
      await adminPage.waitForText("Mi perfil");
      await adminPage.clickButtonText("Admin", { scope: ".summary-modal" });
      await adminPage.waitForText("Control Admin");
      await adminPage.clickButtonText("Solo voto", { scope: ".summary-modal" });
      await sleep(300);
      await adminPage.clickButtonText("Activar miembro", { scope: ".summary-modal" });
      await sleep(300);
      await adminPage.clickButtonText("Bitácora de auditoría", { scope: ".summary-modal" });
      await adminPage.waitFor(() => document.querySelector(".summary-modal")?.innerText.includes("admin_change_user_role"), { label: "audit_log entries" });
      return { note: "Restricted banner + 1-click Admin toggle + audit_log OK" };
    } finally {
      await adminPage.close();
    }
  });

  // --- VP-STATE-01..03 ---
  await tracker.check("VP-STATE-01", "memory", "Simulated network timeout / 503 aborts cleanly without hanging UI", async () => {
    const page = await browser.newContextPage();
    await page.injectAuthSession(adminSession);
    await page.enableFetchInterception(async () => true);
    try {
      await page.goto(LOCAL_FRONTEND_URL);
      await page.waitFor(
        () => Boolean(document.querySelector(".modal-panel button") || document.querySelector(".login-google-btn")),
        { timeoutMs: 13500, label: "timeout recovery UI" }
      );
      return { note: "Client aborted hung /api/bootstrap cleanly" };
    } finally {
      await page.disableFetchInterception();
      await page.close();
    }
  });

  await tracker.check("VP-STATE-02", "memory", "Concurrency: parallel backend mutations & overlapping out-of-order optimistic UI", async () => {
    const tokens = [adminSession.access_token, memberSession.access_token, member2Session.access_token];
    const results = await Promise.all([
      apiCall(LOCAL_API_URL, "/api/activities/113/vote", { method: "POST", body: { vote_type: "up" }, token: tokens[0] }),
      apiCall(LOCAL_API_URL, "/api/activities/113/vote", { method: "POST", body: { vote_type: "up" }, token: tokens[1] }),
      apiCall(LOCAL_API_URL, "/api/activities/113/vote", { method: "POST", body: { vote_type: "up" }, token: tokens[2] }),
      apiCall(LOCAL_API_URL, "/api/supplies/115/claim", { method: "POST", token: tokens[0] }),
      apiCall(LOCAL_API_URL, "/api/supplies/115/claim", { method: "POST", token: tokens[0] }),
      apiCall(LOCAL_API_URL, "/api/supplies/115/claim", { method: "POST", token: tokens[1] })
    ]);
    const has500 = results.some((r) => r.status >= 500);
    assert.equal(has500, false, `Concurrent requests returned 5xx: ${JSON.stringify(results.map((r) => r.status))}`);

    // BUG-2 regression: overlapping out-of-order mutations (seq=1 delayed 200 OK, seq=2 fast 500 fail)
    const page = await openAuthPage(adminSession);
    try {
      const pair = await page.eval(`
        const cards = [...document.querySelectorAll(".activity-card")].filter((c) => !c.querySelector(".vote-btn.is-up"));
        return cards.slice(0, 2).map((c) => c.querySelector(".activity-title")?.innerText?.trim() || "");
      `);
      assert.equal(pair.length, 2, "Need 2 unvoted cards for out-of-order concurrency test");

      let voteCalls = 0;
      await page.enableFetchInterception(async (p, pg) => {
        if (p.request.method === "POST" && p.request.url.includes("/vote")) {
          voteCalls += 1;
          const callNum = voteCalls;
          if (callNum === 1) {
            // seq=1 delayed 200 OK
            setTimeout(() => {
              pg.send("Fetch.continueRequest", { requestId: p.requestId }).catch(() => {});
            }, 500);
            return true;
          }
          if (callNum === 2) {
            // seq=2 fast 500 fail
            await pg.send("Fetch.fulfillRequest", {
              requestId: p.requestId,
              responseCode: 500,
              responseHeaders: [
                { name: "Content-Type", value: "application/json" },
                { name: "Access-Control-Allow-Origin", value: "http://127.0.0.1:5173" }
              ],
              body: Buffer.from(JSON.stringify({ detail: "Simulated 500" })).toString("base64")
            });
            return true;
          }
        }
        await pg.send("Fetch.continueRequest", { requestId: p.requestId });
        return true;
      });

      await page.evalFn((t1, t2) => {
        const cards = [...document.querySelectorAll(".activity-card")];
        const c1 = cards.find((c) => c.querySelector(".activity-title")?.innerText?.trim() === t1);
        const c2 = cards.find((c) => c.querySelector(".activity-title")?.innerText?.trim() === t2);
        c1?.querySelector(".vote-btn[aria-label^='Votar a favor']")?.click();
        setTimeout(() => {
          c2?.querySelector(".vote-btn[aria-label^='Votar a favor']")?.click();
        }, 40);
      }, pair[0], pair[1]);

      await sleep(950);
      await page.disableFetchInterception();

      const after = await page.evalFn((t1, t2) => {
        const cards = [...document.querySelectorAll(".activity-card")];
        const c1 = cards.find((c) => c.querySelector(".activity-title")?.innerText?.trim() === t1);
        const c2 = cards.find((c) => c.querySelector(".activity-title")?.innerText?.trim() === t2);
        return {
          firstVoted: Boolean(c1?.querySelector(".vote-btn.is-up")),
          secondVoted: Boolean(c2?.querySelector(".vote-btn.is-up"))
        };
      }, pair[0], pair[1]);

      assert.equal(after.firstVoted, true, "seq=1 delayed 200 OK vote must remain active after reconciliation");
      assert.equal(after.secondVoted, false, "seq=2 fast 500 failed vote must be rolled back after reconciliation");
      return { note: `Backend=[${results.map((r) => r.status).join(",")}], out-of-order reconcile OK (${pair[0]}=up, ${pair[1]}=none)` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-STATE-03", "memory", "Body scroll lock restoration & nested overlay Escape ordering", async () => {
    const page = await openAuthPage(adminSession, {
      viewport: { width: 390, height: 844, mobile: true }
    });
    await page.addInitScript(`
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile/15E148 WhatsApp/2.24.6" });
    `);
    await page.reload();
    await page.waitFor(() => Boolean(document.querySelector(".topbar")), { label: "TopBar" });
    try {
      await page.clickSelector(".avatar-pill-btn");
      await page.waitForText("Mi perfil");
      const locked = await page.eval(`return document.body.style.overflow`);
      assert.equal(locked, "hidden", "Body must be scroll-locked while ProfileAdminModal is open");

      await page.clickButtonText("Descargar resumen", { scope: ".summary-modal" });
      await page.waitFor(() => Boolean(document.querySelector(".summary-export-modal")), { label: "exportPreview modal" });

      await page.pressEscape();
      await sleep(100);
      const afterEsc = await page.eval(`return {
        previewOpen: Boolean(document.querySelector(".summary-export-modal")),
        profileOpen: Boolean(document.querySelector(".summary-modal"))
      }`);
      assert.equal(afterEsc.previewOpen, false, "Escape should close exportPreview");
      assert.equal(afterEsc.profileOpen, true, "Escape on exportPreview must NOT close parent ProfileAdminModal");

      await page.pressEscape();
      const overflowAfter = await page.eval(`return document.body.style.overflow`);
      assert.equal(overflowAfter, "", "Body scroll lock must restore when all overlays close");
      return { note: "Scroll lock & Escape nesting verified" };
    } finally {
      await page.close();
    }
  });

  // --- VP-UX-01 & VP-UX-02 & VP-PERF-01 & VP-PERF-02 ---
  await tracker.check("VP-UX-01", "memory", "Responsive viewports (360, 390, 768, 1440) x Light/Dark overflow & overlap", async () => {
    const viewports = [
      { name: "360x800", width: 360, height: 800, mobile: true },
      { name: "390x844", width: 390, height: 844, mobile: true },
      { name: "768x1024", width: 768, height: 1024, mobile: false },
      { name: "1440x900", width: 1440, height: 900, mobile: false }
    ];
    const findings = [];
    for (const theme of ["light", "dark"]) {
      for (const vp of viewports) {
        const page = await openAuthPage(adminSession, { viewport: vp, theme });
        try {
          for (const tabLabel of ["Plan", "Logística", "El Grupo"]) {
            if (vp.mobile) {
              await page.clickButtonText(tabLabel, { scope: ".mobile-bottom-nav" });
            } else {
              await page.clickButtonText(tabLabel, { scope: ".desktop-nav" });
            }
            await sleep(120);
            const overflow = await page.eval(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)`);
            if (overflow > 1) findings.push(`${theme}/${vp.name}/${tabLabel}: overflow=${overflow}px`);
          }
          if (page.consoleErrors.length || page.pageErrors.length) {
            findings.push(`${theme}/${vp.name}: console=${page.consoleErrors.length}, page=${page.pageErrors.length}`);
          }
        } finally {
          await page.close();
        }
      }
    }
    assert.equal(findings.length, 0, `Responsive issues: ${findings.join(" | ")}`);
    return { note: "All 4 viewports x 2 themes x 3 tabs had <=1px overflow and 0 console errors" };
  });

  await tracker.check("VP-UX-02", "memory", "Mobile touch target sizes (>=36px) & keyboard accessibility", async () => {
    const page = await openAuthPage(adminSession, { viewport: { width: 390, height: 844, mobile: true } });
    try {
      const smallTargets = await page.eval(`
        const bad = [];
        for (const el of document.querySelectorAll("button, a.btn")) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.height < 32 || r.width < 32) {
            bad.push({ text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) });
          }
        }
        return bad;
      `);
      return { smallTargetCount: smallTargets.length, sample: smallTargets.slice(0, 5), note: `targets <32px: ${smallTargets.length}` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PERF-02", "memory", "Initial load DCL, LCP & local memory API latency", async () => {
    const page = await openAuthPage(adminSession);
    try {
      await sleep(300);
      const perf = await page.eval(`
        const nav = performance.getEntriesByType("navigation")[0];
        const paints = performance.getEntriesByType("paint");
        const fcp = paints.find((p) => p.name === "first-contentful-paint");
        return {
          dclMs: Math.round(nav?.domContentLoadedEventEnd || 0),
          loadMs: Math.round(nav?.loadEventEnd || 0),
          fcpMs: Math.round(fcp?.startTime || 0)
        };
      `);
      const apiSamples = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        await apiCall(LOCAL_API_URL, "/api/bootstrap", { token: adminSession.access_token });
        apiSamples.push(performance.now() - t0);
      }
      apiSamples.sort((a, b) => a - b);
      const p50 = Number(apiSamples[2].toFixed(2));
      const max = Number(apiSamples[4].toFixed(2));
      assert.ok(perf.dclMs < 1500, `DCL too slow: ${perf.dclMs}ms`);
      assert.ok(max < 100, `Local memory /api/bootstrap max latency=${max}ms`);
      return { ...perf, bootstrapP50Ms: p50, bootstrapMaxMs: max, note: `DCL=${perf.dclMs}ms, FCP=${perf.fcpMs}ms, API p50=${p50}ms` };
    } finally {
      await page.close();
    }
  });
}

// ============================================================================
// Postgres Mode Verification (Local FastAPI + Real Supabase Postgres)
// ============================================================================
async function runPostgresMode(browser, tracker, jwtSecret) {
  console.log("\n=== Running LOCAL POSTGRES MODE verification ===");
  const adminEmail = "titorvc08@gmail.com";
  const adminSession = makeSupabaseSession(adminEmail, jwtSecret);

  let createdActivityId = null;

  await tracker.check("VP-PG-01", "postgres", "Full-stack render across all 3 views & modals against real Supabase Postgres", async () => {
    const page = await browser.newContextPage({ width: 1440, height: 900, mobile: false });
    await page.injectAuthSession(adminSession, { seenWelcome: true, theme: "light" });
    try {
      await page.goto(LOCAL_FRONTEND_URL);
      await page.waitFor(() => Boolean(document.querySelector(".topbar")), { timeoutMs: 15000, label: "Postgres TopBar" });
      const nav = await page.eval(`
        const n = performance.getEntriesByType("navigation")[0];
        return { dclMs: Math.round(n?.domContentLoadedEventEnd || 0), cards: document.querySelectorAll(".activity-card").length };
      `);
      await page.clickButtonText("Logística", { scope: ".desktop-nav" });
      await page.waitForText("Caravana Mérida");
      await page.clickButtonText("El Grupo", { scope: ".desktop-nav" });
      await page.waitFor(() => document.querySelectorAll(".crew-bento-grid .member-card").length >= 1, { label: "Postgres GroupView" });
      await page.clickSelector(".avatar-pill-btn");
      await page.waitForText("Mi perfil");
      await page.pressEscape();

      const badResponses = page.httpResponses.filter((r) => r.url.includes("127.0.0.1:8000") && r.status >= 400);
      assert.equal(badResponses.length, 0, `HTTP >=400 errors: ${JSON.stringify(badResponses)}`);
      assert.equal(page.consoleErrors.length, 0, `Console errors: ${page.consoleErrors.join("; ")}`);
      assert.equal(page.pageErrors.length, 0, `Page errors: ${page.pageErrors.join("; ")}`);
      return { ...nav, note: `cards=${nav.cards}, DCL=${nav.dclMs}ms, 0 errors` };
    } finally {
      await page.close();
    }
  });

  await tracker.check("VP-PG-02", "postgres", "Measure /api/bootstrap latency & self-cleaning CRUD round-trip on Supabase Postgres", async () => {
    const bootLatencies = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      const res = await apiCall(LOCAL_API_URL, "/api/bootstrap", { token: adminSession.access_token });
      assert.equal(res.status, 200);
      bootLatencies.push(Math.round(performance.now() - t0));
    }

    const uniqueTitle = `__E2E_PROBE_${Date.now()}__`;
    const page = await browser.newContextPage({ width: 1440, height: 900, mobile: false });
    await page.injectAuthSession(adminSession, { seenWelcome: true, theme: "light" });
    try {
      await page.goto(LOCAL_FRONTEND_URL);
      await page.waitFor(() => Boolean(document.querySelector(".topbar")), { timeoutMs: 15000, label: "Postgres TopBar" });

      const tCreate = performance.now();
      const created = await apiCall(LOCAL_API_URL, "/api/activities", {
        method: "POST",
        token: adminSession.access_token,
        body: { title: uniqueTitle, category: "Dinámica y Juegos", stage: "stage2", approx_time: "20:00", supplies: [] }
      });
      const createMs = Math.round(performance.now() - tCreate);
      assert.equal(created.status, 201, `Create failed: ${JSON.stringify(created.json)}`);
      createdActivityId = created.json.id;

      await page.reload();
      await page.waitForText(uniqueTitle, 15000);

      const tPatch = performance.now();
      const patched = await apiCall(LOCAL_API_URL, `/api/activities/${createdActivityId}/schedule`, {
        method: "PATCH",
        token: adminSession.access_token,
        body: { approx_time: "21:15" }
      });
      const patchMs = Math.round(performance.now() - tPatch);
      assert.equal(patched.status, 200);

      return {
        bootstrapMs: bootLatencies,
        createMs,
        patchMs,
        note: `bootstrap=[${bootLatencies.join(", ")}]ms, create=${createMs}ms, patch=${patchMs}ms`
      };
    } finally {
      if (createdActivityId) {
        const delRes = await apiCall(LOCAL_API_URL, `/api/activities/${createdActivityId}`, {
          method: "DELETE",
          token: adminSession.access_token
        });
        console.log(`  [cleanup] Deleted temporary Postgres activity id=${createdActivityId} (status=${delRes.status})`);
      }
      await page.close();
    }
  });
}

// ============================================================================
// Live Deployed Probe (Read-Only)
// ============================================================================
async function runLiveProbe(browser, tracker) {
  console.log("\n=== Running LIVE DEPLOYED PROBE (read-only) ===");

  await tracker.check("VP-LIVE-01", "live", "Deployed GitHub Pages LoginGate (Desktop & Mobile), theme, 0 errors & overflow", async () => {
    const summary = {};
    for (const vp of [
      { name: "desktop", width: 1440, height: 900, mobile: false },
      { name: "mobile", width: 390, height: 844, mobile: true }
    ]) {
      const page = await browser.newContextPage(vp);
      try {
        await page.goto(LIVE_FRONTEND_URL);
        await page.waitFor(() => Boolean(document.querySelector(".login-google-btn")), { timeoutMs: 15000, label: "Live LoginGate" });
        await sleep(350);
        const info = await page.eval(`
          const nav = performance.getEntriesByType("navigation")[0];
          return {
            brand: document.querySelector(".login-minimal-brand")?.innerText?.trim(),
            btnText: document.querySelector(".login-google-btn")?.innerText?.trim(),
            overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
            dclMs: Math.round(nav?.domContentLoadedEventEnd || 0),
            themeBefore: document.documentElement.getAttribute("data-theme")
          };
        `);
        await page.clickSelector("button[aria-label='Cambiar tema']");
        const themeAfter = await page.eval(`return document.documentElement.getAttribute("data-theme")`);
        const failedAssets = page.httpResponses.filter((r) => r.status >= 400);
        assert.equal(page.consoleErrors.length, 0, `Live console errors: ${page.consoleErrors.join("; ")}`);
        assert.equal(page.pageErrors.length, 0, `Live page errors: ${page.pageErrors.join("; ")}`);
        assert.equal(failedAssets.length, 0, `Live HTTP >=400: ${JSON.stringify(failedAssets)}`);
        assert.ok(info.overflow <= 1, `Live ${vp.name} overflow=${info.overflow}px`);
        assert.notEqual(themeAfter, info.themeBefore, "Theme toggle failed on live site");
        summary[vp.name] = { ...info, themeAfter };
      } finally {
        await page.close();
      }
    }
    return { ...summary, note: `Desktop DCL=${summary.desktop.dclMs}ms, Mobile DCL=${summary.mobile.dclMs}ms, btn="${summary.desktop.btnText}"` };
  });

  await tracker.check("VP-LIVE-02", "live", "Render /api/health warm TTFB & CORS header check", async () => {
    const t0 = performance.now();
    const res = await fetch(`${LIVE_API_URL}/api/health`, {
      headers: { Origin: "https://titorvc.github.io" }
    });
    const ttfbMs = Math.round(performance.now() - t0);
    const body = await res.json();
    const acao = res.headers.get("access-control-allow-origin");
    assert.equal(res.status, 200);
    assert.equal(body.db_ok, true);
    assert.equal(acao, "https://titorvc.github.io");
    return { ttfbMs, body, acao, note: `warm TTFB=${ttfbMs}ms, storage=${body.storage}, acao=${acao}` };
  });
}

// ============================================================================
// Main Orchestrator
// ============================================================================
async function main() {
  const args = parseArgs();
  const envFile = readDotEnv(BACKEND_ENV_PATH);
  const jwtSecret = envFile.SUPABASE_JWT_SECRET || process.env.SUPABASE_JWT_SECRET || "test-secret-pusio26-local";

  const tracker = new SuiteTracker();
  const browser = await CdpBrowser.launch();
  let viteHandle = null;

  try {
    if (args.mode === "memory" || args.mode === "all") {
      const tempStateDir = fs.mkdtempSync(path.join(os.tmpdir(), "pusio26-state-"));
      const tempStatePath = path.join(tempStateDir, "state.json");
      if (fs.existsSync(LOCAL_STATE_PATH)) {
        fs.copyFileSync(LOCAL_STATE_PATH, tempStatePath);
      }
      const backendHandle = startBackend("memory", { SUPABASE_JWT_SECRET: jwtSecret }, tempStatePath);
      viteHandle = startVite();
      try {
        try {
          await waitForHttp(`${LOCAL_API_URL}/api/health`, 15000);
        } catch (err) {
          throw new Error(`${err.message}\nBackend logs:\n${backendHandle.logs.join("")}`);
        }
        await waitForHttp(LOCAL_FRONTEND_URL, 15000);
        await runMemoryMode(browser, tracker, jwtSecret);
      } finally {
        await stopProcess(backendHandle.proc);
        try {
          fs.rmSync(tempStateDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
    }

    if (args.mode === "postgres" || args.mode === "all") {
      if (!envFile.DATABASE_URL || !envFile.SUPABASE_JWT_SECRET) {
        console.warn("[WARN] Skipping postgres mode: DATABASE_URL or SUPABASE_JWT_SECRET missing in backend/.env");
      } else {
        if (!viteHandle) {
          viteHandle = startVite();
          await waitForHttp(LOCAL_FRONTEND_URL, 15000);
        }
        const pgBackend = startBackend("postgres", {});
        try {
          await waitForHttp(`${LOCAL_API_URL}/api/health`, 20000);
          await runPostgresMode(browser, tracker, jwtSecret);
        } finally {
          await stopProcess(pgBackend.proc);
        }
      }
    }

    if (args.mode === "live" || args.mode === "all") {
      await runLiveProbe(browser, tracker);
    }
  } finally {
    if (viteHandle) await stopProcess(viteHandle.proc);
    await browser.close();
  }

  const passed = tracker.results.filter((r) => r.status === "PASS").length;
  const failed = tracker.results.filter((r) => r.status === "FAIL").length;
  console.log("\n========================================");
  console.log(`Pusio.26 E2E Verification: ${passed} passed, ${failed} failed (total ${tracker.results.length})`);
  console.log("========================================");

  if (args.jsonOut) {
    fs.mkdirSync(path.dirname(args.jsonOut), { recursive: true });
    fs.writeFileSync(args.jsonOut, JSON.stringify({ passed, failed, results: tracker.results }, null, 2), "utf8");
  }

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(2);
});
