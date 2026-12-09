import { describe, expect, it } from "vitest";
import { quincenaAdvice, type AdviceGoal } from "./advice";
import { currentPayPeriod, quincenaPlan, type PlanLine } from "./paycycle";

const period = currentPayPeriod("2026-12-08", { first: 15, second: 31 });
const line = (amount: number): PlanLine => ({ label: "x", date: "2026-12-10", amount });
const plan = (o: { income: number; fixed?: number; savings?: number; limit?: number; spent?: number; carryover?: number }) =>
  quincenaPlan({
    period,
    incomes: o.income ? [line(o.income)] : [],
    fixed: o.fixed ? [line(o.fixed)] : [],
    cards: [],
    savings: o.savings ? [line(o.savings)] : [],
    discretionaryLimit: o.limit ?? 700_000,
    spent: o.spent ?? 0,
    carryover: o.carryover ?? 0,
  });
const goal = (o: Partial<AdviceGoal> = {}): AdviceGoal => ({
  name: "Luna de miel",
  href: "/metas/1",
  risk: "low",
  requiredMonthly: 2_000_000,
  savingsThisPeriod: 1_000_000,
  ...o,
});
const titles = (a: ReturnType<typeof quincenaAdvice>) => a.map((x) => x.title);

describe("recomendaciones de la quincena", () => {
  it("sin plan: invita a configurarlo; sin ingreso: a registrar la nómina", () => {
    expect(titles(quincenaAdvice({ plan: null, mainGoal: null, overdueExpected: [] }))).toEqual(["Arma tu plan de quincena"]);
    const a = quincenaAdvice({ plan: plan({ income: 0 }), mainGoal: null, overdueExpected: [] });
    expect(a[0]).toMatchObject({ level: "warning", title: "Registra tu nómina", href: "/movimientos/recurrentes/nueva" });
  });

  it("sin ingreso en la quincena pero con nómina por empezar: dice cuándo arranca", () => {
    const a = quincenaAdvice({ plan: plan({ income: 0 }), mainGoal: null, overdueExpected: [], nextIncomeDate: "2026-12-15" });
    expect(a[0]).toMatchObject({ level: "info", title: "Tu plan arranca el 15 dic" });
    expect(a.some((x) => x.title === "Registra tu nómina")).toBe(false);
  });

  it("faltante crítico: dice cuánto falta y si pausar el ahorro lo cubre", () => {
    const a = quincenaAdvice({ plan: plan({ income: 1_000_000, fixed: 1_100_000, savings: 300_000 }), mainGoal: null, overdueExpected: [] });
    expect(a[0].level).toBe("critical");
    expect(a[0].detail).toContain("Faltan $4,000.00");
    expect(a[0].detail).toContain("aún faltan $1,000.00");
  });

  it("faltante cubierto con el saldo libre: aviso, no urgente, y lo que quedaría", () => {
    // Ingreso 26,130; tarjetas+ahorro+fijos 75,072 → faltan 48,942; saldo libre 73,150.
    const a = quincenaAdvice({ plan: plan({ income: 2_613_000, fixed: 6_507_200, savings: 1_000_000, carryover: 7_315_000 }), mainGoal: null, overdueExpected: [] });
    expect(a[0]).toMatchObject({ level: "warning", title: "Esta quincena usas $48,942.00 de tu saldo" });
    expect(a[0].detail).toContain("tu saldo libre ($73,150.00) lo cubre y con tus salidas completas te quedarían $17,208.00.");
    expect(a.some((x) => x.level === "critical")).toBe(false);
  });

  it("ni con el saldo alcanza: urgente con lo que falta", () => {
    const a = quincenaAdvice({ plan: plan({ income: 1_000_000, fixed: 2_000_000, carryover: 400_000 }), mainGoal: null, overdueExpected: [] });
    expect(a[0]).toMatchObject({ level: "critical", title: "Ni con tu saldo alcanza esta quincena" });
    expect(a[0].detail).toContain("Faltan $6,000.00");
  });

  it("el saldo libre completa el tope de salidas", () => {
    const a = quincenaAdvice({ plan: plan({ income: 1_500_000, fixed: 1_000_000, carryover: 500_000 }), mainGoal: null, overdueExpected: [] });
    expect(a.find((x) => x.title === "Completas tus salidas con tu saldo")!.detail).toContain("tomarías hasta $2,000.00 de tu saldo libre");
    expect(a.some((x) => x.title.startsWith("No alcanza"))).toBe(false);
  });

  it("no alcanza para el tope: propone bajar salidas o ahorro", () => {
    const a = quincenaAdvice({ plan: plan({ income: 1_500_000, fixed: 500_000, savings: 500_000 }), mainGoal: null, overdueExpected: [] });
    const w = a.find((x) => x.title.startsWith("No alcanza"))!;
    expect(w.detail).toContain("Baja tus salidas a $5,000.00");
    expect(w.detail).toContain("aparta $2,000.00 menos de ahorro");
  });

  it("ritmo de salidas: bien, atención y excedido", () => {
    const ok = quincenaAdvice({ plan: plan({ income: 2_000_000, limit: 700_000, spent: 100_000 }), mainGoal: null, overdueExpected: [] });
    expect(ok.find((x) => x.title.startsWith("Salidas"))).toMatchObject({ level: "good", title: "Salidas: te quedan $6,000.00" });
    const watch = quincenaAdvice({ plan: plan({ income: 2_000_000, spent: 600_000 }), mainGoal: null, overdueExpected: [] });
    expect(watch.find((x) => x.title.startsWith("Llevas"))!.detail).toContain("Te quedan $1,000.00 para 7 días");
    const over = quincenaAdvice({ plan: plan({ income: 2_000_000, spent: 800_000 }), mainGoal: null, overdueExpected: [] });
    expect(over[0]).toMatchObject({ level: "critical", title: "Te pasaste $1,000.00 en salidas" });
  });

  it("margen positivo: a la meta si va atrasada, si no al colchón", () => {
    const behind = quincenaAdvice({ plan: plan({ income: 2_000_000 }), mainGoal: goal({ risk: "high" }), overdueExpected: [] });
    expect(behind.find((x) => x.title.startsWith("Te sobran"))).toMatchObject({ title: "Te sobran $13,000.00 esta quincena", href: "/metas/1" });
    const fine = quincenaAdvice({ plan: plan({ income: 2_000_000 }), mainGoal: goal(), overdueExpected: [] });
    expect(fine.find((x) => x.title.startsWith("Te sobran"))!.href).toBe("/metas");
  });

  it("ahorro fijo vs lo que pide la meta principal (mensual / 2)", () => {
    const none = quincenaAdvice({ plan: null, mainGoal: goal({ savingsThisPeriod: 0 }), overdueExpected: [] });
    expect(none.find((x) => x.title.startsWith("Define"))!.detail).toContain("$10,000.00 por quincena");
    const low = quincenaAdvice({ plan: null, mainGoal: goal({ savingsThisPeriod: 600_000 }), overdueExpected: [] });
    expect(low.find((x) => x.title.includes("no alcanza"))!.detail).toContain("($4,000.00 más)");
    const enough = quincenaAdvice({ plan: null, mainGoal: goal({ savingsThisPeriod: 1_000_000 }), overdueExpected: [] });
    expect(titles(enough)).toEqual(["Arma tu plan de quincena"]);
    const done = quincenaAdvice({ plan: null, mainGoal: goal({ risk: "done", savingsThisPeriod: 0 }), overdueExpected: [] });
    expect(titles(done)).toEqual(["Arma tu plan de quincena"]);
  });

  it("ahorro fijo + comisiones para la meta: cuánto deben aportar las comisiones", () => {
    const a = quincenaAdvice({ plan: null, mainGoal: goal({ savingsThisPeriod: 1_000_000, requiredMonthly: 5_800_000, earmarkedPending: 5_400_000 }), overdueExpected: [] });
    const c = a.find((x) => x.href === "/ingresos-esperados")!;
    expect(c).toMatchObject({ level: "info", title: "Tus comisiones deben aportar $38,000.00 al mes a Luna de miel" });
    expect(c.detail).toContain("cubre $10,000.00 de $29,000.00 por quincena");
    expect(c.detail).toContain("$54,000.00 en comisiones esperadas");
    expect(a.some((x) => x.title.includes("no alcanza"))).toBe(false);
  });

  it("comisiones vencidas: pregunta si ya entraron", () => {
    const a = quincenaAdvice({
      plan: null,
      mainGoal: null,
      overdueExpected: [
        { description: "Comisión noviembre", amount: 1_500_000, expectedDate: "2026-12-01" },
        { description: "Bono", amount: 500_000, expectedDate: "2026-12-05" },
      ],
    });
    const q = a.find((x) => x.href === "/ingresos-esperados")!;
    expect(q.title).toBe("¿Ya entró Comisión noviembre?");
    expect(q.detail).toContain("Hay 1 más pendientes ($5,000.00)");
  });

  it("ordena por severidad", () => {
    const a = quincenaAdvice({ plan: plan({ income: 2_000_000, spent: 800_000 }), mainGoal: goal({ savingsThisPeriod: 0 }), overdueExpected: [] });
    const order = ["critical", "warning", "info", "good"];
    const levels = a.map((x) => order.indexOf(x.level));
    expect(levels).toEqual([...levels].sort((x, y) => x - y));
  });
});
