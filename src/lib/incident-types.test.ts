import { describe, expect, it } from "vitest";
import { resolveIncidentTypes } from "./incident-yes-no";

describe("resolveIncidentTypes", () => {
  it("sin incidencia no deja tipos", () => {
    expect(resolveIncidentTypes("no", ["retraso"])).toEqual([]);
    expect(resolveIncidentTypes("", ["retraso"])).toEqual([]);
    expect(resolveIncidentTypes(null, "retraso")).toEqual([]);
  });

  it("con incidencia guarda varios, sin repetir ni vacíos, en el orden elegido", () => {
    expect(resolveIncidentTypes("si", ["retraso", " daño ", "retraso", "", 5, null])).toEqual(["retraso", "daño"]);
  });

  it("acepta un solo tipo (pantallas e importación anteriores)", () => {
    expect(resolveIncidentTypes("si", "retraso")).toEqual(["retraso"]);
    expect(resolveIncidentTypes("si", null)).toEqual([]);
    expect(resolveIncidentTypes("si", undefined)).toEqual([]);
  });
});
