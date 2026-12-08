/**
 * Auditoría de accesibilidad (axe-core, WCAG 2.1 A/AA) de todas las pantallas, en modo claro y oscuro,
 * en móvil. Crea un hogar con cuentas, tarjeta, ingreso fijo y meta para que las pantallas tengan contenido.
 * Falla si hay violaciones de impacto "serious" o "critical"; lista también las "moderate".
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const run = Date.now();
const mx = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (n) => iso(new Date(mx.getFullYear(), mx.getMonth(), mx.getDate() + n));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const a = await ctx.newPage();

async function audit(page, label) {
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(() =>
    axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }, resultTypes: ["violations"] }),
  );
  return result.violations.map((v) => ({ label, id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ") + " :: " + (n.failureSummary ?? "").split("\n")[1]?.trim()) }));
}

const findings = [];
for (const scheme of ["light", "dark"]) {
  await a.emulateMedia({ colorScheme: scheme });
  for (const path of ["/login", "/registro"]) {
    await a.goto(`${BASE}${path}`);
    findings.push(...(await audit(a, `${scheme} ${path}`)));
  }
}

await a.goto(`${BASE}/registro`);
await a.fill("#email", `a11y.${run}@test.local`);
await a.fill("#password", "contrasena-segura-123");
await a.click("button[type=submit]");
await a.waitForURL(/bienvenida/);
await a.fill("#displayName", "Ana");
await a.fill("#householdName", "Casa A11y");
await a.click("button[type=submit]");
await a.waitForURL(/primeros-pasos/);

async function account(type, name, balance, re) {
  await a.goto(`${BASE}/cuentas/nueva`);
  await a.selectOption("#type", type);
  await a.fill("#name", name);
  await a.fill("#openingBalance", balance);
  await a.fill("#openingDate", plus(-30));
  await a.getByRole("button", { name: "Guardar cuenta" }).click();
  await a.waitForURL(re);
}
await account("checking", "Nómina", "40000", /\/cuentas\/[0-9a-f-]{36}$/);
await account("credit_card", "Oro", "5000", /\/tarjetas\/[0-9a-f-]{36}$/);
const cardUrl = a.url();
await a.goto(`${BASE}/movimientos/recurrentes/nueva`);
await a.fill("#description", "Nómina");
await a.fill("#amount", "20000");
await a.selectOption("#accountId", { label: "Nómina" });
await a.selectOption("#frequency", "biweekly");
await a.fill("#startDate", plus(5));
await a.getByRole("button", { name: "Guardar regla" }).click();
await a.waitForURL(/recurrentes$/);
await a.goto(`${BASE}/luna-de-miel`);
await a.getByRole("button", { name: /Crear meta|Guardar/ }).first().click();
await a.waitForLoadState("networkidle");

const pages = [
  "/inicio", "/primeros-pasos", "/movimientos", "/movimientos/nuevo", "/movimientos/recurrentes", "/cuentas", "/cuentas/nueva",
  "/tarjetas", cardUrl.replace(BASE, ""), "/msi", "/msi/simulador", "/metas", "/metas/nueva", "/luna-de-miel", "/calendario",
  "/salud", "/alertas", "/importar", "/ajustes", "/ajustes/categorias", "/mas", "/quincena", "/ingresos-esperados",
];
for (const scheme of ["light", "dark"]) {
  await a.emulateMedia({ colorScheme: scheme });
  for (const path of pages) {
    await a.goto(`${BASE}${path}`);
    await a.waitForLoadState("networkidle");
    findings.push(...(await audit(a, `${scheme} ${path}`)));
    if (process.env.E2E_SHOTS && scheme === "dark" && ["/inicio", "/luna-de-miel", "/salud"].includes(path)) {
      await a.screenshot({ path: `${process.env.E2E_SHOTS}/a11y-dark${path.replaceAll("/", "-")}.png`, fullPage: true });
    }
  }
}
await browser.close();

const byRule = new Map();
for (const f of findings) {
  const r = byRule.get(f.id) ?? { ...f, pages: [] };
  r.pages.push(f.label);
  byRule.set(f.id, r);
}
for (const r of byRule.values()) {
  console.log(`\n[${r.impact}] ${r.id}: ${r.help}\n  páginas: ${r.pages.join(", ")}\n  ${r.nodes.join("\n  ")}`);
}
const blocking = findings.filter((f) => f.impact === "serious" || f.impact === "critical");
if (blocking.length) {
  console.error(`\n${blocking.length} violaciones serias/críticas`);
  process.exit(1);
}
console.log(`\nA11Y OK (${pages.length + 2} pantallas × 2 modos)`);
