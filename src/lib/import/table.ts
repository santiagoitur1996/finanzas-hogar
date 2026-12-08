/**
 * Lectura de archivos de estado de cuenta a una tabla de texto (string[][]).
 * Corre en el navegador: el archivo nunca se sube tal cual, solo las filas que el usuario confirma.
 */
import { strFromU8, unzipSync } from "fflate";

export type Table = string[][];

export const MAX_ROWS = 5000;

/** UTF-8 si es válido; si no, Windows-1252 (común en exportaciones de bancos mexicanos). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Separador más frecuente fuera de comillas en las primeras líneas: , ; tab o |. */
export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 20);
  let best = ",";
  let bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const counts = sample.map((line) => {
      let n = 0;
      let quoted = false;
      for (const ch of line) {
        if (ch === '"') quoted = !quoted;
        else if (ch === d && !quoted) n++;
      }
      return n;
    });
    // Preferir el separador que aparece de forma consistente en muchas líneas.
    const score = counts.filter((n) => n > 0).length * 1000 + Math.max(0, ...counts);
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

/** CSV estilo RFC 4180: comillas dobles, comillas escapadas (""), saltos de línea dentro de comillas. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): Table {
  const rows: Table = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return clean(rows);
}

/** Quita filas vacías y espacios alrededor de cada celda. */
function clean(rows: Table): Table {
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const unescapeXml = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => {
    const k = e.toLowerCase();
    if (k === "lt") return "<";
    if (k === "gt") return ">";
    if (k === "quot") return '"';
    if (k === "apos") return "'";
    if (k === "amp") return "&";
    return String.fromCodePoint(k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
  });

/** Texto de un nodo <si> o <is>: concatena todos los <t> (incluye texto con formato enriquecido). */
const textRuns = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join("");

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Primera hoja de un .xlsx. Las fechas llegan como número de serie de Excel (p. ej. "46364");
 * `parseDate` las reconoce. Los números se devuelven tal cual vienen en el XML (sin formato de miles).
 */
export function parseXlsx(bytes: Uint8Array): Table {
  const files = unzipSync(bytes, { filter: (f) => f.name.startsWith("xl/") });
  const read = (name: string) => (files[name] ? strFromU8(files[name]) : null);

  const shared = [...(read("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textRuns(m[1]));

  // Primera hoja según el libro (no necesariamente sheet1.xml).
  let sheetPath = "xl/worksheets/sheet1.xml";
  const workbook = read("xl/workbook.xml");
  const rels = read("xl/_rels/workbook.xml.rels");
  const firstRid = workbook && /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  if (firstRid && rels) {
    const target = new RegExp(`<Relationship\\b[^>]*\\bId="${firstRid}"[^>]*\\bTarget="([^"]+)"`).exec(rels)?.[1] ??
      new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${firstRid}"`).exec(rels)?.[1];
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  }
  const sheet = read(sheetPath);
  if (!sheet) throw new Error("El archivo no tiene hojas legibles");

  const rows: Table = [];
  for (const rm of sheet.matchAll(/<row\b(?:[^>]*[^/>])?>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const body = cm[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const idx = ref ? columnIndex(ref) : row.length;
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = "";
      if (type === "s") value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = textRuns(body);
      else if (type === "b") value = v === "1" ? "VERDADERO" : "FALSO";
      else if (v !== undefined) value = unescapeXml(v);
      while (row.length < idx) row.push("");
      row[idx] = value;
    }
    rows.push(row);
    if (rows.length > MAX_ROWS + 50) break;
  }
  return clean(rows);
}

/**
 * Tabla → CSV (RFC 4180, CRLF). Las celdas de texto que empiezan con = + - @ se prefijan con ' para que Excel
 * no las ejecute como fórmula (inyección CSV); los números con signo se dejan tal cual.
 */
export function toCsv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
