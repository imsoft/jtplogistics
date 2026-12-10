import type { Prisma } from "@prisma/client";

/** Filtro "¿Hubo incidencia?": "si" = cualquier valor distinto de vacío/"no"; "no" = vacío o "no". */
export function incidentWhere(value: string | null): Prisma.ShipmentWhereInput | null {
  if (value === "si") return { AND: [{ incident: { not: null } }, { NOT: { incident: { in: ["", "no", "NO", "No"] } } }] };
  if (value === "no") return { OR: [{ incident: null }, { incident: { in: ["", "no", "NO", "No"] } }] };
  return null;
}

/** Número del ECO ("J - 16353" → 16353) para ordenar de forma natural; sin número va al final. */
export function ecoNumber(eco: string | null | undefined): number {
  const m = (eco ?? "").match(/\d+/);
  return m ? Number(m[0]) : Number.POSITIVE_INFINITY;
}

/** Ordena por número de ECO (J - 9 antes que J - 10). */
export function sortByEco<T extends { eco: string | null }>(rows: T[], dir: "asc" | "desc" = "asc"): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const na = ecoNumber(a.eco);
    const nb = ecoNumber(b.eco);
    if (na === nb) return (a.eco ?? "").localeCompare(b.eco ?? "");
    if (!Number.isFinite(na)) return 1;
    if (!Number.isFinite(nb)) return -1;
    return (na - nb) * sign;
  });
}
