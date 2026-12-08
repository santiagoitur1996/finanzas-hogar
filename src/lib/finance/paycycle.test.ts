import { describe, expect, it } from "vitest";
import { currentPayPeriod, discretionarySpent, payDatesInMonth, quincenaPlan, type PlanLine } from "./paycycle";

const DAYS = { first: 15, second: 31 };
const line = (amount: number, date = "2026-12-15"): PlanLine => ({ label: "x", date, amount });

describe("fechas de pago", () => {
  it("el 31 se acota al último día del mes", () => {
    expect(payDatesInMonth(2026, 12, DAYS)).toEqual(["2026-12-15", "2026-12-31"]);
    expect(payDatesInMonth(2026, 11, DAYS)).toEqual(["2026-11-15", "2026-11-30"]);
    expect(payDatesInMonth(2027, 2, DAYS)).toEqual(["2027-02-15", "2027-02-28"]);
    expect(payDatesInMonth(2028, 2, DAYS)).toEqual(["2028-02-15", "2028-02-29"]);
  });
});

describe("periodo de pago actual", () => {
  it("entre pagos: desde el último pago hasta la víspera del siguiente", () => {
    const p = currentPayPeriod("2026-12-08", DAYS);
    expect(p).toMatchObject({ start: "2026-11-30", end: "2026-12-14", nextPay: "2026-12-15", totalDays: 15 });
    expect(p.daysLeft).toBe(7); // del 8 al 14
    expect(p.elapsedDays).toBe(9); // del 30 de nov al 8 de dic
  });

  it("el día de pago abre un periodo nuevo", () => {
    const p = currentPayPeriod("2026-12-15", DAYS);
    expect(p).toMatchObject({ start: "2026-12-15", end: "2026-12-30", nextPay: "2026-12-31", totalDays: 16, elapsedDays: 1 });
    expect(currentPayPeriod("2026-12-31", DAYS)).toMatchObject({ start: "2026-12-31", end: "2027-01-14", nextPay: "2027-01-15" });
  });

  it("cruza meses cortos (febrero)", () => {
    expect(currentPayPeriod("2027-02-20", DAYS)).toMatchObject({ start: "2027-02-15", end: "2027-02-27", nextPay: "2027-02-28", totalDays: 13 });
    expect(currentPayPeriod("2027-03-01", DAYS)).toMatchObject({ start: "2027-02-28", nextPay: "2027-03-15" });
  });

  it("acepta otros días de pago", () => {
    expect(currentPayPeriod("2026-12-03", { first: 10, second: 25 })).toMatchObject({ start: "2026-11-25", nextPay: "2026-12-10" });
  });
});

describe("plan de quincena", () => {
  const period = currentPayPeriod("2026-12-08", DAYS); // 15 días, 9 transcurridos, 7 restantes

  it("reparte el ingreso en bolsas y deja margen", () => {
    const p = quincenaPlan({
      period,
      incomes: [line(2_500_000)],
      fixed: [line(300_000), line(150_000)],
      cards: [line(600_000)],
      savings: [line(500_000)],
      discretionaryLimit: 700_000,
      spent: 200_000,
    });
    expect(p).toMatchObject({ income: 2_500_000, fixed: 450_000, cards: 600_000, savings: 500_000, available: 950_000 });
    expect(p.discretionaryBudget).toBe(700_000);
    expect(p.margin).toBe(250_000);
    expect(p.remaining).toBe(500_000);
    expect(p.dailyRemaining).toBe(Math.floor(500_000 / 7));
    expect(p.usedBp).toBe(2_857);
    expect(p.expectedByToday).toBe(420_000);
    expect(p.status).toBe("ok");
  });

  it("si no alcanza para el tope, el presupuesto se acota y el margen es negativo", () => {
    const p = quincenaPlan({ period, incomes: [line(1_000_000)], fixed: [line(500_000)], cards: [], savings: [], discretionaryLimit: 700_000, spent: 0 });
    expect(p.available).toBe(500_000);
    expect(p.discretionaryBudget).toBe(500_000);
    expect(p.margin).toBe(-200_000);
  });

  it("faltante: compromisos mayores al ingreso dejan presupuesto 0", () => {
    const p = quincenaPlan({ period, incomes: [line(1_000_000)], fixed: [line(800_000)], cards: [line(400_000)], savings: [], discretionaryLimit: 700_000, spent: 0 });
    expect(p.available).toBe(-200_000);
    expect(p.discretionaryBudget).toBe(0);
    expect(p.usedBp).toBeNull();
    expect(p.dailyRemaining).toBe(0);
  });

  it("estados: sin ingreso, atención por uso o ritmo, excedido", () => {
    const base = { period, fixed: [], cards: [], savings: [], discretionaryLimit: 700_000 };
    expect(quincenaPlan({ ...base, incomes: [], spent: 0 }).status).toBe("no_income");
    // 80 % usado.
    expect(quincenaPlan({ ...base, incomes: [line(2_000_000)], spent: 560_000 }).status).toBe("watch");
    // Ritmo: a 9/15 días tocaba 420,000; 15 % más = 483,000.
    expect(quincenaPlan({ ...base, incomes: [line(2_000_000)], spent: 483_000 }).status).toBe("ok");
    expect(quincenaPlan({ ...base, incomes: [line(2_000_000)], spent: 483_100 }).status).toBe("watch");
    const over = quincenaPlan({ ...base, incomes: [line(2_000_000)], spent: 750_000 });
    expect(over.status).toBe("over");
    expect(over.remaining).toBe(-50_000);
    expect(over.dailyRemaining).toBe(0);
  });
});

describe("gasto en salidas", () => {
  const categories = [
    { id: "rest", parentId: null },
    { id: "cafe", parentId: "rest" },
    { id: "trans", parentId: null },
    { id: "uber", parentId: "trans" },
    { id: "gas", parentId: "trans" },
  ];
  const t = (date: string, amount: number, categoryId: string | null, type = "expense", memberId = "yo") => ({ date, amount, categoryId, type, memberId });
  const args = (txns: ReturnType<typeof t>[]) => ({ txns, categories, selected: ["rest", "uber"], memberId: "yo", from: "2026-11-30", to: "2026-12-14" });

  it("suma categorías seleccionadas y sus subcategorías; excluye otras, otros miembros y fuera de periodo", () => {
    const spent = discretionarySpent(
      args([
        t("2026-12-01", -50_000, "rest"),
        t("2026-12-02", -8_000, "cafe"),
        t("2026-12-03", -12_000, "uber"),
        t("2026-12-03", -90_000, "gas"), // transporte no seleccionado
        t("2026-12-04", -40_000, "rest", "expense", "pareja"),
        t("2026-11-29", -10_000, "rest"),
        t("2026-12-15", -10_000, "rest"),
        t("2026-12-05", -30_000, "rest", "transfer"),
        t("2026-12-06", -5_000, null),
      ]),
    );
    expect(spent).toBe(70_000);
  });

  it("los reembolsos restan y el resultado nunca es negativo", () => {
    expect(discretionarySpent(args([t("2026-12-01", -50_000, "rest"), t("2026-12-02", 20_000, "rest")]))).toBe(30_000);
    expect(discretionarySpent(args([t("2026-12-02", 20_000, "rest")]))).toBe(0);
  });

  it("sin categorías seleccionadas no cuenta nada", () => {
    expect(discretionarySpent({ ...args([t("2026-12-01", -50_000, "rest")]), selected: [] })).toBe(0);
  });
});
