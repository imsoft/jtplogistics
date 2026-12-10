import { prisma } from "@/lib/db";
import { adminOrDeveloperHandler } from "@/lib/api-handler";
import { logAudit } from "@/lib/audit-log";
import { findCarrierCompany } from "@/lib/admin-carrier-target";
import { tariffYear } from "@/lib/client-route-prices";
import { mirrorCarrierCurrentYear } from "@/lib/route-year-prices-server";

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
 * POST  { routeId, unitType, carrierTarget? }       — agrega (o actualiza si ya la tenía).
 * PATCH { carrierRouteId, carrierTarget, year? }    — cambia el costo de una ruta suya
 *                                                     (sin año, o con el año en curso: el vigente).
 * PUT   { prices: [{ carrierRouteId, year, target }] } — varios a la vez (aumento anual, quitar un año).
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
    await mirrorCarrierCurrentYear([{ carrierRouteId: saved.id, target: carrierTarget }]);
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
    const body = (await req.json().catch(() => ({}))) as { carrierRouteId?: unknown; carrierTarget?: unknown; year?: unknown };
    const carrierTarget = readCost(body.carrierTarget);
    const current = tariffYear();
    const year = body.year === undefined || body.year === null ? current : Number(body.year);
    if (!Number.isInteger(year) || year < 2020 || year > 2100) return Response.json({ error: "Año no válido" }, { status: 400 });
    if (carrierTarget === undefined) return Response.json({ error: "El costo debe ser un monto válido." }, { status: 400 });
    const row = await prisma.carrierRoute.findFirst({
      where: { id: typeof body.carrierRouteId === "string" ? body.carrierRouteId : "", carrierId: id },
      include: { route: { select: { origin: true, destination: true } }, carrier: { select: { name: true } } },
    });
    if (!row) return Response.json({ error: "No encontrado" }, { status: 404 });
    if (year === current) {
      await prisma.carrierRoute.update({ where: { id: row.id }, data: { carrierTarget } });
      await mirrorCarrierCurrentYear([{ carrierRouteId: row.id, target: carrierTarget }]);
    } else if (carrierTarget == null) {
      await prisma.carrierRoutePrice.deleteMany({ where: { carrierRouteId: row.id, year } });
    } else {
      await prisma.carrierRoutePrice.upsert({
        where: { carrierRouteId_year: { carrierRouteId: row.id, year } },
        create: { carrierRouteId: row.id, year, target: carrierTarget },
        update: { target: carrierTarget },
      });
    }
    void logAudit({
      resource: "carrier_routes",
      resourceId: row.id,
      resourceLabel: `${row.carrier.name}: ${row.route.origin} → ${row.route.destination}`,
      action: "updated",
      userId: session.user.id,
      userName: session.user.name,
      changes: [{ field: "carrierTarget", label: `Costo ${year} (cambiado por JTP)`, from: year === current && row.carrierTarget != null ? String(row.carrierTarget) : null, to: carrierTarget != null ? String(carrierTarget) : null }],
    });
    return Response.json({ carrierTarget, year });
  });
}

export function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return adminOrDeveloperHandler(async (session) => {
    const { id } = await params;
    const carrier = await findCarrierCompany(id);
    if (!carrier) return Response.json({ error: "Proveedor no encontrado" }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as { prices?: unknown };
    if (!Array.isArray(body.prices) || body.prices.length > 5000) return Response.json({ error: "Datos inválidos" }, { status: 400 });
    const own = new Set((await prisma.carrierRoute.findMany({ where: { carrierId: id }, select: { id: true } })).map((r) => r.id));
    const rows: { carrierRouteId: string; year: number; target: number | null }[] = [];
    for (const raw of body.prices) {
      const x = (raw ?? {}) as { carrierRouteId?: unknown; year?: unknown; target?: unknown };
      const year = Number(x.year);
      const target = readCost(x.target);
      if (typeof x.carrierRouteId !== "string" || !own.has(x.carrierRouteId)) return Response.json({ error: "Ruta no asignada a este proveedor" }, { status: 400 });
      if (!Number.isInteger(year) || year < 2020 || year > 2100) return Response.json({ error: "Año no válido" }, { status: 400 });
      if (target === undefined) return Response.json({ error: "El costo debe ser un monto válido." }, { status: 400 });
      rows.push({ carrierRouteId: x.carrierRouteId, year, target });
    }
    const current = tariffYear();
    await prisma.$transaction([
      ...rows.map((r) =>
        r.target === null
          ? prisma.carrierRoutePrice.deleteMany({ where: { carrierRouteId: r.carrierRouteId, year: r.year } })
          : prisma.carrierRoutePrice.upsert({
              where: { carrierRouteId_year: { carrierRouteId: r.carrierRouteId, year: r.year } },
              create: { carrierRouteId: r.carrierRouteId, year: r.year, target: r.target },
              update: { target: r.target },
            })
      ),
      ...rows.filter((r) => r.year === current).map((r) => prisma.carrierRoute.update({ where: { id: r.carrierRouteId }, data: { carrierTarget: r.target } })),
    ]);
    const years = [...new Set(rows.map((r) => r.year))].sort().join(", ");
    void logAudit({
      resource: "carrier_routes",
      resourceId: id,
      resourceLabel: `${carrier.name} — costos ${years}`,
      action: "updated",
      userId: session.user.id,
      userName: session.user.name,
      changes: [{ field: "prices", label: "Costos por año", from: null, to: `${rows.length} costos (${years})` }],
    });
    return Response.json({ ok: true });
  });
}
