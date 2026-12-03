import { prisma } from "@/lib/db";
import { adminOrDeveloperHandler } from "@/lib/api-handler";
import { logAudit } from "@/lib/audit-log";
import { findCarrierCompany } from "@/lib/admin-carrier-target";

/** Monto válido (o null para dejarlo vacío); undefined si no es un monto. */
function readCost(v: unknown): number | null | undefined {
  if (v === null || v === "" || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
}

/**
 * JTP le asigna rutas a un proveedor ya creado, con su costo (decisión del
 * cliente: las rutas que se le mandan por WhatsApp). El proveedor las ve en su
 * panel aunque la ruta no esté activa.
 *
 * POST  { routeId, unitType, carrierTarget? } — agrega (o actualiza si ya la tenía).
 * PATCH { carrierRouteId, carrierTarget }     — cambia el costo de una ruta suya.
 */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return adminOrDeveloperHandler(async (session) => {
    const { id } = await params;
    const carrier = await findCarrierCompany(id);
    if (!carrier) return Response.json({ error: "Proveedor no encontrado" }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as { routeId?: unknown; unitType?: unknown; carrierTarget?: unknown };
    const routeId = typeof body.routeId === "string" ? body.routeId : "";
    const unitType = typeof body.unitType === "string" ? body.unitType.trim() : "";
    const carrierTarget = readCost(body.carrierTarget);
    if (carrierTarget === undefined) return Response.json({ error: "El costo debe ser un monto válido." }, { status: 400 });

    const route = await prisma.route.findUnique({
      where: { id: routeId },
      select: { origin: true, destination: true, unitType: true, unitTargets: { select: { unitType: true } } },
    });
    if (!route) return Response.json({ error: "Elige una ruta." }, { status: 400 });
    const offers = route.unitType === unitType || route.unitTargets.some((u) => u.unitType === unitType);
    if (!offers) return Response.json({ error: "Esa ruta no tiene ese tipo de unidad." }, { status: 400 });

    const saved = await prisma.carrierRoute.upsert({
      where: { carrierId_routeId_unitType: { carrierId: id, routeId, unitType } },
      create: { carrierId: id, routeId, unitType, carrierTarget },
      update: { carrierTarget },
    });
    void logAudit({
      resource: "carrier_routes",
      resourceId: saved.id,
      resourceLabel: `${carrier.name}: ${route.origin} → ${route.destination}`,
      action: "created",
      userId: session.user.id,
      userName: session.user.name,
      changes: [{ field: "carrierTarget", label: "Costo (asignado por JTP)", from: null, to: carrierTarget != null ? String(carrierTarget) : null }],
    });
    return Response.json({ id: saved.id }, { status: 201 });
  });
}

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return adminOrDeveloperHandler(async (session) => {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { carrierRouteId?: unknown; carrierTarget?: unknown };
    const carrierTarget = readCost(body.carrierTarget);
    if (carrierTarget === undefined) return Response.json({ error: "El costo debe ser un monto válido." }, { status: 400 });
    const row = await prisma.carrierRoute.findFirst({
      where: { id: typeof body.carrierRouteId === "string" ? body.carrierRouteId : "", carrierId: id },
      include: { route: { select: { origin: true, destination: true } }, carrier: { select: { name: true } } },
    });
    if (!row) return Response.json({ error: "No encontrado" }, { status: 404 });
    await prisma.carrierRoute.update({ where: { id: row.id }, data: { carrierTarget } });
    void logAudit({
      resource: "carrier_routes",
      resourceId: row.id,
      resourceLabel: `${row.carrier.name}: ${row.route.origin} → ${row.route.destination}`,
      action: "updated",
      userId: session.user.id,
      userName: session.user.name,
      changes: [{ field: "carrierTarget", label: "Costo (cambiado por JTP)", from: row.carrierTarget != null ? String(row.carrierTarget) : null, to: carrierTarget != null ? String(carrierTarget) : null }],
    });
    return Response.json({ carrierTarget });
  });
}
