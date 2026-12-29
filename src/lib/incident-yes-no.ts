export const INCIDENT_YES_NO_OPTIONS = [
  { value: "si", label: "Sí" },
  { value: "no", label: "No" },
] as const;

/** Etiqueta para mostrar; texto libre antiguo se devuelve tal cual. */
export function formatIncidentYesNo(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  const v = raw.toLowerCase();
  if (v === "si" || v === "sí") return "Sí";
  if (v === "no") return "No";
  return raw;
}

/**
 * Solo si hubo incidencia (Sí u otro valor distinto de «no» y no vacío) debe poder elegirse el tipo.
 */
export function incidentAllowsIncidentType(incident: string): boolean {
  const v = incident.trim().toLowerCase();
  if (v === "") return false;
  if (v === "no") return false;
  return true;
}

/** Opciones para el Select (Sí/No; si el valor guardado no es estándar, se añade una fila). */
export function getIncidentSelectOptions(incident: string) {
  const v = incident.trim();
  const isStandard = v === "" || INCIDENT_YES_NO_OPTIONS.some((o) => o.value === v);
  if (isStandard) return [...INCIDENT_YES_NO_OPTIONS];
  return [{ value: v, label: formatIncidentYesNo(v) || v }, ...INCIDENT_YES_NO_OPTIONS];
}

/**
 * Tipos de incidencia que quedan guardados: sin repetir y en el orden en que
 * se eligieron; sin incidencia, ninguno. Acepta la lista o un solo tipo.
 */
export function resolveIncidentTypes(incident: string | null | undefined, raw: unknown): string[] {
  if (!incidentAllowsIncidentType(incident ?? "")) return [];
  const list = Array.isArray(raw) ? raw : raw == null ? [] : [raw];
  return [...new Set(list.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean))].slice(0, 20);
}
