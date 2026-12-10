import { describe, expect, it } from "vitest";
import { ecoNumber, incidentWhere, sortByEco } from "@/lib/shipment-filters";

describe("filtros de embarques", () => {
  it("ordena los ECO por número", () => {
    const rows = [{ eco: "J - 16400" }, { eco: null }, { eco: "J-9" }, { eco: "j - 16353" }];
    expect(sortByEco(rows).map((r) => r.eco)).toEqual(["J-9", "j - 16353", "J - 16400", null]);
    expect(sortByEco(rows, "desc").map((r) => r.eco)).toEqual(["J - 16400", "j - 16353", "J-9", null]);
    expect(ecoNumber("sin número")).toBe(Number.POSITIVE_INFINITY);
  });

  it("arma el filtro de incidencia", () => {
    expect(incidentWhere("todas")).toBeNull();
    expect(incidentWhere("si")).not.toBeNull();
    expect(incidentWhere("no")).not.toBeNull();
  });
});
