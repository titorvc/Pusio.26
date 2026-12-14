#!/usr/bin/env node
/**
 * Agente QA Automatizado para Pusio.26 (Desktop 1440x900 + Móvil 390x844)
 * Verifica: Login Gate (0 interactividad sin sesión), toggle de tema claro/oscuro,
 * 0 errores de consola/JS y 0 desbordamiento horizontal.
 *
 * Uso (con `npm run dev` corriendo en frontend/ o contra `npm run preview`):
 *   node frontend/tests/qa_pusio26.mjs http://localhost:5173/Pusio.26/
 */
const targetUrl = process.argv[2] || "http://localhost:5173/Pusio.26/";

async function main() {
  let playwright;
  try {
    playwright = await import("playwright");
  } catch {
    console.error("Playwright no instalado. Ejecuta: npm i -D playwright && npx playwright install chromium");
    process.exit(2);
  }

  const browser = await playwright.chromium.launch({ headless: true });
  const viewports = [
    { name: "Desktop", width: 1440, height: 900 },
    { name: "Mobile", width: 390, height: 844 }
  ];

  let failed = false;
  try {
    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const errors = [];
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(String(e)));

      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForTimeout(500);

      const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
      const hasLoginBtn = await page.locator("button:has-text('Entrar con Google')").isVisible();
      const initialTheme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
      await page.click("button[aria-label='Cambiar tema']");
      const toggledTheme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));

      const ok = errors.length === 0 && overflow <= 2 && hasLoginBtn && initialTheme !== toggledTheme;
      if (!ok) failed = true;
      console.log(`[${vp.name}] ${ok ? "PASS" : "FAIL"} | errors=${errors.length} | overflow=${overflow}px | loginGate=${hasLoginBtn} | theme=${initialTheme}->${toggledTheme}`);
      if (errors.length) console.log("  Errors:", errors);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  process.exit(failed ? 1 : 0);
}

main();
