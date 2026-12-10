import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireModuleAccess } from "@/lib/module-access";
import { logAudit } from "@/lib/audit-log";
import { tariffYear } from "@/lib/client-route-prices";

/**
 * PUT { prices: [{ clientRouteId, year, target }] } — guarda las tarifas por
 * año de las rutas del cliente. `target` null borra la de ese año. La del año
 * en curso también queda como la tarifa de la ruta (la que leen los embarques).
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireModuleAccess("Clients", "update");
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as { prices?: unknown };
    if (!Array.isArray(body.prices) || body.prices.length > 5000) return Response.json({ error: "Datos inválidos" }, { status: 400 });

    const own = new Set(
      (await prisma.clientRoute.findMany({ where: { clientId: id }, select: { id: true } })).map((r) => r.id)
    );
    const rows: { clientRouteId: string; year: number; target: number | null }[] = [];
    for (const raw of body.prices) {
      const x = (raw ?? {}) as { clientRouteId?: unknown; year?: unknown; target?: unknown };
      const year = Number(x.year);
      const target = x.target === null || x.target === "" || x.target === undefined ? null : Number(x.target);
      if (typeof x.clientRouteId !== "string" || !own.has(x.clientRouteId)) return Response.json({ error: "Ruta no asignada a este cliente" }, { status: 400 });
      if (!Number.isInteger(year) || year < 2020 || year > 2100) return Response.json({ error: "Año no válido" }, { status: 400 });
      if (target !== null && !(Number.isFinite(target) && target >= 0)) return Response.json({ error: "La tarifa debe ser un monto válido" }, { status: 400 });
      rows.push({ clientRouteId: x.clientRouteId, year, target: target === null ? null : Math.round(target * 100) / 100 });
    }

    const current = tariffYear();
    await prisma.$transaction([
      ...rows.map((r) =>
        r.target === null
          ? prisma.clientRoutePrice.deleteMany({ where: { clientRouteId: r.clientRouteId, year: r.year } })
          : prisma.clientRoutePrice.upsert({
              where: { clientRouteId_year: { clientRouteId: r.clientRouteId, year: r.year } },
              create: { clientRouteId: r.clientRouteId, year: r.year, target: r.target },
              update: { target: r.target },
            })
      ),
      ...rows
        .filter((r) => r.year === current)
        .map((r) => prisma.clientRoute.update({ where: { id: r.clientRouteId }, data: { target: r.target } })),
    ]);

    const client = await prisma.client.findUnique({ where: { id }, select: { name: true } });
    const years = [...new Set(rows.map((r) => r.year))].sort().join(", ");
    void logAudit({
      resource: "client_routes",
      resourceId: id,
      resourceLabel: `${client?.name ?? id} — tarifas ${years}`,
      action: "updated",
      userId: session.user.id,
      userName: session.user.name,
      changes: [{ field: "prices", label: "Tarifas por año", from: null, to: `${rows.length} tarifas (${years})` }],
    });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("[clients/:id/route-prices] PUT", e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
