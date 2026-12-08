/**
 * H5: primeros pasos, importación CSV/XLSX (mapeo, duplicados, traspaso detectado, deshacer), Inicio con las
 * 5 preguntas, salud financiera con metodología visible, alertas y exportación. Fechas = hoy (cualquier día).
 *
 * Escenario verificado a mano:
 *  - Nómina (débito) saldo inicial $10,000. CSV (Windows-1252, cargos/abonos): NOMINA +25,000; OXXO −85.50; PAGO TDC −3,000.
 *    Saldo en la app tras importar: 10,000 + 25,000 − 85.50 − 3,000 = $31,914.50.
 *  - Reimportar el mismo archivo: 3 ya registrados, 0 por importar.
 *  - XLSX de la tarjeta (cargos positivos): SU PAGO GRACIAS −3,000 → +3,000 se empareja con PAGO TDC (traspaso);
 *    AMAZON 1,200 → gasto −1,200. Ahorro del mes: 25,000 − (85.50 + 1,200) = $23,714.50 (el pago ya no es gasto).
 *  - Deshacer la importación de la tarjeta: PAGO TDC vuelve a gasto → 25,000 − 3,085.50 = $21,914.50.
 *  - Salud: solo hay datos de tasa de ahorro (87.7 % ≥ 20 % → 25/25): 25 de 100 puntos medibles < 50 → sin puntaje.
 */
import { strToU8, zipSync } from "fflate";
import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS ?? "/tmp";
const run = Date.now();
const log = (...x) => console.log("✔", ...x);

const mx = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
const pad = (n) => String(n).padStart(2, "0");
const today = `${mx.getFullYear()}-${pad(mx.getMonth() + 1)}-${pad(mx.getDate())}`;
const dmy = `${pad(mx.getDate())}/${pad(mx.getMonth() + 1)}/${mx.getFullYear()}`;
const mdy = `${pad(mx.getMonth() + 1)}/${pad(mx.getDate())}/${mx.getFullYear()}`;
const excelSerial = Math.round((Date.UTC(mx.getFullYear(), mx.getMonth(), mx.getDate()) - Date.UTC(1899, 11, 30)) / 86_400_000);

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const a = await ctx.newPage();
a.on("pageerror", (e) => errors.push(e.message));

const text = async (page) => (await page.locator("main").innerText()).replace(/ /g, " ");
async function expectText(page, ...needles) {
  const t = await text(page);
  for (const n of needles) if (!t.includes(n)) throw new Error(`No aparece "${n}" en ${page.url()}\n---\n${t.slice(0, 3000)}`);
}
async function noOverflow(page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 1) throw new Error(`Desbordamiento horizontal de ${over}px en ${page.url()}`);
}

// --- Registro → primeros pasos ------------------------------------------------
await a.goto(`${BASE}/registro`);
await a.fill("#email", `importa.${run}@test.local`);
await a.fill("#password", "contrasena-segura-123");
await a.click("button[type=submit]");
await a.waitForURL(/bienvenida/);
await a.fill("#displayName", "Ana");
await a.fill("#householdName", "Casa H5");
await a.click("button[type=submit]");
await a.waitForURL(/primeros-pasos/);
await expectText(a, "Primeros pasos · 0 de 9", "Cuentas y saldos", "Meta de luna de miel");
const partnerStep = a.locator("li", { hasText: "Invitar a tu pareja" });
await partnerStep.getByRole("button", { name: "No aplica / después" }).click();
await partnerStep.getByText("· No aplica").waitFor();
await expectText(a, "Primeros pasos · 1 de 9");
log("primeros pasos: 9 pasos detectados con datos reales; saltar uno lo marca como no aplica");

async function account(type, name, balance, urlRe) {
  await a.goto(`${BASE}/cuentas/nueva`);
  await a.selectOption("#type", type);
  await a.fill("#name", name);
  await a.fill("#openingBalance", balance);
  await a.fill("#openingDate", today);
  await a.getByRole("button", { name: "Guardar cuenta" }).click();
  await a.waitForURL(urlRe);
}
await account("checking", "Nómina", "10000", /\/cuentas\/[0-9a-f-]{36}$/);
await account("credit_card", "Tarjeta Oro", "0", /\/tarjetas\/[0-9a-f-]{36}$/);
await a.goto(`${BASE}/primeros-pasos`);
await expectText(a, "Primeros pasos · 2 de 9");
log("cuentas registradas: el paso se completa solo");

// --- Importación CSV ------------------------------------------------------------
const csv = [
  "BANCO EJEMPLO,,,,",
  "Cuenta: ****1234,,,,",
  "Fecha,Descripción,Cargos,Abonos,Saldo",
  `${dmy},NOMINA QUINCENA,,"25,000.00","35,000.00"`,
  `${dmy},OXXO 1234 CDMX,85.50,,"34,914.50"`,
  `${dmy},PAGO TDC,"3,000.00",,"31,914.50"`,
  ",Total,\"3,085.50\",\"25,000.00\",",
].join("\r\n");
const csvFile = { name: "nomina.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "latin1") };

async function upload(accountName, file) {
  await a.goto(`${BASE}/importar`);
  await a.selectOption("#import-account", { label: accountName });
  await a.setInputFiles("#import-file", file);
  await a.getByRole("button", { name: "Revisar movimientos" }).waitFor();
}

await upload("Nómina", csvFile);
await expectText(a, "3 movimientos reconocidos · 1 filas omitidas", "NOMINA QUINCENA");
if ((await a.locator("#map-header").inputValue()) !== "2") throw new Error("No detectó la fila de encabezados");
if ((await a.locator("#map-mode").inputValue()) !== "two") throw new Error("No detectó cargos y abonos");
await a.screenshot({ path: `${SHOTS}/h5-importar-mapeo-movil.png`, fullPage: true });
await a.getByRole("button", { name: "Revisar movimientos" }).click();
await a.getByRole("button", { name: "Importar 3 movimientos" }).waitFor();
await expectText(a, "3 movimientos · 0 ya registrados · 0 posibles duplicados · 0 traspasos detectados");
await noOverflow(a);
await a.getByRole("button", { name: "Importar 3 movimientos" }).click();
await a.waitForURL(/lote=/);
await expectText(a, "Importaste 3 movimientos en Nómina", "Saldo en la app: $31,914.50");
log("CSV (Windows-1252, cargos/abonos, fila de total) importado: saldo 31,914.50");

await upload("Nómina", csvFile);
await expectText(a, "Usamos el mapeo de tu importación anterior");
await a.getByRole("button", { name: "Revisar movimientos" }).click();
await a.getByRole("button", { name: "Importar 0 movimientos" }).waitFor();
await expectText(a, "3 ya registrados", "Ya registrado: NOMINA QUINCENA");
if (!(await a.getByRole("button", { name: "Importar 0 movimientos" }).isDisabled())) throw new Error("Debe impedir importar 0");
log("reimportar el mismo archivo: 3 duplicados detectados, nada por importar");

// --- Importación XLSX de la tarjeta con traspaso detectado ----------------------
const xlsx = zipSync({
  "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Movimientos" sheetId="1" r:id="rId1"/></sheets></workbook>'),
  "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>'),
  "xl/sharedStrings.xml": strToU8("<sst><si><t>Fecha de operación</t></si><si><t>Concepto</t></si><si><t>Importe</t></si><si><t>SU PAGO GRACIAS</t></si><si><t>AMAZON MX</t></si></sst>"),
  "xl/worksheets/sheet1.xml": strToU8(
    "<worksheet><sheetData>" +
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
      `<row r="2"><c r="A2" s="1"><v>${excelSerial}</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>-3000</v></c></row>` +
      `<row r="3"><c r="A3" t="inlineStr"><is><t>${mdy}</t></is></c><c r="B3" t="s"><v>4</v></c><c r="C3"><v>1200</v></c></row>` +
      "</sheetData></worksheet>",
  ),
});
await upload("Tarjeta Oro", { name: "tarjeta.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(xlsx) });
await a.getByLabel("Los cargos vienen en positivo (invertir signo)").check();
// "12/08" es ambiguo en diciembre: la vista previa lo muestra y el usuario elige mes/día/año (formato del archivo)
await a.selectOption("#map-date-order", "mdy");
await expectText(a, "2 movimientos reconocidos", "+$3,000.00", "-$1,200.00");
await a.getByRole("button", { name: "Revisar movimientos" }).click();
await a.getByRole("button", { name: "Importar 2 movimientos" }).waitFor();
await expectText(a, "1 traspasos detectados", "Traspaso detectado con Nómina");
await a.screenshot({ path: `${SHOTS}/h5-importar-revision-movil.png`, fullPage: true });
await a.getByRole("button", { name: "Importar 2 movimientos" }).click();
await a.waitForURL(/lote=/);
await expectText(a, "Importaste 2 movimientos en Tarjeta Oro");
log("XLSX de tarjeta (fecha serial de Excel, signo invertido): pago emparejado como traspaso con Nómina");

await a.goto(`${BASE}/inicio`);
await expectText(a, "¿Cuánto estoy ahorrando?", "$23,714.50", "ingresos $25,000.00 − gastos $1,285.50", "¿Cuánto debo?", "$1,200.00");
log("ahorro del mes 23,714.50: el pago de tarjeta dejó de contarse como gasto");

await a.goto(`${BASE}/importar`);
await a.locator("li", { hasText: "tarjeta.xlsx" }).getByRole("button", { name: "Deshacer" }).click();
await a.waitForURL(/deshecho=1/);
await a.goto(`${BASE}/inicio`);
await expectText(a, "ingresos $25,000.00 − gastos $3,085.50", "$21,914.50");
log("deshacer: se borra lo importado y el pago vuelve a ser gasto (21,914.50)");

// --- Inicio: 5 preguntas, salud y alertas -----------------------------------------
await expectText(a, "¿Cuánto puedo gastar?", "¿Voy a llegar a mi meta?", "¿Cuánto dinero tengo?", "Libre disposición", "Salud financiera", "Registra tu ingreso");
if ((await text(a)).includes("-$0.00")) throw new Error("Aparece -$0.00 en Inicio");
await noOverflow(a);
await a.screenshot({ path: `${SHOTS}/h5-inicio-movil.png`, fullPage: true });
await a.goto(`${BASE}/salud`);
await expectText(a, "Datos insuficientes", "25 de 100 puntos medibles", "Tasa de ahorro", "25/25", "Sin datos", "este mes (aún sin 3 meses completos)");
log("salud: con 25 de 100 puntos medibles no publica puntaje; muestra lo que sí se sabe");

// --- Exportación ---------------------------------------------------------------
const csvOut = await a.request.get(`${BASE}/exportar?formato=csv`);
const body = await csvOut.text();
if (!csvOut.headers()["content-disposition"]?.includes("attachment") || !body.includes("Fecha,Cuenta,Tipo,Monto") || !body.includes("NOMINA QUINCENA") || !body.includes("-3000.00"))
  throw new Error(`CSV inesperado:\n${body.slice(0, 500)}`);
const json = await (await a.request.get(`${BASE}/exportar?formato=json`)).json();
if (json.data.transactions.length !== 3 || json.data.import_batches.length !== 1 || json.data.accounts.length !== 2) throw new Error(`JSON inesperado: ${JSON.stringify(Object.fromEntries(Object.entries(json.data).map(([k, v]) => [k, v.length])))}`);
log("exportación CSV y JSON con los datos del hogar");

// --- Escritorio ---------------------------------------------------------------
const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: await ctx.storageState() });
const d = await desk.newPage();
await d.goto(`${BASE}/inicio`);
await d.screenshot({ path: `${SHOTS}/h5-inicio-escritorio.png`, fullPage: true });
await d.goto(`${BASE}/salud`);
await d.screenshot({ path: `${SHOTS}/h5-salud-escritorio.png`, fullPage: true });

if (errors.length) throw new Error(`Errores en la página: ${errors.join(" | ")}`);
await browser.close();
console.log(`\nH5 E2E OK (hoy ${today})`);
