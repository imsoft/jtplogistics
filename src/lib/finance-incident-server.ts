/**
 * Incidencia financiera del embarque (decisión del cliente): Sí/No y uno o
 * varios tipos del catálogo financiero, con sus comentarios. Va aparte de la incidencia operativa,
 * así que no afecta la calificación del transportista. Se puede registrar
 * aunque el embarque ya esté cerrado. Lo usan el PATCH de finanzas de admin y
 * el de colaborador (con permiso de editar Finanzas).
 */
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit-log";
import { formatIncidentYesNo } from "@/lib/incident-yes-no";

export function isIncidentBody(body: unknown): boolean {
  return !!body && typeof body === "object" && "financeIncident" in body;
}

export async function setFinanceIncident(id: string, body: unknown, user: { id: string; name: string }): Promise<Response> {
  const b = body as { financeIncident?: unknown; financeIncidentTypes?: unknown; financeIncidentComments?: unknown };
  const incident = typeof b.financeIncident === "string" ? b.financeIncident.trim().toLowerCase() : "";
  if (incident !== "si" && incident !== "no" && incident !== "") return Response.json({ error: "Incidencia no válida." }, { status: 400 });
  if (b.financeIncidentTypes !== undefined && !Array.isArray(b.financeIncidentTypes)) {
    return Response.json({ error: "Tipos de incidencia no válidos." }, { status: 400 });
  }
  if (b.financeIncidentComments !== undefined && typeof b.financeIncidentComments !== "string") {
    return Response.json({ error: "Comentarios no válidos." }, { status: 400 });
  }
  // Los comentarios solo cambian si vienen en la petición (cambiar Sí/No no los borra).
  const comments = typeof b.financeIncidentComments === "string" ? b.financeIncidentComments.trim().slice(0, 2000).toLowerCase() || null : undefined;
  let types = [...new Set(((b.financeIncidentTypes as unknown[] | undefined) ?? []).filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => t.trim()))];
  if (incident !== "si") types = [];
  if (types.length > 0) {
    const known = await prisma.incidentTypeDef.findMany({ where: { scope: "financiera", value: { in: types } }, select: { value: true, sortOrder: true }, orderBy: { sortOrder: "asc" } });
    if (known.length !== types.length) return Response.json({ error: "Tipo de incidencia no válido." }, { status: 400 });
    types = known.map((t) => t.value);
  }

  const shipment = await prisma.shipment.findUnique({
    where: { id },
    select: { eco: true, origin: true, destination: true, financeIncident: true, financeIncidentTypes: true, financeIncidentComments: true },
  });
  if (!shipment) return Response.json({ error: "No encontrado" }, { status: 404 });

  const updated = await prisma.shipment.update({
    where: { id },
    data: { financeIncident: incident || null, financeIncidentTypes: types, ...(comments !== undefined && { financeIncidentComments: comments }) },
    select: { financeIncident: true, financeIncidentTypes: true, financeIncidentComments: true },
  });

  void logAudit({
    resource: "shipment",
    resourceId: id,
    resourceLabel: `${shipment.eco ?? ""} – ${shipment.origin ?? ""} → ${shipment.destination ?? ""}`.trim(),
    action: "updated",
    userId: user.id,
    userName: user.name,
    changes: [
      { field: "financeIncident", label: "Incidencia financiera", from: formatIncidentYesNo(shipment.financeIncident) || null, to: formatIncidentYesNo(updated.financeIncident) || null },
      { field: "financeIncidentTypes", label: "Tipos de incidencia financiera", from: shipment.financeIncidentTypes.join(", ") || null, to: updated.financeIncidentTypes.join(", ") || null },
      ...(comments !== undefined ? [{ field: "financeIncidentComments", label: "Comentarios de la incidencia financiera", from: shipment.financeIncidentComments, to: updated.financeIncidentComments }] : []),
    ],
  });
  return Response.json(updated);
}
