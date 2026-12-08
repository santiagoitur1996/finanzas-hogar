/** Genera los PNG de la PWA a partir de public/icons/icon.svg. Uso: node scripts/make-icons.mjs */
import { readFileSync } from "node:fs";
import { loadChromium } from "../e2e/load-playwright.mjs";

const svg = readFileSync(new URL("../public/icons/icon.svg", import.meta.url), "utf8");
const chromium = await loadChromium();
const browser = await chromium.launch();
const page = await browser.newPage();
// maskable: fondo a sangre y el dibujo dentro de la zona segura (80 %).
const variants = [
  { file: "icon-192.png", size: 192, maskable: false },
  { file: "icon-512.png", size: 512, maskable: false },
  { file: "icon-maskable-512.png", size: 512, maskable: true },
  { file: "apple-touch-icon.png", size: 180, maskable: true },
];
for (const v of variants) {
  await page.setViewportSize({ width: v.size, height: v.size });
  const inner = v.maskable ? svg.replace('rx="112"', 'rx="0"') : svg;
  const scale = v.maskable ? 0.8 : 1;
  await page.setContent(
    `<html><body style="margin:0;background:${v.maskable ? "#0b0b0d" : "transparent"};display:grid;place-items:center;width:${v.size}px;height:${v.size}px">` +
      `<div style="width:${v.size * scale}px;height:${v.size * scale}px">${inner.replace("<svg ", '<svg width="100%" height="100%" ')}</div></body></html>`,
  );
  await page.screenshot({ path: new URL(`../public/icons/${v.file}`, import.meta.url).pathname, omitBackground: !v.maskable });
}
await browser.close();
console.log("Íconos generados");
