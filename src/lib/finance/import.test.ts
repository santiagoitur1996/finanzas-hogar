import { describe, expect, it } from "vitest";
import { analyzeImport, applyMapping, dedupKey, detectDateOrder, guessMapping, parseAmount, parseDate, type ExistingTxn, type ImportMapping } from "./import";

describe("parseAmount", () => {
  it.each([
    ["1,234.56", 123456],
    ["$1,234.56", 123456],
    ["-1,234.56", -123456],
    ["$-1,234.56", -123456],
    ["-$1,234.56", -123456],
    ["(1,234.56)", -123456],
    ["1,234.56-", -123456],
    ["1.234,56", 123456],
    ["1.234.567,89", 123456789],
    ["1,234,567.89", 123456789],
    ["1,234", 123400],
    ["1,234,567", 123456700],
    ["12,5", 1250],
    ["500", 50000],
    ["+20", 2000],
    ["MXN 1,500.00", 150000],
    ["1 500.00", 150000],
    ["1234.5600000000001", 123456], // artefacto de flotante en XLSX
    ["0.10", 10],
    ["−45.00", -4500], // signo menos tipográfico
  ])("%s → %i", (raw, cents) => {
    expect(parseAmount(raw)).toBe(cents);
  });

  it.each(["", "abc", "12a", "1,23,4", "--", "$"])("%s no es monto", (raw) => {
    expect(parseAmount(raw)).toBeNull();
  });
});

describe("parseDate", () => {
  it.each([
    ["08/12/2026", "dmy", "2026-12-08"],
    ["8/12/26", "dmy", "2026-12-08"],
    ["12/08/2026", "mdy", "2026-12-08"],
    ["2026-12-08", "dmy", "2026-12-08"],
    ["2026/12/08", "mdy", "2026-12-08"],
    ["08-12-2026", "dmy", "2026-12-08"],
    ["08.12.2026 14:30", "dmy", "2026-12-08"],
    ["2026-12-08T10:00:00Z", "dmy", "2026-12-08"],
    ["8-dic-26", "dmy", "2026-12-08"],
    ["08 DIC 2026", "dmy", "2026-12-08"],
    ["08 de diciembre de 2026", "dmy", "2026-12-08"],
    ["5-Sept-2026", "dmy", "2026-09-05"],
    ["15/Aug/2026", "dmy", "2026-08-15"],
    ["20261208", "dmy", "2026-12-08"],
    ["46364", "dmy", "2026-12-08"], // número de serie de Excel
  ] as const)("%s (%s) → %s", (raw, order, iso) => {
    expect(parseDate(raw, order)).toBe(iso);
  });

  it.each(["", "31/02/2026", "13/13/2026", "Saldo final", "1234", "08/12"])("%s no es fecha", (raw) => {
    expect(parseDate(raw, "dmy")).toBeNull();
  });
});

describe("detectDateOrder", () => {
  it("día/mes salvo evidencia de mes/día", () => {
    expect(detectDateOrder(["01/02/2026", "03/04/2026"])).toBe("dmy");
    expect(detectDateOrder(["25/11/2026", "01/12/2026"])).toBe("dmy");
    expect(detectDateOrder(["11/25/2026", "12/01/2026"])).toBe("mdy");
    expect(detectDateOrder(["2026-11-25"])).toBe("ymd");
  });
});

describe("guessMapping y applyMapping", () => {
  const bank = [
    ["BANCO EJEMPLO", "", "", "", ""],
    ["Cuenta: ****1234", "", "", "", ""],
    ["Fecha", "Descripción", "Cargos", "Abonos", "Saldo"],
    ["01/12/2026", "NOMINA QUINCENA", "", "25,000.00", "40,000.00"],
    ["03/12/2026", "OXXO 1234   CDMX", "85.50", "", "39,914.50"],
    ["05/12/2026", "PAGO TDC", "5,000.00", "", "34,914.50"],
    ["", "Total", "5,085.50", "25,000.00", ""],
  ];

  it("detecta encabezados con cargos y abonos (sin confundir el saldo)", () => {
    expect(guessMapping(bank)).toEqual({ headerRow: 2, date: 0, description: 1, amount: null, debit: 2, credit: 3, dateOrder: "dmy", invertSign: false });
  });

  it("aplica el mapeo: abonos positivos, cargos negativos y omite totales", () => {
    const { rows, skipped } = applyMapping(bank, guessMapping(bank));
    expect(rows).toEqual([
      { line: 4, date: "2026-12-01", amount: 2_500_000, description: "NOMINA QUINCENA" },
      { line: 5, date: "2026-12-03", amount: -8_550, description: "OXXO 1234 CDMX" },
      { line: 6, date: "2026-12-05", amount: -500_000, description: "PAGO TDC" },
    ]);
    expect(skipped).toEqual([{ line: 7, reason: "Sin fecha (encabezado, total o nota)" }]);
  });

  it("columna única con signo invertido (tarjeta: cargos positivos)", () => {
    const card = [
      ["Fecha de operación", "Concepto", "Importe"],
      ["12/25/2026", "AMAZON", "1,200.00"],
      ["12/28/2026", "SU PAGO GRACIAS", "-3,000.00"],
      ["12/29/2026", "AJUSTE", "0.00"],
    ];
    const m = guessMapping(card);
    expect(m).toMatchObject({ headerRow: 0, date: 0, description: 1, amount: 2, dateOrder: "mdy" });
    const { rows, skipped } = applyMapping(card, { ...m, invertSign: true });
    expect(rows.map((r) => [r.date, r.amount])).toEqual([
      ["2026-12-25", -120_000],
      ["2026-12-28", 300_000],
    ]);
    expect(skipped).toEqual([{ line: 4, reason: "Monto en cero" }]);
  });

  it("fecha no reconocida se reporta con su texto", () => {
    const m: ImportMapping = { headerRow: null, date: 0, description: 1, amount: 2, debit: null, credit: null, dateOrder: "dmy", invertSign: false };
    expect(applyMapping([["32/01/2026", "X", "1"]], m).skipped).toEqual([{ line: 1, reason: 'Fecha no reconocida: "32/01/2026"' }]);
  });
});

describe("analyzeImport", () => {
  it("lo anterior al saldo inicial no se importa (ya está incluido) ni empareja", () => {
    const out = analyzeImport({
      accountId: "deb",
      accountIsLiability: false,
      openingDate: "2026-12-01",
      hash: (k) => k,
      existing: [{ id: "x", accountId: "tdc", date: "2026-11-30", amount: 500, type: "income", description: null, merchant: null, transferId: null, dedupHash: null }],
      rows: [
        { line: 1, date: "2026-11-30", amount: -500, description: "VIEJO" },
        { line: 2, date: "2026-12-01", amount: -500, description: "NUEVO" },
      ],
    });
    expect(out.map((r) => [r.status, r.kind, r.counterpartTxnId])).toEqual([
      ["before_opening", "expense", null],
      ["new", "transfer", "x"],
    ]);
  });

  const hash = (k: string) => `h:${k}`;
  const tx = (p: Partial<ExistingTxn> & Pick<ExistingTxn, "id" | "date" | "amount">): ExistingTxn => ({
    accountId: "deb",
    type: p.amount > 0 ? "income" : "expense",
    description: null,
    merchant: null,
    transferId: null,
    dedupHash: null,
    ...p,
  });
  const row = (line: number, date: string, amount: number, description: string) => ({ line, date, amount, description });

  it("duplicado exacto, posible duplicado y nuevo; cada existente empareja una sola vez", () => {
    const existing = [
      tx({ id: "a", date: "2026-12-03", amount: -8550, merchant: "Oxxo 1234 cdmx" }), // misma descripción normalizada
      tx({ id: "b", date: "2026-12-04", amount: -12000, description: "Gasolina" }), // ±3 días, otra descripción
      tx({ id: "c", date: "2026-12-01", amount: -9900, dedupHash: hash(dedupKey("deb", "2026-12-01", -9900, "NETFLIX.COM")) }), // descripción editada, mismo hash
      tx({ id: "adj", date: "2026-12-01", amount: -500, type: "adjustment" }), // ajustes no cuentan
    ];
    const out = analyzeImport({
      accountId: "deb",
      accountIsLiability: false, openingDate: "2026-11-01",
      existing,
      hash,
      rows: [
        row(1, "2026-12-03", -8550, "OXXO 1234 CDMX"),
        row(2, "2026-12-03", -8550, "OXXO 1234 CDMX"), // segundo café el mismo día: nuevo
        row(3, "2026-12-06", -12000, "PEMEX 55"),
        row(4, "2026-12-01", -9900, "NETFLIX.COM"),
        row(5, "2026-12-01", -500, "COMISION"),
        row(6, "2026-12-01", 2_500_000, "NOMINA"),
      ],
    });
    expect(out.map((r) => [r.line, r.status, r.match?.id ?? null, r.kind])).toEqual([
      [1, "duplicate", "a", "expense"],
      [2, "new", null, "expense"],
      [3, "possible_duplicate", "b", "expense"],
      [4, "duplicate", "c", "expense"],
      [5, "new", null, "expense"],
      [6, "new", null, "income"],
    ]);
    expect(out[0].hash).toBe("h:deb|2026-12-03|-8550|oxxo 1234 cdmx");
  });

  it("posible duplicado fuera de ±3 días o con monto distinto no aplica", () => {
    const out = analyzeImport({
      accountId: "deb",
      accountIsLiability: false, openingDate: "2026-11-01",
      hash,
      existing: [tx({ id: "a", date: "2026-12-01", amount: -1000 }), tx({ id: "b", date: "2026-12-10", amount: -1002 })],
      rows: [row(1, "2026-12-05", -1000, "X"), row(2, "2026-12-10", -1000, "Y")],
    });
    expect(out.map((r) => r.status)).toEqual(["new", "new"]);
    const near = analyzeImport({ accountId: "deb", accountIsLiability: false, openingDate: "2026-11-01", hash, existing: [tx({ id: "b", date: "2026-12-10", amount: -1001 })], rows: [row(2, "2026-12-10", -1000, "Y")] });
    expect(near[0].status).toBe("possible_duplicate");
  });

  it("propone traspaso con un movimiento de monto opuesto en otra cuenta (±2 días, el más cercano)", () => {
    const existing = [
      tx({ id: "far", accountId: "tdc", date: "2026-12-08", amount: 500_000 }), // 3 días: fuera
      tx({ id: "near", accountId: "tdc", date: "2026-12-06", amount: 500_000 }),
      tx({ id: "leg", accountId: "aho", date: "2026-12-05", amount: 500_000, type: "transfer_in", transferId: "t1" }), // ya es traspaso
      tx({ id: "msi", accountId: "aho", date: "2026-12-05", amount: 500_000, locked: true }), // protegido
    ];
    const out = analyzeImport({ accountId: "deb", accountIsLiability: false, openingDate: "2026-11-01", hash, existing, rows: [row(1, "2026-12-05", -500_000, "PAGO TDC")] });
    expect(out[0]).toMatchObject({ status: "new", kind: "transfer", counterpartAccountId: "tdc", counterpartTxnId: "near" });
  });

  it("en una tarjeta, un abono sin contrapartida se propone como traspaso por asignar", () => {
    const out = analyzeImport({ accountId: "tdc", accountIsLiability: true, openingDate: "2026-11-01", hash, existing: [], rows: [row(1, "2026-12-05", 300_000, "SU PAGO GRACIAS"), row(2, "2026-12-06", -1000, "AMAZON")] });
    expect(out.map((r) => [r.kind, r.counterpartAccountId])).toEqual([
      ["transfer", null],
      ["expense", null],
    ]);
  });
});
