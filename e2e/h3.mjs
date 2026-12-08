/**
 * H3: tarjetas y MSI. Cifras verificadas a mano (hoy = fecha del servidor, el escenario fija fechas relativas al
 * corte del día 5). Requiere que "hoy" sea entre el 6 y el 24 del mes, para que el último corte sea el día 5 de
 * este mes y su fecha límite (día 25) aún no venza.
 *
 * Escenario (corte día 5, 20 días para pagar, límite $50,000):
 *  - Saldo inicial Amex $10,000 el día 1 del mes anterior; incluye un MSI previo: refrigerador $12,000 a 12 meses,
 *    4 pagadas → 8 pendientes de $1,000 (la del corte del día 5 de este mes es la 5.ª).
 *  - Compra nueva a 6 MSI: pantalla $6,000 el día 1 de este mes → primera mensualidad en el corte del día 5.
 *  - Gasto normal $500 el día 6 (ciclo abierto).
 *  Deuda = 10,000 + 6,000 + 500 = 16,500 · utilización 33 %.
 *  Pago sin intereses (corte día 5) = deuda al corte 16,000 − MSI no facturado (7 refri + 5 pantalla = 12,000) = 4,000.
 *  Ciclo abierto = 16,500 − 4,000 − MSI no facturado al próximo corte (6 + 4 = 10,000) = 2,500 (500 + 2 mensualidades).
 *  Mínimo = máx(1.5 % × 2,000; 1.25 % × 50,000 = 625) + 2,000 MSI facturado = 2,625.
 */
import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS ?? "/tmp";
const run = Date.now();
const pass = "contrasena-segura-123";
const log = (...x) => console.log("✔", ...x);

const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
if (now.getDate() < 6 || now.getDate() > 24) {
  console.log("Este escenario requiere correr entre el día 6 y el 24 del mes.");
  process.exit(0);
}
const pad = (n) => String(n).padStart(2, "0");
const ym = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const thisMonth = ym(now);
const prevMonth = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
const plusMonths = (n) => {
  const d = new Date(now.getFullYear(), now.getMonth() + n, 1);
  const s = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric" }).format(d);
  return s;
};

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const a = await ctx.newPage();
a.on("pageerror", (e) => errors.push(e.message));

const text = async (page) => (await page.locator("main").innerText()).replace(/ /g, " ");
async function expectText(page, ...needles) {
  const t = await text(page);
  for (const n of needles) if (!t.includes(n)) throw new Error(`No aparece "${n}" en ${page.url()}\n---\n${t.slice(0, 2500)}`);
}

// Registro + hogar
await a.goto(`${BASE}/registro`);
await a.fill("#email", `tarjetas.${run}@test.local`);
await a.fill("#password", pass);
await a.click("button[type=submit]");
await a.waitForURL(/bienvenida/);
await a.fill("#displayName", "Ana");
await a.fill("#householdName", "Casa H3");
await a.click("button[type=submit]");
await a.waitForURL(/primeros-pasos/);

// Cuentas
await a.goto(`${BASE}/cuentas/nueva`);
await a.selectOption("#type", "checking");
await a.fill("#name", "BBVA Nómina");
await a.fill("#openingBalance", "50000");
await a.fill("#openingDate", `${prevMonth}-01`);
await a.getByRole("button", { name: "Guardar cuenta" }).click();
await a.waitForURL(/\/cuentas\/[0-9a-f-]{36}$/);

await a.goto(`${BASE}/cuentas/nueva?tipo=credit_card`);
await a.fill("#name", "Amex");
await a.fill("#openingBalance", "10000");
await a.fill("#openingDate", `${prevMonth}-01`);
await a.getByRole("button", { name: "Guardar cuenta" }).click();
await a.waitForURL(/\/tarjetas\/[0-9a-f-]{36}$/);
const cardUrl = a.url();
log("tarjeta creada → configurar");

// Datos de la tarjeta (incluye validación de últimos 4 dígitos)
await a.fill("#creditLimit", "50000");
await a.fill("#statementDay", "5");
await a.fill("#last4", "41a1");
await a.getByRole("button", { name: "Guardar datos de la tarjeta" }).click();
await a.getByText("Solo los últimos 4 dígitos.").waitFor();
await a.fill("#last4", "1005");
await a.getByRole("button", { name: "Guardar datos de la tarjeta" }).click();
await a.getByText("Deuda total").waitFor(); // la vista pasa de "configurar" a la tarjeta completa
log("solo acepta 4 dígitos; corte día 5, límite 50,000");

// MSI previo
await a.goto(cardUrl);
await a.getByText("Agregar un MSI que ya tenías").click();
await a.fill("#concept", "Refrigerador");
await a.fill("#originalAmount", "12000");
await a.selectOption("#months", "12");
await a.fill("#paidCount", "4");
await a.getByRole("button", { name: "Agregar MSI existente" }).click();
await a.getByText(/MSI registrado/).waitFor();
log("MSI previo: 12 de 1,000, 4 pagadas");

// Compra nueva a MSI desde la captura
await a.goto(`${BASE}/movimientos/nuevo`);
await a.fill("#amount", "6000");
await a.selectOption("#accountId", { label: "Amex" });
await a.getByLabel("A meses sin intereses").check();
await a.selectOption("#months", "6");
await a.fill("#concept", "Pantalla");
await a.locator("summary").click();
await a.fill("#date", `${thisMonth}-01`);
await a.fill("#merchant", "Liverpool");
await a.getByRole("button", { name: "Guardar y registrar otro" }).click();
await a.waitForURL(/nuevo\?guardado=1/);

await a.fill("#amount", "500");
await a.selectOption("#accountId", { label: "Amex" });
await a.locator("summary").click();
await a.fill("#date", `${thisMonth}-06`);
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.waitForURL(/movimientos\?guardado=1/);
log("compra a 6 MSI + gasto normal");

// Estado de la tarjeta
await a.goto(`${BASE}/tarjetas`);
await expectText(a, "$16,500.00", "$4,000.00", "33 %", "acumulado $2,500.00", "2 MSI activos");
await a.screenshot({ path: `${SHOTS}/h3-tarjetas-movil.png`, fullPage: true });
log("deuda 16,500 · sin intereses 4,000 · ciclo abierto 2,500 · utilización 33 %");

await a.goto(cardUrl);
await expectText(a, "Estimado", "Pago mínimo restante", "$2,625.00", "Mensualidades MSI por facturar", "$10,000.00");
log("mínimo 2,625 · MSI por facturar 10,000");

// Pago desde el botón: transferencia prellenada
await a.getByRole("link", { name: "Registrar pago" }).click();
await a.waitForURL(/tipo=transferencia/);
if ((await a.inputValue("#amount")) !== "4000.00") throw new Error("Monto de pago no prellenado");
if ((await a.locator("#fromAccountId option:checked").innerText()) !== "BBVA Nómina") throw new Error("Cuenta origen incorrecta");
await a.getByRole("button", { name: "Guardar", exact: true }).click();
await a.waitForURL(/movimientos\?guardado=1/);
await a.goto(`${BASE}/movimientos`);
await expectText(a, "Gastos");
await a.goto(cardUrl);
await expectText(a, "Cubierto: no generará intereses.", "$12,500.00");
log("pago 4,000 = transferencia; deuda 12,500; corte cubierto");

// Estado de cuenta capturado prevalece
await a.fill("#statementBalance", "16000");
await a.fill("#noInterestPayment", "4100");
await a.fill("#minimumPayment", "700");
await a.getByRole("button", { name: "Guardar estado de cuenta" }).click();
await a.getByText(/Estado de cuenta guardado/).waitFor();
await a.goto(cardUrl);
await expectText(a, "Estado de cuenta", "$100.00");
log("estado de cuenta prevalece: faltan 100");

// MSI: compromisos y liberación
await a.goto(`${BASE}/msi`);
await expectText(a, "$2,000.00", "$14,000.00", `En ${plusMonths(6)} liberas $1,000.00 al mes`, `último pago MSI en ${plusMonths(7)}`);
await a.screenshot({ path: `${SHOTS}/h3-msi-movil.png`, fullPage: true });
log("MSI del mes 2,000 · pendiente 14,000 · liberación a 6 meses");

// Editar el monto de una compra a MSI está bloqueado
await a.goto(`${BASE}/movimientos`);
await a.getByText("Liverpool").first().click();
await a.waitForURL(/\/movimientos\/[0-9a-f-]{36}$/);
await a.fill("#amount", "5000");
await a.getByRole("button", { name: "Guardar cambios" }).click();
await a.getByText(/Es una compra a meses sin intereses/).waitFor();
log("monto de compra a MSI protegido");

// Simulador
await a.goto(`${BASE}/msi/simulador`);
await a.fill("#price", "12000");
await a.selectOption("#months", "12");
await a.fill("#discount", "5");
await a.fill("#yield", "10");
await expectText(a, "$1,000.00", "MSI te conviene por $50.00");
log("simulador: 12 MSI vs 5 % descuento con 10 % de rendimiento → MSI +50");

// Inicio: próximo pago
await a.goto(`${BASE}/inicio`);
await expectText(a, "Pagar Amex ·", "$100.00");
await a.screenshot({ path: `${SHOTS}/h3-inicio-movil.png`, fullPage: true });

// Escritorio
await a.setViewportSize({ width: 1280, height: 900 });
await a.goto(cardUrl);
await a.screenshot({ path: `${SHOTS}/h3-tarjeta-escritorio.png`, fullPage: true });
const overflow = await a.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
if (overflow) throw new Error("Desbordamiento horizontal");

if (errors.length) throw new Error(`Errores en la página: ${errors.join(" | ")}`);
await browser.close();
console.log("\nH3 E2E OK");
