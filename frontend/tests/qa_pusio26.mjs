#!/usr/bin/env node
/**
 * Agente QA Automatizado para Pusio.26 (Desktop 1440x900 + Móvil 390x844)
 * Usa Node 22 + chrome-headless-shell vía CDP WebSocket (cero dependencia playwright).
 * Verifica: Login Gate (0 interactividad sin sesión), botón 'Entrar con Google',
 * toggle de tema claro/oscuro, 0 errores de consola/JS/red y 0 desbordamiento horizontal.
 *
 * Uso:
 *   node frontend/tests/qa_pusio26.mjs http://127.0.0.1:5173/Pusio.26/
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const targetUrl = process.argv[2] || "http://127.0.0.1:5173/Pusio.26/";
const CHROME_BIN =
  process.env.CHROME_BIN ||
  "/home/titorvc/.cache/puppeteer/chrome-headless-shell/linux-154.0.8037.57/chrome-headless-shell-linux64/chrome-headless-shell";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchChrome() {
  if (!fs.existsSync(CHROME_BIN)) {
    throw new Error(`chrome-headless-shell no encontrado en ${CHROME_BIN}`);
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pusio26-qa-"));
  const proc = spawn(
    CHROME_BIN,
    [
      "--remote-debugging-port=0",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(() => reject(new Error(`Timeout al iniciar Chrome: ${stderr}`)), 10000);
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
      reject(new Error(`Chrome salió prematuramente (${code}): ${stderr}`));
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", (e) => reject(new Error(`CDP WS error: ${e.message || e}`)), { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(timer);
      if (msg.error) reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
      else resolve(msg.result);
    } else if (msg.method) {
      const key = `${msg.sessionId || "browser"}:${msg.method}`;
      for (const fn of listeners.get(key) || []) fn(msg.params);
    }
  });

  const send = (method, params = {}, sessionId = undefined, timeoutMs = 15000) => {
    const id = nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout en ${method}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify(payload));
    });
  };

  const on = (sessionId, method, fn) => {
    const key = `${sessionId || "browser"}:${method}`;
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(fn);
    return () => listeners.get(key)?.delete(fn);
  };

  const close = async () => {
    try {
      ws.close();
    } catch {
      // ignore
    }
    if (proc.exitCode === null) {
      proc.kill("SIGTERM");
      await Promise.race([
        new Promise((res) => proc.once("exit", res)),
        sleep(2500).then(() => {
          if (proc.exitCode === null) proc.kill("SIGKILL");
        })
      ]);
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  return { send, on, close };
}

async function main() {
  const browser = await launchChrome();
  const viewports = [
    { name: "Desktop", width: 1440, height: 900, mobile: false },
    { name: "Mobile", width: 390, height: 844, mobile: true }
  ];

  let failed = false;
  try {
    for (const vp of viewports) {
      const { browserContextId } = await browser.send("Target.createBrowserContext", { disposeOnDetach: true });
      const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
      const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });

      const consoleErrors = [];
      const pageErrors = [];
      const netErrors = [];
      const reqUrls = new Map();
      const isLocalTarget = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\b/i.test(targetUrl);

      const unsubs = [
        browser.on(sessionId, "Runtime.consoleAPICalled", (p) => {
          if (p.type === "error") {
            consoleErrors.push((p.args || []).map((a) => a.value ?? a.description ?? JSON.stringify(a)).join(" "));
          }
        }),
        browser.on(sessionId, "Runtime.exceptionThrown", (p) => {
          pageErrors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || "Uncaught error");
        }),
        browser.on(sessionId, "Network.requestWillBeSent", (p) => {
          reqUrls.set(p.requestId, p.request.url);
        }),
        browser.on(sessionId, "Network.responseReceived", (p) => {
          if (p.response.status >= 400) netErrors.push(`${p.response.status} ${p.response.url}`);
        }),
        browser.on(sessionId, "Network.loadingFailed", (p) => {
          if (p.canceled) return;
          const url = reqUrls.get(p.requestId) || "";
          if (isLocalTarget && p.errorText === "net::ERR_INTERNET_DISCONNECTED" && /fonts\.(googleapis|gstatic)\.com/i.test(url)) {
            return;
          }
          netErrors.push(`NET_FAIL ${p.errorText} ${url}`.trim());
        })
      ];

      try {
        await browser.send("Page.enable", {}, sessionId);
        await browser.send("Runtime.enable", {}, sessionId);
        await browser.send("Network.enable", {}, sessionId);
        await browser.send(
          "Emulation.setDeviceMetricsOverride",
          {
            width: vp.width,
            height: vp.height,
            deviceScaleFactor: vp.mobile ? 2 : 1,
            mobile: vp.mobile,
            screenWidth: vp.width,
            screenHeight: vp.height
          },
          sessionId
        );

        const loaded = new Promise((resolve) => {
          const off = browser.on(sessionId, "Page.loadEventFired", () => {
            off();
            resolve();
          });
          setTimeout(() => {
            off();
            resolve();
          }, 15000);
        });
        await browser.send("Page.navigate", { url: targetUrl }, sessionId);
        await loaded;

        // Wait for LoginGate button
        let hasLoginBtn = false;
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          const res = await browser.send(
            "Runtime.evaluate",
            {
              expression: `(() => {
                const btn = document.querySelector(".login-google-btn");
                return Boolean(btn && btn.innerText.includes("Entrar con Google"));
              })()`,
              returnByValue: true
            },
            sessionId
          );
          if (res.result?.value) {
            hasLoginBtn = true;
            break;
          }
          await sleep(100);
        }

        await sleep(300);
        const evalRes = await browser.send(
          "Runtime.evaluate",
          {
            expression: `(() => {
              const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
              const initialTheme = document.documentElement.getAttribute("data-theme");
              const themeBtn = document.querySelector("button[aria-label='Cambiar tema']");
              if (themeBtn) themeBtn.click();
              const toggledTheme = document.documentElement.getAttribute("data-theme");
              const hasTopbar = Boolean(document.querySelector(".topbar"));
              return { overflow, initialTheme, toggledTheme, hasTopbar };
            })()`,
            returnByValue: true
          },
          sessionId
        );

        const { overflow, initialTheme, toggledTheme, hasTopbar } = evalRes.result?.value || {};
        const totalErrors = consoleErrors.length + pageErrors.length + netErrors.length;
        const ok =
          totalErrors === 0 &&
          overflow === 0 &&
          hasLoginBtn &&
          !hasTopbar &&
          Boolean(initialTheme) &&
          initialTheme !== toggledTheme;

        if (!ok) failed = true;
        console.log(
          `[${vp.name}] ${ok ? "PASS" : "FAIL"} | errors=${totalErrors} | overflow=${overflow}px | loginGate=${hasLoginBtn} | theme=${initialTheme}->${toggledTheme}`
        );
        if (totalErrors > 0) {
          console.log("  ConsoleErrors:", consoleErrors);
          console.log("  PageErrors:", pageErrors);
          console.log("  NetErrors:", netErrors);
        }
      } finally {
        for (const u of unsubs) u();
        await browser.send("Target.closeTarget", { targetId }).catch(() => {});
        await browser.send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
      }
    }
  } finally {
    await browser.close();
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(2);
});
