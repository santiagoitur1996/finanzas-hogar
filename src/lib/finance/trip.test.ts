import { describe, expect, it } from "vitest";
import { effectiveDeadline, fundingCheckpoints, tripCost, type TripItem } from "./trip";

const items: TripItem[] = [
  { id: "hotel", destination: "Ciudad del Cabo", category: "hotel", supplier: "Hotel", currency: "ZAR", amount: 5_000_000, fxRate: "1.05", status: "booked", paymentDueDate: "2027-06-01" },
  { id: "vuelo", destination: "Sudáfrica", category: "flight", supplier: null, currency: "MXN", amount: 6_000_000, fxRate: "1", status: "quoted", paymentDueDate: "2027-03-01" },
  { id: "safari", destination: "Kruger", category: "safari", supplier: null, currency: "USD", amount: 300_000, fxRate: "18.5", status: "paid", paymentDueDate: null },
  { id: "seguro", destination: "Sudáfrica", category: "insurance", supplier: null, currency: "USD", amount: 20_000, fxRate: "18", status: "estimated", paymentDueDate: "2027-08-01" },
];
const payments = [{ itemId: "hotel", date: "2026-11-01", amount: 2_000_000, amountMxn: 2_100_000 }];

describe("tripCost", () => {
  const cost = tripCost(items, payments, { ZAR: "1.10" }, 800);

  it("pagado al TC real, pendiente al TC de referencia (o el de la cotización)", () => {
    const hotel = cost.items.find((c) => c.item.id === "hotel")!;
    expect([hotel.paidMxn, hotel.pendingCur, hotel.pendingMxn, hotel.rateSource]).toEqual([2_100_000, 3_000_000, 3_300_000, "reference"]);
    const seguro = cost.items.find((c) => c.item.id === "seguro")!;
    expect([seguro.pendingMxn, seguro.rateSource]).toEqual([360_000, "item"]);
  });

  it("partida pagada fuera de tus cuentas se valúa a su TC", () => {
    expect(cost.paidOutsideMxn).toBe(5_550_000);
  });

  it("total = pagado + pendiente + 8 % de contingencia sobre lo pendiente en moneda extranjera", () => {
    expect(cost.pendingMxn).toBe(9_660_000);
    expect(cost.contingency).toBe(292_800); // 8 % × 36,600
    expect(cost.total).toBe(2_100_000 + 5_550_000 + 9_660_000 + 292_800);
  });
});

describe("fundingCheckpoints", () => {
  const cost = tripCost(items, payments, { ZAR: "1.10" }, 800);
  const cps = fundingCheckpoints(cost, 7_000_000, 800, "2027-09-25", "2026-12-01");

  it("cada partida debe estar cubierta antes de su fecha de pago", () => {
    expect(cps.map((c) => [c.date, c.cumulative, c.funded, c.shortfall])).toEqual([
      ["2027-03-01", 6_000_000, true, 0],
      ["2027-06-01", 9_564_000, false, 2_564_000],
      ["2027-08-01", 9_952_800, false, 2_952_800],
    ]);
    expect(cps[1].requiredMonthly).toBe(428_837); // 25,640 × 30.44 / 182 días
  });

  it("fecha límite efectiva = primera fecha sin cubrir", () => {
    expect(effectiveDeadline(cps, "2027-09-25")).toBe("2027-06-01");
    expect(effectiveDeadline(fundingCheckpoints(cost, 99_999_999, 800, "2027-09-25", "2026-12-01"), "2027-09-25")).toBe("2027-09-25");
  });
});
