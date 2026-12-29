import { incidentBadgeClass } from "@/lib/constants/incident-colors";

/** Tipo de incidencia con el color que se le eligió en el catálogo. */
export function IncidentTypeBadge({ value, types }: { value: string | null | undefined; types: { value: string; label: string; color?: string | null }[] }) {
  const v = value?.trim();
  if (!v) return <span className="text-muted-foreground">—</span>;
  const t = types.find((x) => x.value === v);
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${incidentBadgeClass(t?.color)}`}>
      {t?.label ?? v}
    </span>
  );
}

/** Varios tipos de incidencia, cada uno con su color. */
export function IncidentTypeBadges({ values, types }: { values: string[] | null | undefined; types: { value: string; label: string; color?: string | null }[] }) {
  const list = (values ?? []).filter((v) => v.trim() !== "");
  if (list.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((v) => (
        <IncidentTypeBadge key={v} value={v} types={types} />
      ))}
    </span>
  );
}

/** Los tipos de un embarque: la lista y, en registros viejos, el tipo único. */
export function shipmentIncidentTypes(s: { incidentTypes?: string[] | null; incidentType?: string | null }): string[] {
  if (s.incidentTypes?.length) return s.incidentTypes;
  return s.incidentType?.trim() ? [s.incidentType.trim()] : [];
}
