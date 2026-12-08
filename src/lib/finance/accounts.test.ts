import { describe, expect, it } from "vitest";
import { accountBalance, balanceSheet, netWorthHistory, reconciliationAdjustment, type AccountInput, type TxnInput } from "./accounts";
import { summarize } from "./transactions";

const debito: AccountInput = { id: "deb", type: "checking", isLiquid: true, openingBalance: 2_000_000, openingDate: "2026-12-01" };
const ahorro: AccountInput = { id: "aho", type: "savings", isLiquid: true, openingBalance: 5_000_000, openingDate: "2026-12-01" };
const cetes: AccountInput = { id: "cet", type: "investment", isLiquid: false, openingBalance: 10_000_000, openingDate: "2026-12-01" };
const tdc: AccountInput = { id: "tdc", type: "credit_card", isLiquid: false, openingBalance: 800_000, openingDate: "2026-12-01" };

describe("saldos", () => {
  it("activo: saldo inicial + flujos", () => {
    const txns: TxnInput[] = [
      { accountId: "deb", date: "2026-12-02", amount: 3_000_000 }, // nómina
      { accountId: "deb", date: "2026-12-03", amount: -45_000 }, // súper
    ];
    expect(accountBalance(debito, txns)).toBe(4_955_000);
  });

  it("pasivo: una compra con tarjeta sube la deuda", () => {
    expect(accountBalance(tdc, [{ accountId: "tdc", date: "2026-12-05", amount: -120_000 }])).toBe(920_000);
  });

  it("ignora movimientos previos a la apertura (ya incluidos en el saldo inicial)", () => {
    expect(accountBalance(debito, [{ accountId: "deb", date: "2026-11-30", amount: -999_999 }])).toBe(2_000_000);
  });

  it("saldo a una fecha", () => {
    const txns = [{ accountId: "deb", date: "2026-12-10", amount: -100_000 }];
    expect(accountBalance(debito, txns, "2026-12-09")).toBe(2_000_000);
    expect(accountBalance(debito, txns, "2026-12-10")).toBe(1_900_000);
    expect(accountBalance(debito, txns, "2026-11-15")).toBe(0);
  });
});

describe("sin doble contabilización", () => {
  // Compra de $1,200 con tarjeta y luego pago de la tarjeta desde débito.
  const txns = [
    { accountId: "tdc", date: "2026-12-05", amount: -120_000, type: "expense" as const, categoryId: "rest" },
    { accountId: "deb", date: "2026-12-20", amount: -120_000, type: "transfer_out" as const, categoryId: null },
    { accountId: "tdc", date: "2026-12-20", amount: 120_000, type: "transfer_in" as const, categoryId: null },
  ];

  it("el gasto se cuenta una sola vez", () => {
    const s = summarize(txns, [{ id: "rest", parentId: null, nature: "discretionary" }]);
    expect(s.expense).toBe(120_000);
    expect(s.income).toBe(0);
  });

  it("el pago de tarjeta mueve el saldo pero no cambia el patrimonio", () => {
    const before = balanceSheet([debito, tdc], txns.slice(0, 1));
    const after = balanceSheet([debito, tdc], txns);
    expect(after.byAccount.deb).toBe(1_880_000);
    expect(after.byAccount.tdc).toBe(800_000);
    expect(after.netWorth).toBe(before.netWorth);
  });

  it("transferencia entre cuentas propias no altera patrimonio ni resumen", () => {
    const t = [
      { accountId: "deb", date: "2026-12-06", amount: -500_000, type: "transfer_out" as const, categoryId: null },
      { accountId: "aho", date: "2026-12-06", amount: 500_000, type: "transfer_in" as const, categoryId: null },
    ];
    expect(balanceSheet([debito, ahorro], t).netWorth).toBe(balanceSheet([debito, ahorro], []).netWorth);
    const s = summarize(t, []);
    expect([s.income, s.expense]).toEqual([0, 0]);
  });
});

describe("balanceSheet", () => {
  it("separa patrimonio total de liquidez", () => {
    const s = balanceSheet([debito, ahorro, cetes, tdc], []);
    expect(s.assets).toBe(17_000_000);
    expect(s.liquid).toBe(7_000_000); // Cetes no es líquido
    expect(s.liabilities).toBe(800_000);
    expect(s.netWorth).toBe(16_200_000);
  });
});

describe("netWorthHistory", () => {
  it("un punto por mes, el último al día de hoy", () => {
    const h = netWorthHistory([debito], [{ accountId: "deb", date: "2027-01-15", amount: 100_000 }], "2027-02-10", 3);
    expect(h.map((p) => p.month)).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(h.map((p) => p.netWorth)).toEqual([2_000_000, 2_100_000, 2_100_000]);
  });
});

describe("conciliación", () => {
  it("activo: banco dice más → ajuste positivo", () => {
    expect(reconciliationAdjustment("checking", 1_000_000, 1_010_050)).toBe(10_050);
  });
  it("tarjeta: el banco dice que debes más → ajuste negativo (sube deuda)", () => {
    expect(reconciliationAdjustment("credit_card", 800_000, 850_000)).toBe(-50_000);
    const adj = reconciliationAdjustment("credit_card", 800_000, 850_000);
    expect(accountBalance(tdc, [{ accountId: "tdc", date: "2026-12-10", amount: adj }])).toBe(850_000);
  });
});
