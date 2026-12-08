import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS ?? "/tmp";
const run = Date.now();
const ana = `ana.${run}@test.local`;
const beto = `beto.${run}@test.local`;
const pass = "contrasena-segura-123";
const log = (...a) => console.log("✔", ...a);

const browser = await chromium.launch();
const errors = [];
const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
const a = await ctxA.newPage();
a.on("pageerror", (e) => errors.push(e.message));

async function text(page) {
  return (await page.locator("main").innerText()).replace(/ /g, " ");
}
async function expectText(page, ...needles) {
  const t = await text(page);
  for (const n of needles) if (!t.includes(n)) throw new Error(`No aparece "${n}" en ${page.url()}\n---\n${t.slice(0, 1500)}`);
}

// Registro + hogar
await a.goto(`${BASE}/registro`);
await a.fill("#email", ana);
await a.fill("#password", pass);
await a.click("button[type=submit]");
await a.waitForURL(/bienvenida/);
await a.fill("#displayName", "Ana");
await a.fill("#householdName", "Casa H2");
await a.click("button[type=submit]");
await a.waitForURL(/inicio/);
log("hogar creado");

// Cuentas
async function newAccount(type, name, balance, then = "otra", openingDate) {
  await a.goto(`${BASE}/cuentas/nueva`);
  await a.selectOption("#type", type);
  await a.fill("#name", name);
  await a.fill("#openingBalance", balance);
  if (openingDate) await a.fill("#openingDate", openingDate);
  if (then === "otra") {
    await a.getByRole("button", { name: "Guardar y agregar otra" }).click();
    await a.waitForURL(/creada=1/);
  } else {
    await a.getByRole("button", { name: "Guardar cuenta" }).click();
    await a.waitForURL(/\/cuentas\/[0-9a-f-]{36}$/);
  }
}
await newAccount("checking", "BBVA Nómina", "20,000", "otra", "2026-11-01");
await newAccount("credit_card", "Amex", "8000");
await newAccount("investment", "Cetes", "100000", "fin");
await a.goto(`${BASE}/cuentas`);
await expectText(a, "$112,000.00", "$20,000.00", "$8,000.00");
log("patrimonio 112,000 · liquidez 20,000 (Cetes no líquido) · deudas 8,000");

// Captura rápida: gasto con tarjeta
await a.goto(`${BASE}/movimientos/nuevo`);
await a.fill("#amount", "1200");
await a.getByRole("radio", { name: "Restaurantes" }).click();
await a.selectOption("#accountId", { label: "Amex" });
await a.locator("summary").click();
await a.fill("#merchant", "Starbucks Polanco");
await a.getByRole("button", { name: "Guardar y registrar otro" }).click();
await a.waitForURL(/nuevo\?guardado=1/);
await a.screenshot({ path: `${SHOTS}/h2-captura-movil.png` });
log("gasto con tarjeta registrado");

// Guardia: fecha anterior al saldo inicial
await a.fill("#amount", "50");
await a.locator("summary").click();
await a.fill("#date", "2026-11-15");
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.getByText(/anterior al saldo inicial de "Amex"/).waitFor();
log("rechaza movimientos anteriores al saldo inicial");
await a.goto(`${BASE}/movimientos/nuevo`);

// Ingreso nómina
await a.getByText("Ingreso", { exact: true }).click();
await a.fill("#amount", "30000");
await a.getByRole("radio", { name: "Nómina" }).click();
await a.selectOption("#accountId", { label: "BBVA Nómina" });
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.waitForURL(/movimientos\?guardado=1/);
log("ingreso registrado");

// Transferencia: pago de tarjeta
await a.goto(`${BASE}/movimientos/nuevo`);
await a.getByText("Transferencia", { exact: true }).click();
await a.fill("#amount", "1200");
await a.selectOption("#fromAccountId", { label: "BBVA Nómina" });
await a.selectOption("#toAccountId", { label: "Amex (pago de tarjeta/deuda)" });
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.waitForURL(/movimientos\?guardado=1/);
await expectText(a, "Ingresos\n$30,000.00", "Gastos\n$1,200.00", "Te quedó\n$28,800.00", "BBVA Nómina → Amex");
log("resumen: ingresos 30,000, gastos 1,200 (pago de tarjeta NO es gasto)");

await a.goto(`${BASE}/cuentas`);
await expectText(a, "$140,800.00", "$48,800.00");
log("patrimonio 140,800; BBVA 48,800; Amex sigue en 8,000");

// Sugerencia de categoría por comercio
await a.goto(`${BASE}/movimientos/nuevo`);
await a.locator("summary").click();
await a.fill("#merchant", "STARBUCKS POLANCO");
await a.getByText("Categoría sugerida por tu historial").waitFor();
const checked = await a.locator('[role=radio][aria-checked=true]').innerText();
if (checked !== "Restaurantes") throw new Error("Sugerencia incorrecta: " + checked);
log("categoría sugerida por historial del comercio");

// Conciliación
await a.goto(`${BASE}/cuentas`);
await a.getByRole("link", { name: /BBVA Nómina/ }).click();
await a.fill("#bankBalance", "48750.50");
await a.getByRole("button", { name: "Conciliar" }).click();
await a.getByText("Saldo conciliado").waitFor();
await a.reload();
await expectText(a, "$48,750.50", "Ajuste de conciliación con el banco");
await a.goto(`${BASE}/movimientos`);
await expectText(a, "Gastos\n$1,200.00");
log("conciliación registra ajuste sin tocar el gasto del mes");

// Recurrente + registrar ocurrencia
await a.goto(`${BASE}/movimientos/recurrentes/nueva`);
await a.fill("#description", "Nómina quincenal");
await a.fill("#amount", "15000");
await a.fill("#startDate", "2026-11-01");
await a.getByRole("button", { name: "Guardar regla" }).click();
await a.waitForURL(/recurrentes$/);
await expectText(a, "Ingreso fijo confirmado / mes\n$30,000.00", "Próxima");
if ((await a.getByRole("button", { name: "Registrar" }).count()) !== 1) throw new Error("Solo la ocurrencia pasada debe poder registrarse");
await a.screenshot({ path: `${SHOTS}/h2-recurrentes-movil.png`, fullPage: true });
await a.getByRole("button", { name: "Registrar" }).click();
await a.waitForLoadState("networkidle");
await a.goto(`${BASE}/movimientos`);
await expectText(a, "Ingresos\n$30,000.00");
await a.goto(`${BASE}/movimientos?mes=2026-11`);
await expectText(a, "Ingresos\n$15,000.00", "Noviembre de 2026");
log("regla quincenal (30,000/mes); solo se registra la ocurrencia ya ocurrida (30-nov, cuenta en noviembre)");

// Borrar transferencia elimina ambas patas
await a.goto(`${BASE}/movimientos`);
await a.getByRole("link", { name: /BBVA Nómina → Amex/ }).click();
await a.getByRole("button", { name: /Eliminar transferencia/ }).click();
await a.waitForURL(/movimientos$/);
await a.goto(`${BASE}/cuentas`);
await expectText(a, "$9,200.00"); // Amex vuelve a 8,000 + 1,200
log("eliminar transferencia revierte ambas cuentas");

await a.goto(`${BASE}/inicio`);
await a.screenshot({ path: `${SHOTS}/h2-inicio-movil.png`, fullPage: true });
await a.goto(`${BASE}/movimientos`);
await a.screenshot({ path: `${SHOTS}/h2-movimientos-movil.png`, fullPage: true });
for (const path of ["/inicio", "/movimientos", "/cuentas", "/movimientos/recurrentes"]) {
  await a.goto(BASE + path);
  const r = await a.evaluate(() => {
    const W = window.innerWidth; const out = [];
    for (const el of document.querySelectorAll("body *")) {
      const rect = el.getBoundingClientRect();
      if (rect.right > W + 0.5) out.push(`${el.tagName}.${String(el.className).slice(0, 90)} right=${rect.right.toFixed(0)}`);
    }
    return { over: document.documentElement.scrollWidth - W, out: out.slice(0, 6) };
  });
  if (r.over > 0) throw new Error(`Desbordamiento ${r.over}px en ${path}: ${r.out.join(" | ")}`);
}
log("sin desbordamiento horizontal en móvil");

// Pareja: no ve cuentas privadas
await a.goto(`${BASE}/ajustes`);
await a.fill("#email", beto);
await a.getByRole("button", { name: "Generar invitación" }).click();
const link = await a.locator("code").innerText();
const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
const b = await ctxB.newPage();
b.on("pageerror", (e) => errors.push(e.message));
await b.goto(`${BASE}/registro?next=${encodeURIComponent(new URL(link).pathname)}`);
await b.fill("#email", beto);
await b.fill("#password", pass);
await b.click("button[type=submit]");
await b.waitForURL(/invitacion/);
await b.fill("#displayName", "Beto");
await b.getByRole("button", { name: "Unirme al hogar" }).click();
await b.waitForURL(/inicio/);
await b.goto(`${BASE}/cuentas?vista=hogar`);
await expectText(b, "Aún no tienes cuentas");
log("la pareja no ve las cuentas privadas de Ana");

// Ana comparte una cuenta → Beto la ve
const ctxA2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "dark", storageState: await ctxA.storageState() });
const a2 = await ctxA2.newPage();
await a2.goto(`${BASE}/cuentas`);
await a2.getByRole("link", { name: /BBVA Nómina/ }).click();
await a2.getByText("Compartida", { exact: true }).click();
await a2.getByRole("button", { name: "Guardar cambios" }).click();
await a2.getByText("Cuenta actualizada").waitFor();
await b.goto(`${BASE}/cuentas?vista=hogar`);
await expectText(b, "BBVA Nómina", "$64,950.50");
await b.screenshot({ path: `${SHOTS}/h2-cuentas-pareja-escritorio.png`, fullPage: true });
await a2.goto(`${BASE}/inicio?vista=hogar`);
await a2.screenshot({ path: `${SHOTS}/h2-inicio-escritorio-oscuro.png`, fullPage: true });
log("cuenta compartida visible para la pareja");

if (errors.length) throw new Error("Errores de página: " + errors.join("; "));
await browser.close();
console.log("TODO OK");
