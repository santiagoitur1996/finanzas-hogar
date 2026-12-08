/**
 * H6 · Producción: manifest PWA, íconos, encabezados de seguridad (CSP), service worker con página sin conexión
 * (sin caché de datos financieros), ruta de confirmación de correo y ausencia de errores de CSP en la consola.
 */
import assert from "node:assert/strict";
import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const run = Date.now();

// 1. Manifest e íconos (públicos, sin sesión).
const manifest = await (await fetch(`${BASE}/manifest.webmanifest`)).json();
assert.equal(manifest.short_name, "Brújula");
assert.equal(manifest.start_url, "/inicio");
assert.equal(manifest.display, "standalone");
for (const icon of manifest.icons) {
  const r = await fetch(`${BASE}${icon.src}`, { redirect: "manual" });
  assert.equal(r.status, 200, icon.src);
  assert.equal(r.headers.get("content-type"), "image/png");
}
assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));

// 2. Encabezados de seguridad.
const login = await fetch(`${BASE}/login`);
const csp = login.headers.get("content-security-policy") ?? "";
assert.match(csp, /frame-ancestors 'none'/);
assert.match(csp, /object-src 'none'/);
assert.doesNotMatch(csp, /unsafe-eval/, "unsafe-eval solo en desarrollo");
assert.equal(login.headers.get("x-frame-options"), "DENY");
assert.equal(login.headers.get("x-content-type-options"), "nosniff");
assert.ok(login.headers.get("strict-transport-security"));
assert.equal(login.headers.get("x-powered-by"), null);

// 3. Ruta de confirmación: enlace inválido → /login con aviso (nunca un 500).
const bad = await fetch(`${BASE}/auth/confirmar?token_hash=nope&type=signup`, { redirect: "manual" });
assert.equal(bad.status, 307);
assert.match(bad.headers.get("location"), /\/login\?aviso=confirmacion$/);
const evil = await fetch(`${BASE}/auth/confirmar?code=x&next=//evil.example`, { redirect: "manual" });
assert.doesNotMatch(evil.headers.get("location"), /evil/);

// 4. Navegador: sin violaciones de CSP, SW activo, página sin conexión.
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const cspErrors = [];
page.on("console", (m) => {
  if (m.type() === "error" && /Content Security Policy|Refused to/i.test(m.text())) cspErrors.push(m.text());
});
await page.goto(`${BASE}/login`);
await page.goto(`${BASE}/registro`);
await page.fill("#email", `h6.${run}@test.local`);
await page.fill("#password", "contrasena-segura-123");
await page.click("button[type=submit]");
await page.waitForURL(/bienvenida/);
await page.fill("#displayName", "Ana");
await page.fill("#householdName", "Casa H6");
await page.click("button[type=submit]");
await page.waitForURL(/primeros-pasos/);
// Las pantallas de captura se pueden cerrar (la PWA no tiene botón "atrás").
for (const [from, to] of [
  ["/movimientos/nuevo", "/movimientos"],
  ["/cuentas/nueva", "/cuentas"],
  ["/metas/nueva", "/metas"],
  ["/movimientos/recurrentes/nueva", "/movimientos/recurrentes"],
]) {
  await page.goto(`${BASE}${from}`);
  await page.getByRole("link", { name: "Cerrar" }).click();
  await page.waitForURL((u) => u.pathname === to);
}
if (process.env.E2E_SHOTS) {
  await page.setViewportSize({ width: 768, height: 700 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${BASE}/movimientos/nuevo`);
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/h6-cerrar.png` });
  await page.setViewportSize({ width: 390, height: 844 });
}
await page.goto(`${BASE}/inicio`);
await page.evaluate(() => navigator.serviceWorker.ready);
const cached = await page.evaluate(async () => {
  const out = [];
  for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
  return out.sort();
});
assert.deepEqual(cached, ["/offline.html"], "el SW no debe guardar datos financieros");
await page.reload(); // ahora controlado por el SW
await ctx.setOffline(true);
await page.goto(`${BASE}/movimientos`).catch(() => {});
await page.getByRole("heading", { name: "Sin conexión" }).waitFor();
await ctx.setOffline(false);
if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/h6-offline.png` });
assert.deepEqual(cspErrors, [], cspErrors.join("\n"));
await browser.close();
console.log("H6 OK");
