import { describe, expect, it } from "vitest";
import { conceptFromLines, linesTotals, readBillingLines } from "./billing-lines";

describe("readBillingLines", () => {
  it("lee importes con formato y descarta renglones vacíos", () => {
    const r = readBillingLines([
      { concept: " flete gdl – mty ", amount: "13,500.00", ivaRate: "0.16" },
      { concept: "", amount: "" },
      { concept: "maniobras", amount: 1500, ivaRate: 0 },
    ]);
    expect(r).toEqual({
      ok: true,
      lines: [
        { concept: "flete gdl – mty", amount: 13500, ivaRate: 0.16 },
        { concept: "maniobras", amount: 1500, ivaRate: 0 },
      ],
    });
  });

  it("rechaza importes en cero o tasas que no existen", () => {
    expect(readBillingLines([{ concept: "flete", amount: "0" }]).ok).toBe(false);
    expect(readBillingLines([{ concept: "flete", amount: "abc" }]).ok).toBe(false);
    expect(readBillingLines([{ concept: "flete", amount: 100, ivaRate: 0.5 }]).ok).toBe(false);
  });

  it("sin lista no hay renglones", () => {
    expect(readBillingLines(undefined)).toEqual({ ok: true, lines: [] });
    expect(readBillingLines(null)).toEqual({ ok: true, lines: [] });
  });
});

describe("linesTotals", () => {
  it("suma el IVA de cada renglón con su tasa", () => {
    const t = linesTotals([
      { concept: "flete", amount: 13500, ivaRate: 0.16 },
      { concept: "maniobras", amount: 1500, ivaRate: 0.16 },
    ]);
    expect(t).toEqual({ subtotal: 15000, iva: 2400, ivaWithheld: 0, total: 17400, ivaRate: 0.16 });
  });

  it("con tasas distintas guarda la tasa efectiva y aplica la retención al subtotal", () => {
    const t = linesTotals(
      [
        { concept: "flete", amount: 10000, ivaRate: 0.16 },
        { concept: "exento", amount: 10000, ivaRate: 0 },
      ],
      0.04
    );
    expect(t).toEqual({ subtotal: 20000, iva: 1600, ivaWithheld: 800, total: 20800, ivaRate: 0.08 });
  });
});

describe("conceptFromLines", () => {
  it("junta los conceptos y deja null si no hay", () => {
    expect(conceptFromLines([{ concept: "flete", amount: 1, ivaRate: 0.16 }, { concept: "", amount: 1, ivaRate: 0.16 }, { concept: "maniobras", amount: 1, ivaRate: 0 }])).toBe("flete · maniobras");
    expect(conceptFromLines([])).toBeNull();
  });
});
