import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysBetween, parseIsoDate, todayIso, withDayOfMonth } from "./dates";

describe("fechas", () => {
  it("días hasta la boda desde 2026-12-08", () => {
    expect(daysBetween("2026-12-08", "2027-09-25")).toBe(291);
  });

  it("addMonths acota al fin de mes", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2027-03-15", -3)).toBe("2026-12-15");
  });

  it("addDays cruza años", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("withDayOfMonth acota (corte día 31 en febrero)", () => {
    expect(withDayOfMonth("2027-02-10", 31)).toBe("2027-02-28");
  });

  it("rechaza fechas imposibles", () => {
    expect(() => parseIsoDate("2027-02-30")).toThrow();
    expect(() => parseIsoDate("2027-13-01")).toThrow();
  });

  it("hoy en Ciudad de México (UTC-6)", () => {
    // 2026-12-09 03:00 UTC = 2026-12-08 21:00 en CDMX
    expect(todayIso(new Date("2026-12-09T03:00:00Z"))).toBe("2026-12-08");
  });
});
