/**
 * Importación de embarques desde el Excel de JTP (una hoja por mes, con
 * encabezados ECO, CLIENTE, ORIGEN, DESTINO…). Puro, para poder probarlo; la
 * lectura del archivo y el guardado están en shipment-import-server.ts.
 *
 * Reglas (decisión del cliente):
 * - Los embarques entran como "Entregado".
 * - Un ECO que ya existe en el sistema no se toca (se salta).
 * - Las filas que solo traen el ECO (sin cliente ni ruta) se saltan.
 * - Cliente, tipo de unidad y tipo de incidencia se empatan con los catálogos;
 *   lo que no empata se guarda como viene y se avisa.
 */

export type CellValue = string | number | boolean | Date | null | undefined;

/** Columnas que se buscan en el encabezado (sin acentos ni mayúsculas). */
const COLUMNS = {
  eco: ["eco"],
  client: ["cliente"],
  origin: ["origen"],
  destination: ["destino"],
  product: ["producto"],
  pickupDate: ["recoleccion"],
  deliveryDate: ["entrega"],
  alias: ["alias (proveedor)", "alias"],
  legalName: ["razon social", "proveedor"],
  operatorName: ["nombre op", "operador", "nombre operador"],
  truck: ["tracto"],
  trailer: ["caja"],
  unit: ["unidad", "tipo de unidad"],
  phone: ["celular", "telefono"],
  comments: ["comentarios", "comentarios "],
  incident: ["incidencia"],
  incidentType: ["tipo de incidencia"],
  evidence: ["evidencias", "evidencia"],
  reference: ["referencia"],
} as const;
type Column = keyof typeof COLUMNS;

export const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const compact = (s: string) => fold(s).replace(/[^a-z0-9]/g, "");

/** Fila del encabezado (la primera con ECO y CLIENTE) y en qué columna va cada dato. */
export function findHeader(rows: CellValue[][]): { headerRow: number; columns: Partial<Record<Column, number>> } | null {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cells = rows[i].map((c) => fold(String(c ?? "")));
    if (!cells.includes("eco") || !cells.includes("cliente")) continue;
    const columns: Partial<Record<Column, number>> = {};
    for (const [key, names] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
      const idx = cells.findIndex((c) => names.includes(c));
      if (idx >= 0) columns[key] = idx;
    }
    return { headerRow: i, columns };
  }
  return null;
}

const text = (v: CellValue): string => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).trim();
const isNA = (s: string) => ["n/a", "na", "-", ""].includes(fold(s));

/** "GUADALAJARA, JAL." → "guadalajara": las rutas del sistema van sin el estado. */
export function cleanPlace(s: string): string {
  return s.replace(/,\s*[^,]*$/, "").trim().toLowerCase();
}

/** Fecha de la celda → "AAAA-MM-DD" (sin correrse por zona horaria). */
export function cellDate(v: CellValue): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = text(v);
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/** Nombres cortos del Excel que no se parecen al del catálogo. */
const CLIENT_ALIASES: Record<string, string> = {
  polymat: "polimero y materias primas internacionales",
};

/**
 * El cliente del catálogo para el nombre del Excel: igual, alias conocido, o
 * el único cuyo nombre empieza con ese texto ("INDORAMA" → "INDORAMA VENTURES
 * ECOMEX"). Si no hay uno claro, null.
 */
export function matchClient(name: string, catalog: string[]): string | null {
  const n = fold(name);
  if (!n) return null;
  const alias = CLIENT_ALIASES[n];
  const exact = catalog.find((c) => fold(c) === n || (alias && fold(c) === alias));
  if (exact) return exact;
  const starts = catalog.filter((c) => fold(c).startsWith(`${n} `) || fold(c).startsWith(n));
  return starts.length === 1 ? starts[0] : null;
}

/** Cómo escribe el Excel los tipos de unidad → valor del catálogo. */
const UNIT_ALIASES: Record<string, string> = {
  cajaseca53: "caja_seca",
  cajasecade53: "caja_seca",
  cajaseca: "caja_seca",
  cajasecade40: "caja_seca_40",
  cajaseca40: "caja_seca_40",
  rabon: "rabon",
  torton: "torton",
  torton9metros: "torton",
  tortonconrampahidraulica: "torton_con_rampa_hidraulica",
  unidad35ton: "35_tn",
  "35ton": "35_tn",
  unidad5ton: "5_toneladas",
  "5ton": "5_toneladas",
  "5toneladas": "5_toneladas",
  plataforma40: "plataforma_de_40",
  plataformade40: "plataforma_de_40",
  plataforma45: "plataforma_de_45",
  plataforma53: "plataforma_de_53",
};

/** Tipo de unidad del catálogo, o null si no hay uno claro (se guarda el texto tal cual). */
export function matchUnit(name: string, catalog: { value: string; label: string }[]): string | null {
  const c = compact(name);
  if (!c) return null;
  const byLabel = catalog.find((u) => compact(u.label) === c || compact(u.value) === c);
  if (byLabel) return byLabel.value;
  const alias = UNIT_ALIASES[c];
  return alias && catalog.some((u) => u.value === alias) ? alias : null;
}

/** Tipo de incidencia del catálogo por palabras clave; null si no se reconoce. */
export function matchIncidentType(name: string, catalog: string[]): string | null {
  const f = fold(name);
  if (!f || isNA(name)) return null;
  const rules: [RegExp, string][] = [
    [/trafico|autopista|lluvia|salida tarde|retraso/, "retraso_entrega"],
    [/falla|mecanic|llanta|ponchad|averia/, "unidad_averia"],
    [/sua|documento/, "falta_documentacion"],
    [/accidente|choque|siniestr/, "accidente_transito"],
    [/robo|hurto/, "robo_hurto"],
    [/estadia/, "estadias"],
    [/dano|danad/, "dano_mercancia"],
    [/flete en falso/, "flete_en_falso"],
  ];
  const hit = rules.find(([re]) => re.test(f))?.[1];
  return hit && catalog.includes(hit) ? hit : null;
}

export interface ImportedShipment {
  eco: string;
  client: string;
  origin: string;
  destination: string;
  product: string | null;
  pickupDate: string | null;
  deliveryDate: string | null;
  legalName: string | null;
  operatorName: string | null;
  truck: string | null;
  trailer: string | null;
  unit: string | null;
  phone: string | null;
  comments: string | null;
  incident: "si" | "no" | null;
  incidentType: string | null;
  reference: string | null;
  /** Evidencias completas: se marca como recibidas el día de entrega. */
  evidenceReceivedOn: string | null;
}

export interface ImportCatalogs {
  clients: string[];
  units: { value: string; label: string }[];
  incidentTypes: string[];
  /** ECOs que ya existen (como se guardaron). */
  existingEcos: string[];
}

export interface ImportResult {
  rows: ImportedShipment[];
  skippedExisting: string[];
  skippedEmpty: number;
  /** Avisos legibles (cliente sin empatar, unidad desconocida…), sin repetir. */
  warnings: string[];
  sheets: { name: string; rows: number }[];
}

/** Convierte las hojas del Excel en embarques listos para guardar. */
export function parseShipmentSheets(sheets: { name: string; rows: CellValue[][] }[], cat: ImportCatalogs): ImportResult {
  const existing = new Set(cat.existingEcos.map(compact));
  const seen = new Set<string>();
  const warnings = new Set<string>();
  const result: ImportResult = { rows: [], skippedExisting: [], skippedEmpty: 0, warnings: [], sheets: [] };

  for (const sheet of sheets) {
    const header = findHeader(sheet.rows);
    if (!header) continue; // hojas de listas o catálogos
    const col = header.columns;
    const get = (r: CellValue[], key: Column) => (col[key] != null ? r[col[key]!] : null);
    let count = 0;
    for (const r of sheet.rows.slice(header.headerRow + 1)) {
      const eco = text(get(r, "eco"));
      // Notas y leyendas al pie de la hoja (celdas combinadas): un ECO trae número y es corto.
      if (!eco || !/\d/.test(eco) || eco.length > 30) continue;
      const clientRaw = text(get(r, "client"));
      const origin = text(get(r, "origin"));
      const destination = text(get(r, "destination"));
      if (!clientRaw && !origin && !destination) {
        result.skippedEmpty++;
        continue;
      }
      const key = compact(eco);
      if (existing.has(key) || seen.has(key)) {
        result.skippedExisting.push(eco);
        continue;
      }
      seen.add(key);

      const client = matchClient(clientRaw, cat.clients);
      if (!client && clientRaw) warnings.add(`Cliente "${clientRaw}" no está en Clientes: se guarda como viene.`);
      const unitRaw = text(get(r, "unit"));
      const unit = matchUnit(unitRaw, cat.units);
      if (!unit && unitRaw) warnings.add(`Tipo de unidad "${unitRaw}" no está en el catálogo: se guarda como viene.`);

      const incidentRaw = text(get(r, "incident"));
      const incident = isNA(incidentRaw) ? "no" : /^s[ií]/i.test(incidentRaw) ? "si" : fold(incidentRaw) === "no" ? "no" : null;
      const typeRaw = text(get(r, "incidentType"));
      const incidentType = incident === "si" ? matchIncidentType(typeRaw, cat.incidentTypes) : null;

      const comments: string[] = [];
      const c = text(get(r, "comments"));
      if (c && !isNA(c)) comments.push(c);
      // Si el tipo no está en el catálogo, el texto original queda en comentarios.
      if (incident === "si" && !incidentType && typeRaw && !isNA(typeRaw)) comments.push(`Incidencia: ${typeRaw}`);
      const evidence = text(get(r, "evidence"));
      const deliveryDate = cellDate(get(r, "deliveryDate"));
      const evidenceComplete = fold(evidence) === "completas" || fold(evidence) === "completa";
      if (evidence && !evidenceComplete && !isNA(evidence)) comments.push(`Evidencias: ${evidence}`);

      const val = (key: Column) => {
        const v = text(get(r, key));
        return v && !isNA(v) ? v : null;
      };
      result.rows.push({
        eco,
        client: client ?? clientRaw,
        origin: cleanPlace(origin),
        destination: cleanPlace(destination),
        product: val("product"),
        pickupDate: cellDate(get(r, "pickupDate")),
        deliveryDate,
        legalName: val("legalName"),
        operatorName: val("operatorName"),
        truck: val("truck"),
        trailer: val("trailer"),
        unit: unit ?? (unitRaw || null),
        phone: val("phone"),
        comments: comments.length ? comments.join("\n") : null,
        incident,
        incidentType,
        reference: val("reference"),
        evidenceReceivedOn: evidenceComplete ? deliveryDate : null,
      });
      count++;
    }
    result.sheets.push({ name: sheet.name, rows: count });
  }
  result.warnings = [...warnings];
  return result;
}
