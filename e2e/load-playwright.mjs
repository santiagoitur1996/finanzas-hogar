import { execSync } from "node:child_process";
import { createRequire } from "node:module";

/** Usa Playwright del proyecto si existe; si no, el instalado globalmente. */
export async function loadChromium() {
  try {
    return (await import("playwright")).chromium;
  } catch {
    const root = execSync("npm root -g").toString().trim();
    return createRequire(`${root}/`)("playwright").chromium;
  }
}
