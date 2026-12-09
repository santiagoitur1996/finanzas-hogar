/**
 * H7: plan de quincena (días 15 y 31), tope de salidas, ingresos esperados (comisiones) y recomendaciones.
 * Fechas relativas a hoy: funciona cualquier día del mes.
 *
 * Escenario: cuenta Nómina $50,000; nómina quincenal 15/31 $20,000 y seguro quincenal 15/31 $3,000 (ambas
 * desde hace un mes: una ocurrencia en la quincena en curso). Tope de salidas $7,000 con las categorías por omisión.
 * Gasto de hoy en Restaurantes $1,200.
 *  → Ingreso 20,000 − fijos 3,000 = disponible 17,000; margen 10,000; salidas 1,200 de 7,000 (quedan 5,800).
 * Comisión de $15,000 esperada ayer, repetida 2 meses → "¿Ya entró…?"; se confirma con $16,500 → el ingreso
 * de la quincena sube a 36,500; deshacer lo regresa a 20,000; la del mes siguiente se marca "No llegó".
 */
import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS;
const run = Date.now();
const log = (...x) => console.log("✔", ...x);

const mx = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (n) => iso(new Date(mx.getFullYear(), mx.getMonth(), mx.getDate() + n));

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const a = await ctx.newPage();
a.on("pageerror", (e) => errors.push(e.message));

const text = async () => (await a.locator("main").innerText()).replace(/ /g, " ");
async function expectText(...needles) {
  const t = await text();
  for (const n of needles) if (!t.includes(n)) throw new Error(`No aparece "${n}" en ${a.url()}\n---\n${t.slice(0, 3000)}`);
}
async function expectNoText(...needles) {
  const t = await text();
  for (const n of needles) if (t.includes(n)) throw new Error(`No debería aparecer "${n}" en ${a.url()}`);
}

await a.goto(`${BASE}/registro`);
await a.fill("#email", `quincena.${run}@test.local`);
await a.fill("#password", "contrasena-segura-123");
await a.click("button[type=submit]");
await a.waitForURL(/bienvenida/);
await a.fill("#displayName", "Ana");
await a.fill("#householdName", "Casa H7");
await a.click("button[type=submit]");
await a.waitForURL(/primeros-pasos/);

await a.goto(`${BASE}/cuentas/nueva`);
await a.selectOption("#type", "checking");
await a.fill("#name", "Nómina");
await a.fill("#openingBalance", "50000");
await a.fill("#openingDate", plus(-40));
await a.getByRole("button", { name: "Guardar cuenta" }).click();
await a.waitForURL(/\/cuentas\/[0-9a-f-]{36}$/);

async function rule(kind, description, amount) {
  await a.goto(`${BASE}/movimientos/recurrentes/nueva`);
  if (kind === "expense") await a.locator("label", { hasText: /^Gasto$/ }).click();
  await a.fill("#description", description);
  await a.fill("#amount", amount);
  await a.selectOption("#accountId", { label: "Nómina" });
  await a.selectOption("#frequency", "semimonthly");
  await a.fill("#startDate", plus(-35));
  await a.getByRole("button", { name: "Guardar regla" }).click();
  await a.waitForURL(/recurrentes$/);
}
await rule("income", "Nómina", "20000");
await rule("expense", "Seguro", "3000");
log("cuenta y reglas quincenales");

// Sin plan: Inicio invita a armarlo.
await a.goto(`${BASE}/inicio`);
await expectText("Tu quincena", "Armar plan");

// Plan de quincena: categorías por omisión ya marcadas.
await a.goto(`${BASE}/quincena`);
await expectText("Arma tu plan de quincena");
for (const name of ["Restaurantes", "Entretenimiento", "Compras", "Uber y taxis"]) {
  if (!(await a.getByRole("checkbox", { name, exact: true }).first().isChecked())) throw new Error(`${name} debería venir marcada`);
}
if (await a.getByRole("checkbox", { name: "Supermercado", exact: true }).first().isChecked()) throw new Error("Supermercado no es salida");
await a.fill("#pp-limit", "7000");
await a.getByRole("button", { name: "Guardar plan" }).click();
await a.getByText("Reparto").waitFor();
await a.goto(`${BASE}/quincena`);
await expectText("Reparto", "$20,000.00", "$3,000.00", "$17,000.00", "$10,000.00", "Salidas: $0.00 de $7,000.00", "Te sobran $10,000.00 esta quincena");
log("plan de quincena y reparto");

// Gasto en salidas.
await a.goto(`${BASE}/movimientos/nuevo`);
await a.fill("#amount", "1200");
await a.getByRole("radio", { name: "Restaurantes" }).click();
await a.selectOption("#accountId", { label: "Nómina" });
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.waitForURL(/movimientos\?guardado=1/);
await a.goto(`${BASE}/quincena`);
await expectText("Salidas: $1,200.00 de $7,000.00", "Te quedan $5,800.00");
log("salidas descontadas del tope");

// Ingresos esperados: comisión de ayer, 2 meses.
await a.goto(`${BASE}/ingresos-esperados`);
await a.fill("#ei-desc", "Comisión e2e");
await a.fill("#ei-amount", "15000");
await a.fill("#ei-date", plus(-1));
await a.fill("#ei-months", "2");
await a.getByRole("button", { name: "Guardar ingreso esperado" }).click();
await a.getByText("2 ingresos esperados guardados (uno por mes).").waitFor();
await a.goto(`${BASE}/ingresos-esperados`);
await expectText("¿Ya entró?", "Por llegar $15,000.00", "Proyección por mes", "Te quedaría (seguro)", "Con comisiones");
await a.goto(`${BASE}/quincena`);
await expectText("¿Ya entró Comisión e2e?", "Por llegar", "Esta quincena", "no están sumados", "Si entra todo, te quedarían libres $25,000.00 (hoy $10,000.00)");
// Una comisión esperada no cuenta todavía.
await expectText("$20,000.00");
log("comisiones capturadas (no cuentan aún)");

// Ya entró con monto real distinto.
await a.goto(`${BASE}/ingresos-esperados`);
const first = a.locator("li", { hasText: "¿Ya entró?" }).first();
await first.getByLabel("Monto que entró").fill("16500");
await first.getByLabel("Fecha", { exact: true }).fill(plus(0));
await first.getByRole("button", { name: "Confirmar que entró" }).click();
await a.getByText(/Entró \$16,500\.00/).waitFor();
await a.goto(`${BASE}/ingresos-esperados`);
await expectText("Entró $16,500.00 de $15,000.00 esperados");
await a.goto(`${BASE}/quincena`);
await expectText("$36,500.00");
await expectNoText("¿Ya entró Comisión e2e?");
await a.goto(`${BASE}/movimientos`);
await expectText("Comisión e2e");
log("comisión confirmada: ingreso real en movimientos y en la quincena");

if (SHOTS) {
  await a.goto(`${BASE}/quincena`);
  await a.screenshot({ path: `${SHOTS}/h7-quincena.png`, fullPage: true });
  await a.goto(`${BASE}/ingresos-esperados`);
  await a.screenshot({ path: `${SHOTS}/h7-ingresos-esperados.png`, fullPage: true });
}

// Deshacer y "No llegó".
await a.goto(`${BASE}/ingresos-esperados`);
await a.getByRole("button", { name: /Deshacer/ }).click();
await a.waitForLoadState("networkidle");
await a.goto(`${BASE}/quincena`);
await expectNoText("$36,500.00");
await a.goto(`${BASE}/ingresos-esperados`);
const second = a.locator("li", { hasText: "Esperado" }).last();
await second.getByText("Editar, no llegó o borrar").click();
await second.getByRole("button", { name: "No llegó" }).click();
await a.getByText("No llegaron").waitFor();
log("deshacer y no llegó");

await a.goto(`${BASE}/inicio`);
await expectText("Tu quincena", "Ver plan", "Salidas: $1,200.00 de $7,000.00");
log("tarjeta en Inicio");

// Ingreso registrado a mano (sin regla) cuenta en la quincena.
await a.goto(`${BASE}/movimientos/nuevo`);
await a.getByText("Ingreso", { exact: true }).click();
await a.fill("#amount", "1000");
await a.getByRole("radio", { name: "Ingresos extra" }).click();
await a.selectOption("#accountId", { label: "Nómina" });
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.waitForURL(/movimientos\?guardado=1/);
await a.goto(`${BASE}/quincena`);
await expectText("Ingreso registrado", "$21,000.00");
log("ingreso registrado a mano cuenta en la quincena");

await browser.close();
if (errors.length) throw new Error(`Errores en página: ${errors.join("\n")}`);
console.log("H7 OK");
