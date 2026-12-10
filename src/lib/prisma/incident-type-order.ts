import type { Prisma } from "@prisma/client";

/** Orden global de tipos de incidencia (admin: arrastrar). */
export const incidentTypeDefOrderBy: Prisma.IncidentTypeDefOrderByWithRelationInput[] = [
  { sortOrder: "asc" },
  { createdAt: "asc" },
];

export type IncidentScope = "operativa" | "financiera";

/** Catálogo al que pertenece un tipo: operativo (embarques) o financiero (Finanzas). */
export function incidentScope(v: unknown): IncidentScope {
  return v === "financiera" ? "financiera" : "operativa";
}
