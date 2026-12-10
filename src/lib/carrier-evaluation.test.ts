import { describe, expect, it } from "vitest";
import { finalStars, generalAverage, isHalfStar, isMonthKey, monthKeyOf, monthLabel, monthlyAverage, scoreShipments, scoreToStars, shipmentMonth, toHalfStars } from "./carrier-evaluation";

const ship = (status: string, incident: string | null = "No", deliveryOutcome: string | null = null) => ({ status, incident, deliveryOutcome });

describe("evaluación de transportistas", () => {
  it("califica con puntualidad, entregas e incidencias", () => {
    const s = scoreShipments([ship("delivered"), ship("delivered_with_delay"), ship("delivered", "Sí")])!;
    expect(s.total).toBe(3);
    expect(s.punctualityScore).toBe(83);
    expect(s.incidentFreeScore).toBe(67);
    expect(s.deliveryRateScore).toBe(100);
    expect(s.overallScore).toBe(83);
  });
  it("un cerrado cuenta con su entrega y sin resultado se deja fuera", () => {
    expect(scoreShipments([ship("returned", "No", "delivered")])!.delivered).toBe(1);
    expect(scoreShipments([ship("returned")])).toBeNull();
  });
  it("estrellas en medias, de 1 a 5", () => {
    expect(scoreToStars(100)).toBe(5);
    expect(scoreToStars(90)).toBe(4.5);
    expect(scoreToStars(83)).toBe(4);
    expect(scoreToStars(10)).toBe(1);
    expect(isHalfStar(4.5)).toBe(true);
    expect(isHalfStar(4.3)).toBe(false);
    expect(isHalfStar(0.5)).toBe(false);
  });
  it("la calificación de JTP manda sobre la automática", () => {
    expect(finalStars(4, 4.5)).toBe(4.5);
    expect(finalStars(4, null)).toBe(4);
    expect(finalStars(null, null)).toBeNull();
  });
  it("agrupa por mes en la zona de la empresa", () => {
    // 1 nov 2026 a las 03:00 UTC todavía es 31 oct en México.
    expect(monthKeyOf(new Date("2026-11-01T03:00:00Z"))).toBe("2026-10");
    expect(shipmentMonth({ pickupDate: null, deliveryDate: new Date("2026-09-15T12:00:00Z"), createdAt: new Date("2026-10-01T12:00:00Z") })).toBe("2026-09");
    expect(monthLabel("2026-10")).toBe("octubre 2026");
    expect(isMonthKey("2026-13")).toBe(false);
  });
});

describe("promedio mensual por departamento", () => {
  it("cada departamento cuenta una vez junto a la automática", () => {
    const r = monthlyAverage(4.5, [
      { department: "Logística", stars: 4 },
      { department: "Logística", stars: 3 },
      { department: "Finanzas", stars: 5 },
    ]);
    expect(r.departments).toEqual([
      { department: "Finanzas", stars: 5, count: 1 },
      { department: "Logística", stars: 3.5, count: 2 },
    ]);
    expect(r.average).toBe(4.3);
    expect(toHalfStars(4.3)).toBe(4.5);
    expect(toHalfStars(4.2)).toBe(4);
  });

  it("sin evaluaciones queda la automática; sin nada, null", () => {
    expect(monthlyAverage(4, []).average).toBe(4);
    expect(monthlyAverage(null, [{ department: "TI", stars: 2 }]).average).toBe(2);
    expect(monthlyAverage(null, []).average).toBeNull();
  });
});

describe("calificación general con el equipo", () => {
  it("promedia los meses solo si alguien evaluó", () => {
    expect(generalAverage([{ autoStars: 4, evaluations: [] }])).toBeNull();
    // Oct: solo automática 5; Nov: (5 + 3) / 2 = 4 → (5 + 4) / 2 = 4.5
    expect(
      generalAverage([
        { autoStars: 5, evaluations: [] },
        { autoStars: 5, evaluations: [{ department: "Logística", stars: 3 }] },
      ]),
    ).toBe(4.5);
  });
});
