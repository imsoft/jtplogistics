import { NextRequest } from "next/server";
import { mirrorCarrierCurrentYear } from "@/lib/route-year-prices-server";
import { readCarrierRates } from "@/lib/carrier-rates";
import { prisma } from "@/lib/db";
import { requireCarrierAccount } from "@/lib/carrier-account";
import { sendEmail } from "@/lib/email";
import { buildCarrierBidEmail, type BidRouteLine } from "@/lib/carrier-email";
import { logAudit } from "@/lib/audit-log";
import { computeTargetStatus, type TargetStatus } from "@/lib/target-status";

const PRICING_EMAIL = "pricing@jtp.com.mx";

// GET  — todas las rutas activas + selección guardada del carrier + permiso de edición
export async function GET() {
  try {
    // Las tarifas son de la empresa: un usuario agregado ve las de su principal.
    const { carrierId, can } = await requireCarrierAccount("viewRates");

    const [routes, carrierRoutes, userRecord] = await Promise.all([
      // El transportista solo ve rutas ACTIVAS: las pendientes e inactivas no
      // se le muestran ni en su panel principal ni al elegir rutas.
      // Sus selecciones sobre rutas no activas se conservan en la base de datos
      // (el admin las sigue viendo); simplemente quedan ocultas para él.
      // Más las que JTP le asignó (las que se le mandan por WhatsApp), aunque
      // no estén activas: son justo las que tiene que cotizar.
      prisma.route.findMany({
        where: { OR: [{ status: "active" }, { carrierRoutes: { some: { carrierId } } }] },
        orderBy: { createdAt: "desc" },
        include: { unitTargets: true },
      }),
      prisma.carrierRoute.findMany({
        where: { carrierId: carrierId },
      }),
      prisma.user.findUnique({
        where: { id: carrierId },
        select: { canEditTarget: true, canEditRoutes: true, canAddRoutes: true },
      }),
    ]);

    // Also build a set of all selected route IDs (regardless of unitType) for backward compat
    const selectedRouteIds = new Set(carrierRoutes.map((cr) => cr.routeId));

    // Índice de targets del admin por ruta + tipo de unidad, SÓLO para cálculos en servidor.
    // Nunca se serializa al cliente.
    const adminTargetByRouteUnit = new Map<string, number | null>();
    for (const r of routes) {
      if (r.unitTargets.length > 0) {
        for (const ut of r.unitTargets) {
          adminTargetByRouteUnit.set(`${r.id}:${ut.unitType}`, ut.target ?? null);
        }
      } else {
        adminTargetByRouteUnit.set(`${r.id}:${r.unitType}`, r.target ?? null);
      }
    }

    // Build per-unitType selection info
    const selectionsByRoute = new Map<string, { unitType: string; carrierTarget: number | null; carrierWeeklyVolume: number | null; editUnlockRequested: boolean; editUnlockApproved: boolean; targetStatus: TargetStatus | null }[]>();
    for (const cr of carrierRoutes) {
      const list = selectionsByRoute.get(cr.routeId) ?? [];
      list.push({
        unitType: cr.unitType,
        carrierTarget: cr.carrierTarget ?? null,
        carrierWeeklyVolume: cr.carrierWeeklyVolume ?? null,
        editUnlockRequested: cr.editUnlockRequested,
        editUnlockApproved: cr.editUnlockApproved,
        // Solo el semáforo (nunca el precio ni el porcentaje).
        targetStatus: computeTargetStatus(adminTargetByRouteUnit.get(`${cr.routeId}:${cr.unitType}`), cr.carrierTarget ?? null),
      });
      selectionsByRoute.set(cr.routeId, list);
    }

    return Response.json({
      // Si quien está dentro puede capturar. Distinto de los candados de JTP
      // (canEditTarget/canEditRoutes), que son de la empresa: un usuario con
      // permiso solo de ver no captura aunque la empresa esté desbloqueada.
      canCapture: can.editRates,
      canEditTarget: userRecord?.canEditTarget ?? false,
      canEditRoutes: userRecord?.canEditRoutes ?? false,
      canAddRoutes: userRecord?.canAddRoutes ?? true,
      routes: routes.map((r) => {
        // Nunca exponer targets de JTP al transportista (información confidencial).
        const unitTargets =
          r.unitTargets.length > 0
            ? r.unitTargets.map((u) => ({ unitType: u.unitType }))
            : [{ unitType: r.unitType }];
        return {
          id: r.id,
          origin: r.origin,
          destination: r.destination,
          description: r.description ?? null,
          unitType: r.unitType,
          unitTargets,
          status: r.status,
          // Volumen mensual escrito por JTP (visible para el transportista en rutas activas).
          jtpVolume: r.weeklyVolume ?? null,
          selected: selectedRouteIds.has(r.id),
          selections: selectionsByRoute.get(r.id) ?? [],
          carrierTarget: null,
          carrierWeeklyVolume: null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

// PUT  — guarda/reemplaza selecciones del carrier
// body: [{ routeId, carrierTarget }]
export async function PUT(request: NextRequest) {
  try {
    // Quien captura (userId) puede no ser la empresa (carrierId): los datos y
    // los candados de JTP son de la empresa; la bitácora, de quien lo hizo.
    const { carrierId, userId, session } = await requireCarrierAccount("editRates");

    const raw: unknown = await request.json().catch(() => null);
    // Se guarda una página (un tipo de unidad) a la vez.
    const pageUnitType =
      request.nextUrl.searchParams.get("unitType") ??
      (Array.isArray(raw) && typeof raw[0]?.unitType === "string" ? (raw[0].unitType as string) : "");
    const parsed = readCarrierRates(raw, pageUnitType);
    if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
    const body = parsed.items;

    // Las rutas tienen que existir y ofrecer ese tipo de unidad.
    const routes = body.length
      ? await prisma.route.findMany({
          where: { id: { in: body.map((b) => b.routeId) } },
          select: { id: true, status: true, unitType: true, unitTargets: { select: { unitType: true } } },
        })
      : [];
    const routeById = new Map(routes.map((r) => [r.id, r]));
    for (const item of body) {
      const route = routeById.get(item.routeId);
      const offers = route && (route.unitType === item.unitType || route.unitTargets.some((u) => u.unitType === item.unitType));
      if (!route || !offers) return Response.json({ error: "Alguna ruta ya no existe o no es de ese tipo de unidad." }, { status: 400 });
    }

    const userRecord = await prisma.user.findUnique({
      where: { id: carrierId },
      select: { canEditTarget: true, canEditRoutes: true, canAddRoutes: true },
    });

    const existingRoutes = await prisma.carrierRoute.findMany({
      where: { carrierId: carrierId, unitType: pageUnitType },
      include: { route: { select: { status: true } } },
    });
    const existingMap = new Map(existingRoutes.map((r) => [`${r.routeId}:${r.unitType}`, r]));
    const incomingKeys = new Set(body.map((r) => `${r.routeId}:${r.unitType}`));
    const canEditGlobally = userRecord?.canEditRoutes ?? false;

    // Categorize routes
    const toCreate = body.filter((item) => !existingMap.has(`${item.routeId}:${item.unitType}`));
    // Solo se consideran para borrar las selecciones de rutas ACTIVAS: el
    // transportista ya no ve las pendientes/inactivas, así que nunca vienen en
    // el cuerpo de la petición y borrarlas sería una pérdida de datos.
    const toDelete = existingRoutes.filter(
      (item) => item.route.status === "active" && !incomingKeys.has(`${item.routeId}:${item.unitType}`)
    );
    const toUpdate = body.filter((item) => existingMap.has(`${item.routeId}:${item.unitType}`));

    // JTP puede cerrarle al transportista la opción de agregar rutas nuevas.
    if (toCreate.length > 0 && userRecord && !userRecord.canAddRoutes) {
      return Response.json({ error: "JTP no tiene abierta la opción de agregar rutas nuevas para tu empresa." }, { status: 403 });
    }

    // Las rutas nuevas solo pueden ser de las que JTP tiene activas.
    if (toCreate.some((item) => routeById.get(item.routeId)?.status !== "active")) {
      return Response.json({ error: "Esa ruta ya no está disponible." }, { status: 400 });
    }

    // Check permissions for deletions
    const unauthorizedDeletes = toDelete.filter((item) => !canEditGlobally && !item.editUnlockApproved);
    // Check permissions for updates (only block if something actually changed).
    // El candado protege el TARGET: una fila guardada solo puede cambiar su target
    // con permiso global o con el desbloqueo por ruta aprobado por el admin.
    // El volumen mensual es información operativa y siempre puede actualizarse.
    const unauthorizedUpdates = toUpdate.filter((item) => {
      const prev = existingMap.get(`${item.routeId}:${item.unitType}`)!;
      const targetChanged = (prev.carrierTarget ?? null) !== (item.carrierTarget ?? null);
      // Una ruta que JTP le asignó sin costo la puede cotizar la primera vez.
      const firstCapture = prev.carrierTarget == null;
      return targetChanged && !firstCapture && !canEditGlobally && !prev.editUnlockApproved;
    });

    if (unauthorizedDeletes.length > 0 || unauthorizedUpdates.length > 0) {
      return Response.json(
        { error: "No tienes autorización para editar esas rutas. Solicita desbloqueo al administrador." },
        { status: 403 }
      );
    }

    // Build transaction operations
    const ops = [];

    // Create new routes
    if (toCreate.length > 0) {
      ops.push(
        prisma.carrierRoute.createMany({
          data: toCreate.map((item) => ({
            carrierId: carrierId,
            routeId: item.routeId,
            unitType: item.unitType,
            carrierTarget: item.carrierTarget ?? undefined,
            carrierWeeklyVolume: item.carrierWeeklyVolume ?? undefined,
          })),
        })
      );
    }

    // Delete removed routes (already permission-checked above)
    for (const item of toDelete) {
      ops.push(prisma.carrierRoute.delete({ where: { id: item.id } }));
    }

    // Update existing routes that have permission (global or per-route unlock)
    for (const item of toUpdate) {
      const prev = existingMap.get(`${item.routeId}:${item.unitType}`)!;
      if (!canEditGlobally && !prev.editUnlockApproved && prev.carrierTarget != null) {
        // Fila con target bloqueado: solo se permite actualizar el volumen mensual.
        if ((prev.carrierWeeklyVolume ?? null) !== (item.carrierWeeklyVolume ?? null)) {
          ops.push(
            prisma.carrierRoute.update({
              where: { id: prev.id },
              data: { carrierWeeklyVolume: item.carrierWeeklyVolume },
            })
          );
        }
        continue;
      }
      // Sin cambios no se toca: así tampoco se gasta el desbloqueo aprobado.
      if ((prev.carrierTarget ?? null) === (item.carrierTarget ?? null) && (prev.carrierWeeklyVolume ?? null) === (item.carrierWeeklyVolume ?? null)) {
        continue;
      }
      ops.push(
        prisma.carrierRoute.update({
          where: { id: prev.id },
          data: {
            carrierTarget: item.carrierTarget ?? undefined,
            carrierWeeklyVolume: item.carrierWeeklyVolume ?? undefined,
            // Reset per-route approval after saving so each edit requires fresh approval
            editUnlockApproved: false,
            editUnlockRequested: false,
          },
        })
      );
    }

    // Guardar sin cambios no avisa a pricing ni cierra la edición.
    if (ops.length === 0) return Response.json({ ok: true, unchanged: true });
    await prisma.$transaction(ops);
    // Su costo vigente también es el del año en curso en el histórico por año.
    const saved = await prisma.carrierRoute.findMany({ where: { carrierId, unitType: pageUnitType }, select: { id: true, carrierTarget: true } });
    await mirrorCarrierCurrentYear(saved.map((r) => ({ carrierRouteId: r.id, target: r.carrierTarget })));

    // Notificación a pricing
    // A pricing le interesa lo que cambió, no toda la página.
    const changed = [
      ...toCreate,
      ...toUpdate.filter((item) => {
        const prev = existingMap.get(`${item.routeId}:${item.unitType}`)!;
        return (prev.carrierTarget ?? null) !== (item.carrierTarget ?? null) || (prev.carrierWeeklyVolume ?? null) !== (item.carrierWeeklyVolume ?? null);
      }),
    ];
    if (changed.length > 0) void notifyPricing(carrierId, changed);

    // Tras guardar: se bloquea editar lo ya guardado (targets y desmarcar).
    await prisma.user.update({
      where: { id: carrierId },
      data: { canEditRoutes: false, canEditTarget: false },
    });

    void logAudit({
      resource: "carrier_routes", resourceId: carrierId,
      resourceLabel: `Selección de rutas (${body.length})`,
      action: "updated", userId, userName: (session.user as { name: string }).name,
    });

    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

async function notifyPricing(
  carrierId: string,
  items: { routeId: string; carrierTarget: number | null; carrierWeeklyVolume: number | null }[]
) {
  try {
    if (items.length === 0) return;

    const [carrier, routes] = await Promise.all([
      prisma.user.findUnique({
        where: { id: carrierId },
        select: { name: true, email: true },
      }),
      prisma.route.findMany({
        where: { id: { in: items.map((i) => i.routeId) } },
        select: { id: true, origin: true, destination: true },
      }),
    ]);

    const routeMap = new Map(routes.map((r) => [r.id, r]));
    const now = new Date().toLocaleString("es-MX", {
      timeZone: "America/Mexico_City",
      dateStyle: "short",
      timeStyle: "short",
    });

    const lineas = items
      .map((item) => {
        const r = routeMap.get(item.routeId);
        if (!r) return null;
        const target = item.carrierTarget != null
          ? `$${item.carrierTarget.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`
          : "Sin target";
        const vol = item.carrierWeeklyVolume != null ? `${item.carrierWeeklyVolume} unid./mes` : "—";
        return { origin: r.origin, destination: r.destination, target, volume: vol };
      })
      .filter((l): l is BidRouteLine => l !== null);

    const { subject, html, text } = buildCarrierBidEmail({
      carrierName: carrier?.name ?? "desconocido",
      carrierEmail: carrier?.email ?? "",
      when: now,
      routes: lineas,
    });

    await sendEmail({ to: PRICING_EMAIL, subject, html, text });
  } catch (e) {
    console.error("[carrier/routes] Error al enviar notificación:", e);
  }
}
