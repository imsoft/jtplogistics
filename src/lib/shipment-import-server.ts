import { prisma } from "@/lib/db";
import { normalizePayloadToLowercase } from "@/lib/text-case";
import { parseShipmentSheets, type CellValue, type ImportResult } from "@/lib/shipment-import";

export interface ImportSummary {
  created: number;
  toCreate: number;
  skippedExisting: number;
  skippedEmpty: number;
  warnings: string[];
  sheets: ImportResult["sheets"];
}

/** Lee las hojas contra los catálogos actuales y, si no es prueba, guarda los embarques nuevos. */
export async function importShipmentSheets(
  sheets: { name: string; rows: CellValue[][] }[],
  { dryRun }: { dryRun: boolean },
): Promise<ImportSummary> {
  const [clients, units, incidentTypes, existing] = await Promise.all([
    prisma.client.findMany({ select: { name: true } }),
    prisma.unitTypeDef.findMany({ select: { value: true, name: true } }),
    prisma.incidentTypeDef.findMany({ where: { scope: "operativa" }, select: { value: true } }),
    prisma.shipment.findMany({ where: { eco: { not: null } }, select: { eco: true } }),
  ]);
  const parsed = parseShipmentSheets(sheets, {
    clients: clients.map((c) => c.name),
    units: units.map((u) => ({ value: u.value, label: u.name })),
    incidentTypes: incidentTypes.map((t) => t.value),
    existingEcos: existing.map((s) => s.eco!),
  });

  let created = 0;
  if (!dryRun && parsed.rows.length > 0) {
    const day = (d: string | null) => (d ? new Date(`${d}T00:00:00.000Z`) : null);
    const res = await prisma.shipment.createMany({
      data: parsed.rows.map((r) => {
        const text = normalizePayloadToLowercase({
          eco: r.eco, client: r.client, origin: r.origin, destination: r.destination, product: r.product,
          legalName: r.legalName, operatorName: r.operatorName, truck: r.truck, trailer: r.trailer,
          unit: r.unit, phone: r.phone, comments: r.comments, incident: r.incident, incidentType: r.incidentType,
        });
        return {
          ...text,
          incidentTypes: text.incidentType ? [text.incidentType] : [],
          reference: r.reference,
          pickupDate: day(r.pickupDate),
          deliveryDate: day(r.deliveryDate),
          evidenceReceivedOn: day(r.evidenceReceivedOn),
          // Decisión del cliente: lo histórico entra como entregado.
          status: "delivered" as const,
          deliveryOutcome: "delivered",
        };
      }),
    });
    created = res.count;
  }

  return {
    created,
    toCreate: parsed.rows.length,
    skippedExisting: parsed.skippedExisting.length,
    skippedEmpty: parsed.skippedEmpty,
    warnings: parsed.warnings,
    sheets: parsed.sheets,
  };
}
