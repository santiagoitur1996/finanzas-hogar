/**
 * H4: metas, luna de miel, Safe to Spend y calendario. Fechas relativas a hoy (cualquier día del año).
 *
 * Escenario verificado a mano (colchón $3,000, horizonte 45 días, contingencia 8 %):
 *  - Nómina (débito) $60,000 y Ahorro $200,000; nómina confirmada $20,000 cada 14 días desde hoy+3;
 *    renta $15,000 cada 14 días desde hoy+1; aportación a la luna de miel $5,000 cada 14 días desde hoy+3 (de Nómina).
 *  - Meta luna de miel $450,000; apartado $150,000 en Ahorro; vuelo $40,000 pagado desde el apartado →
 *    apartado 110,000 + pagado 40,000 = avance 150,000 (33 %): pagar no cambia el avance.
 *  - Hotel USD 5,000 a TC 18.00, referencia USD 18.50 → pendiente 92,500 + contingencia 7,400; costo total 139,900.
 *  - Liquidez 220,000 − apartado 110,000 = 110,000. Flujo: hoy+1 −15,000 = 95,000; hoy+3 −5,000 = 90,000 (mínimo),
 *    +20,000… Safe to Spend = 90,000 − 3,000 = 87,000; 3 días al ingreso → $29,000/día; comprometido 15,000; libre 95,000.
 */
import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS ?? "/tmp";
const run = Date.now();
const log = (...x) => console.log("✔", ...x);

const mx = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (n) => iso(new Date(mx.getFullYear(), mx.getMonth(), mx.getDate() + n));
const today = plus(0);

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const a = await ctx.newPage();
a.on("pageerror", (e) => errors.push(e.message));

async function selectByPrefix(page, selector, prefix) {
  const value = await page.locator(selector).evaluate((el, p) => [...el.options].find((o) => o.text.startsWith(p))?.value, prefix);
  await page.selectOption(selector, value);
}
const text = async (page) => (await page.locator("main").innerText()).replace(/ /g, " ");
async function expectText(page, ...needles) {
  const t = await text(page);
  for (const n of needles) if (!t.includes(n)) throw new Error(`No aparece "${n}" en ${page.url()}\n---\n${t.slice(0, 3000)}`);
}

await a.goto(`${BASE}/registro`);
await a.fill("#email", `metas.${run}@test.local`);
await a.fill("#password", "contrasena-segura-123");
await a.click("button[type=submit]");
await a.waitForURL(/bienvenida/);
await a.fill("#displayName", "Ana");
await a.fill("#householdName", "Casa H4");
await a.click("button[type=submit]");
await a.waitForURL(/primeros-pasos/);

async function account(type, name, balance) {
  await a.goto(`${BASE}/cuentas/nueva`);
  await a.selectOption("#type", type);
  await a.fill("#name", name);
  await a.fill("#openingBalance", balance);
  await a.fill("#openingDate", plus(-30));
  await a.getByRole("button", { name: "Guardar cuenta" }).click();
  await a.waitForURL(/\/cuentas\/[0-9a-f-]{36}$/);
}
await account("checking", "Nómina", "60000");
await account("savings", "Ahorro", "200000");

async function rule(kind, description, amount, start) {
  await a.goto(`${BASE}/movimientos/recurrentes/nueva`);
  if (kind === "expense") await a.locator("label", { hasText: /^Gasto$/ }).click();
  await a.fill("#description", description);
  await a.fill("#amount", amount);
  await a.selectOption("#accountId", { label: "Nómina" });
  await a.selectOption("#frequency", "biweekly");
  await a.fill("#startDate", start);
  await a.getByRole("button", { name: "Guardar regla" }).click();
  await a.waitForURL(/recurrentes$/);
}
await rule("income", "Nómina", "20000", plus(3));
await rule("expense", "Renta", "15000", plus(1));
log("cuentas y recurrentes");

// Captura: tras un error, la cuenta elegida sigue seleccionada
await a.goto(`${BASE}/movimientos/nuevo`);
await a.selectOption("#accountId", { label: "Ahorro" });
await a.fill("#amount", "abc");
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.getByText("Monto inválido.").waitFor();
if ((await a.locator("#accountId option:checked").innerText()) !== "Ahorro") throw new Error("La captura perdió la cuenta tras el error");
log("los formularios conservan la selección tras un error de validación");

// Meta luna de miel (prellenada con tope y fecha)
await a.goto(`${BASE}/luna-de-miel`);
if ((await a.inputValue("#targetAmount")) !== "450000.00") throw new Error("Tope no prellenado");
if ((await a.inputValue("#deadline")) !== "2027-09-25") throw new Error("Fecha no prellenada");
await a.getByRole("button", { name: "Crear meta" }).click();
await a.waitForURL(/luna-de-miel$/);
await a.getByText("Costo proyectado del viaje").waitFor();
log("meta luna de miel creada con $450,000 y 2027-09-25");

// Apartado: no se puede apartar más de lo que hay
await selectByPrefix(a, "#alloc-account", "Ahorro");
await a.fill("#alloc-amount", "250000");
await a.getByRole("button", { name: "Apartar", exact: true }).click();
await a.getByText(/solo hay \$200,000\.00 sin apartar/).waitFor();
// Tras un error de validación la cuenta elegida se conserva (React 19 restablecía el formulario).
if (!(await a.locator("#alloc-account option:checked").innerText()).startsWith("Ahorro")) throw new Error("Se perdió la cuenta elegida tras el error");
await a.fill("#alloc-amount", "150000");
await a.getByRole("button", { name: "Apartar", exact: true }).click();
await a.getByText(/Apartado registrado/).waitFor();
log("apartado 150,000 (rechaza apartar más que el saldo)");

// Plan de aportación quincenal
await a.getByText("Agregar mi aportación periódica").click();
await a.fill("#plan-amount", "5000");
await a.selectOption("#plan-frequency", "biweekly");
await a.selectOption("#plan-account", { label: "Nómina" });
await a.fill("#plan-start", plus(3));
await a.getByRole("button", { name: "Guardar plan de aportación" }).click();
await a.getByText(/Plan de aportación guardado/).waitFor();

// Partidas
async function item(category, currency, amount, rate, status, due) {
  const form = a.locator("details", { hasText: "Agregar partida" }).last();
  if (!(await form.evaluate((d) => d.open))) await form.locator("summary").click();
  await a.fill("#item-destination", "Sudáfrica");
  await a.selectOption("#item-category", category);
  await a.selectOption("#item-currency", currency);
  await a.fill("#item-amount", amount);
  if (rate) await a.fill("#item-fxRate", rate);
  await a.selectOption("#item-status", status);
  await a.fill("#item-due", due);
  await a.getByRole("button", { name: "Agregar partida" }).click();
  await a.getByText("Partida agregada.").waitFor({ state: "attached" }); // el formulario se pliega al aparecer la partida en la lista
  await a.goto(`${BASE}/luna-de-miel`);
}
await item("flight", "MXN", "40000", null, "quoted", plus(20));
await item("hotel", "USD", "5000", "18", "booked", plus(60));

// Tipo de cambio de referencia
await a.selectOption("#fx-currency", "USD");
await a.fill("#fx-rate", "18.50");
await a.getByRole("button", { name: "Guardar tipo de cambio" }).click();
await a.getByText(/Tipo de cambio de referencia USD/).waitFor();
await a.goto(`${BASE}/luna-de-miel`);
await expectText(a, "$139,900.00", "$92,500.00", "$7,400.00", "Dentro del tope");
log("costo 139,900 = vuelo 40,000 + hotel 92,500 (TC ref 18.50) + contingencia 7,400");

// Pagar el vuelo desde el apartado
const flight = a.locator("li", { has: a.locator("p.font-medium", { hasText: /^Vuelo/ }) }).first();
await flight.locator("summary").click();
await flight.getByLabel("Pagado con").selectOption({ label: "Ahorro" });
await flight.getByRole("button", { name: "Registrar pago" }).click();
await a.getByText("Sin saldo pendiente").waitFor(); // la partida queda pagada y su formulario de pago desaparece
await a.goto(`${BASE}/luna-de-miel`);
await expectText(a, "$150,000.00", "33 %", "$110,000.00", "$40,000.00", "cubre todos los pagos pendientes");
log("pago desde el apartado: apartado 110,000 + pagado 40,000 = avance 150,000 (sin cambio)");
await a.screenshot({ path: `${SHOTS}/h4-luna-de-miel-movil.png`, fullPage: true });

// Pagar de más desde el apartado se rechaza
const hotel = a.locator("li", { has: a.locator("p.font-medium", { hasText: /^Hotel/ }) }).first();
await hotel.locator("summary").click();
await hotel.getByLabel("Pagado con").selectOption({ label: "Ahorro" });
await hotel.getByLabel("Cargo real en MXN").fill("120000");
await hotel.getByRole("button", { name: "Registrar pago" }).click();
await a.getByText(/liberar más de lo apartado/).waitFor();
log("no se paga desde el apartado más de lo apartado");

// Inicio: Safe to Spend y desglose de liquidez
await a.goto(`${BASE}/inicio`);
await expectText(a, "¿Cuánto puedo gastar?", "$87,000.00", "Hoy puedes gastar\n\n$29,000.00", "Hasta el ", "$220,000.00", "Comprometido hasta el próximo ingreso\n$15,000.00", "Apartado a metas\n$110,000.00", "Libre disposición\n$95,000.00", "Riesgo");
log("StS 87,000 · 29,000/día · liquidez 220,000 = 15,000 comprometido + 110,000 apartado + 95,000 libre");
await a.screenshot({ path: `${SHOTS}/h4-inicio-movil.png`, fullPage: true });

// Calendario
await a.goto(`${BASE}/calendario`);
await expectText(a, "Renta", "Apartar para Luna de miel", "Nómina", "del apartado");
log("calendario con ingresos, fijos, aportaciones y pagos a proveedores");

// Otra meta: fondo de emergencia, y un apartado reduce el StS
await a.goto(`${BASE}/metas/nueva?tipo=emergency`);
await a.fill("#targetAmount", "60000");
await a.getByRole("button", { name: "Crear meta" }).click();
await a.waitForURL(/\/metas\/[0-9a-f-]{36}$/);
await selectByPrefix(a, "#alloc-account", "Ahorro");
await a.fill("#alloc-amount", "10000");
await a.getByRole("button", { name: "Apartar", exact: true }).click();
await a.getByText(/Apartado registrado/).waitFor();
await a.goto(`${BASE}/inicio`);
await expectText(a, "$77,000.00", "Fondo de emergencia\n$10,000.00");
log("apartar 10,000 al fondo de emergencia baja el StS a 77,000");

await a.goto(`${BASE}/metas`);
await expectText(a, "Luna de miel", "Fondo de emergencia");
await a.setViewportSize({ width: 1280, height: 900 });
await a.goto(`${BASE}/luna-de-miel`);
await a.screenshot({ path: `${SHOTS}/h4-luna-de-miel-escritorio.png`, fullPage: true });
for (const path of ["/inicio", "/metas", "/luna-de-miel", "/calendario"]) {
  await a.setViewportSize({ width: 390, height: 844 });
  await a.goto(`${BASE}${path}`);
  if (await a.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) throw new Error(`Desbordamiento horizontal en ${path}`);
}

if (errors.length) throw new Error(`Errores en la página: ${errors.join(" | ")}`);
await browser.close();
console.log(`\nH4 E2E OK (hoy ${today})`);
