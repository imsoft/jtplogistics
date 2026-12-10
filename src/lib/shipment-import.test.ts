import { describe, expect, it } from "vitest";
import { cellDate, cleanPlace, matchClient, matchIncidentType, matchUnit, parseShipmentSheets } from "@/lib/shipment-import";

const CLIENTS = ["PEÑAFIEL BEBIDAS", "MANANTIALES PEÑAFIEL", "INDORAMA VENTURES ECOMEX", "POLIMERO Y MATERIAS PRIMAS INTERNACIONALES", "films factory & roto s.a. de c.v"];
const UNITS = [
  { value: "caja_seca", label: "Caja seca" },
  { value: "caja_seca_40", label: "Caja seca 40" },
  { value: "rabon", label: "Rabón" },
  { value: "torton", label: "Torton" },
  { value: "35_tn", label: "3.5 TN" },
];
const INCIDENTS = ["retraso_entrega", "unidad_averia", "falta_documentacion"];

describe("importar embarques: empates", () => {
  it("empata clientes por nombre corto y alias", () => {
    expect(matchClient("PEÑAFIEL", CLIENTS)).toBe("PEÑAFIEL BEBIDAS");
    expect(matchClient("indorama", CLIENTS)).toBe("INDORAMA VENTURES ECOMEX");
    expect(matchClient("POLYMAT", CLIENTS)).toBe("POLIMERO Y MATERIAS PRIMAS INTERNACIONALES");
    expect(matchClient("FILMS FACTORY & ROTO", CLIENTS)).toBe("films factory & roto s.a. de c.v");
    expect(matchClient("GRUPO PSA", CLIENTS)).toBeNull();
  });

  it("empata tipos de unidad del Excel", () => {
    expect(matchUnit('CAJA SECA DE 53"', UNITS)).toBe("caja_seca");
    expect(matchUnit('CAJA SECA DE 40"', UNITS)).toBe("caja_seca_40");
    expect(matchUnit("RABÓN", UNITS)).toBe("rabon");
    expect(matchUnit("TORTON 9 METROS", UNITS)).toBe("torton");
    expect(matchUnit("UNIDAD 3.5 TON.", UNITS)).toBe("35_tn");
    expect(matchUnit('CAJA SECA DE 48"', UNITS)).toBeNull();
  });

  it("empata tipos de incidencia por palabras clave", () => {
    expect(matchIncidentType("TRAFICO Y FUERTES LLUVIAS", INCIDENTS)).toBe("retraso_entrega");
    expect(matchIncidentType("LLANTA TRONADA", INCIDENTS)).toBe("unidad_averia");
    expect(matchIncidentType("FALTA DE SUA", INCIDENTS)).toBe("falta_documentacion");
    expect(matchIncidentType("EN CORRALÓN", INCIDENTS)).toBeNull();
    expect(matchIncidentType("N/A", INCIDENTS)).toBeNull();
  });

  it("limpia lugares y fechas", () => {
    expect(cleanPlace("GUADALAJARA, JAL.")).toBe("guadalajara");
    expect(cleanPlace("TULTITLÁN")).toBe("tultitlán");
    expect(cellDate(new Date("2026-10-03T14:30:00Z"))).toBe("2026-10-03");
    expect(cellDate("2026-10-03T14:30:00.000Z")).toBe("2026-10-03");
    expect(cellDate("3/10/2026")).toBe("2026-10-03");
    expect(cellDate("")).toBeNull();
  });
});

describe("importar embarques: hojas", () => {
  const header = ["SISTEMA", "ECO", "CLIENTE", "ORIGEN", "DESTINO", "PRODUCTO", "RECOLECCION", "ENTREGA", "ALIAS (PROVEEDOR)", "RAZÓN SOCIAL", "NOMBRE OP", "TRACTO", "CAJA", "UNIDAD", "CELULAR", "COMENTARÍOS", "INCIDENCIA", "TIPO DE INCIDENCIA", "EVIDENCIAS"];
  const row = (eco: string, extra: Partial<Record<string, string>> = {}) => {
    const base: Record<string, string> = {
      ECO: eco, CLIENTE: "PEÑAFIEL", ORIGEN: "GUADALAJARA, JAL.", DESTINO: "TULTITLÁN, MEX.", PRODUCTO: "AGUA",
      RECOLECCION: "2026-10-01T00:00:00.000Z", ENTREGA: "2026-10-02T00:00:00.000Z", "RAZÓN SOCIAL": "TRANSPORTES X",
      UNIDAD: 'CAJA SECA DE 53"', INCIDENCIA: "N/A", "TIPO DE INCIDENCIA": "N/A", EVIDENCIAS: "COMPLETAS", ...extra,
    };
    return header.map((h) => base[h] ?? "");
  };

  it("salta existentes, vacíos y duplicados; arma cada embarque", () => {
    const r = parseShipmentSheets(
      [
        { name: "LISTA DESP", rows: [["UNIDADES"], ["TORTON"]] },
        {
          name: "OCTUBRE 2026",
          rows: [
            ["OCTUBRE"],
            header,
            row("J - 1"),
            row("J - 2", { INCIDENCIA: "SI APLICA", "TIPO DE INCIDENCIA": "EN CORRALÓN", EVIDENCIAS: "PENDIENTE", CLIENTE: "GRUPO PSA" }),
            row("J - 3"),
            ["", "J - 4"],
            row("J - 1"),
          ],
        },
      ],
      { clients: CLIENTS, units: UNITS, incidentTypes: INCIDENTS, existingEcos: ["j-3"] },
    );
    expect(r.rows.map((x) => x.eco)).toEqual(["J - 1", "J - 2"]);
    expect(r.skippedExisting).toEqual(["J - 3", "J - 1"]);
    expect(r.skippedEmpty).toBe(1);
    expect(r.sheets).toEqual([{ name: "OCTUBRE 2026", rows: 2 }]);

    const [a, b] = r.rows;
    expect(a).toMatchObject({
      client: "PEÑAFIEL BEBIDAS", origin: "guadalajara", destination: "tultitlán", unit: "caja_seca",
      incident: "no", incidentType: null, pickupDate: "2026-10-01", deliveryDate: "2026-10-02", evidenceReceivedOn: "2026-10-02",
      comments: null,
    });
    expect(b).toMatchObject({ client: "GRUPO PSA", incident: "si", incidentType: null, evidenceReceivedOn: null });
    expect(b.comments).toBe("Incidencia: EN CORRALÓN\nEvidencias: PENDIENTE");
    expect(r.warnings).toContain('Cliente "GRUPO PSA" no está en Clientes: se guarda como viene.');
  });
});
