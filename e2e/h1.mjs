import { loadChromium } from "./load-playwright.mjs";
const chromium = await loadChromium();

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS ?? "/tmp";
const run = Date.now();
const ana = `ana.${run}@test.local`;
const beto = `beto.${run}@test.local`;
const pass = "contrasena-segura-123";

const browser = await chromium.launch();
const log = (...a) => console.log("✔", ...a);

// --- Ana: registro → hogar → invitación
const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctxA.grantPermissions(["clipboard-read", "clipboard-write"]);
const a = await ctxA.newPage();
const errors = [];
a.on("pageerror", (e) => errors.push(e.message));

await a.goto(`${BASE}/inicio`);
await a.waitForURL(/\/login/);
log("sin sesión redirige a /login");

await a.goto(`${BASE}/registro`);
await a.fill("#email", ana);
await a.fill("#password", "corta");
await a.click("button[type=submit]");
await a.getByText("Usa al menos 10 caracteres.").waitFor();
log("validación de contraseña corta");

await a.fill("#password", pass);
await a.click("button[type=submit]");
await a.waitForURL(/\/bienvenida/);
await a.fill("#displayName", "Ana");
await a.fill("#householdName", "Casa de prueba");
await a.click("button[type=submit]");
await a.waitForURL(/\/primeros-pasos/);
await a.getByRole("heading", { name: "Configura tu centro financiero" }).waitFor();
await a.goto(`${BASE}/inicio`);
await a.getByRole("heading", { name: "Hola, Ana" }).waitFor();
await a.screenshot({ path: `${SHOTS}/h1-inicio-movil.png` });
log("hogar creado, inicio visible");

await a.goto(`${BASE}/ajustes`);
await a.fill("#email", beto);
await a.getByRole("button", { name: "Generar invitación" }).click();
const link = await a.locator("code").innerText();
if (!link.includes("/invitacion/")) throw new Error("No se generó el enlace");
await a.screenshot({ path: `${SHOTS}/h1-ajustes-invitacion.png` });
log("invitación generada");

// --- Beto: abre enlace sin sesión → registro → acepta
const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
const b = await ctxB.newPage();
b.on("pageerror", (e) => errors.push(e.message));
await b.goto(link);
await b.getByRole("link", { name: "Crear cuenta para aceptar" }).click();
await b.waitForURL(/\/registro\?next=/);
await b.fill("#email", beto);
await b.fill("#password", pass);
await b.click("button[type=submit]");
await b.waitForURL(/\/invitacion\//);
await b.fill("#displayName", "Beto");
await b.getByRole("button", { name: "Unirme al hogar" }).click();
await b.waitForURL(/\/primeros-pasos/);
await b.goto(`${BASE}/inicio`);
await b.getByRole("heading", { name: "Hola, Beto" }).waitFor();
log("pareja se unió al hogar");

await b.goto(`${BASE}/ajustes`);
await b.getByText("Ana", { exact: true }).waitFor();
if (await b.getByRole("button", { name: "Generar invitación" }).count()) throw new Error("Miembro no debe poder invitar");
log("pareja ve a ambos miembros y no puede invitar");

// --- Ana ve a Beto; escritorio en modo oscuro
const ctxD = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "dark", storageState: await ctxA.storageState() });
const d = await ctxD.newPage();
await d.goto(`${BASE}/ajustes`);
await d.getByText("Beto", { exact: true }).waitFor();
await d.screenshot({ path: `${SHOTS}/h1-ajustes-escritorio-oscuro.png` });
log("dueña ve a la pareja (escritorio, modo oscuro)");

// --- Cerrar sesión
await b.getByRole("button", { name: "Cerrar sesión" }).click();
await b.waitForURL(/\/login/);
await b.goto(`${BASE}/inicio`);
await b.waitForURL(/\/login/);
log("cerrar sesión protege rutas");

// --- Redirección abierta bloqueada
const e = await (await browser.newContext()).newPage();
await e.goto(`${BASE}/login?next=//evil.com`);
await e.fill("#email", ana);
await e.fill("#password", pass);
await e.click("button[type=submit]");
await e.waitForURL(/localhost:3000\/inicio/);
log("next=//evil.com no redirige fuera");

if (errors.length) throw new Error("Errores de página: " + errors.join("; "));
await browser.close();
console.log("TODO OK");
