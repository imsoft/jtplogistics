import { describe, expect, it } from "vitest";
import { priceForYear, tariffYear, withIncrease, yearsOf } from "@/lib/client-route-prices";

describe("tarifas por año", () => {
  it("aplica el aumento a centavos", () => {
    expect(withIncrease(38500, 5)).toBe(40425);
    expect(withIncrease(4666.7, 3.5)).toBe(4830.03);
  });
  it("usa la tarifa del año y si no hay, la de respaldo", () => {
    const prices = [{ year: 2026, target: 100 }, { year: 2027, target: 110 }];
    expect(priceForYear(prices, 2027, 90)).toBe(110);
    expect(priceForYear(prices, 2028, 90)).toBe(90);
  });
  it("los años siempre incluyen el actual y van en orden", () => {
    expect(yearsOf([{ prices: [{ year: 2027, target: 1 }] }, { prices: [] }], 2026)).toEqual([2026, 2027]);
  });
  it("el año es el de México (no el de UTC)", () => {
    // 1 de enero 03:00 UTC sigue siendo 31 de diciembre en México.
    expect(tariffYear(new Date("2027-01-01T03:00:00Z"))).toBe(2026);
  });
});
