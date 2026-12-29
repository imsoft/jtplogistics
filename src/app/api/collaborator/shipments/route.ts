import { Prisma, ShipmentStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { incidentWhere } from "@/lib/shipment-filters";
import { SHIPMENT_STATUS_VALUES } from "@/lib/shipment-statuses";
import { searchTerms } from "@/lib/search";
import { readExtraCosts } from "@/lib/shipment-extras";
import { cartaPorteForDb, readCartaPorte } from "@/lib/carta-porte";
import { resolveIncidentTypes } from "@/lib/incident-yes-no";
import { requireCollaboratorOrAdmin } from "@/lib/auth-server";
import { logAudit } from "@/lib/audit-log";
import { findFinanceForShipment } from "@/lib/finance-shipment-match";
import { financesForShipments } from "@/lib/shipment-tariffs-server";
import { readTariffs, canManageTariffs, effectiveTariffs } from "@/lib/shipment-tariffs";
import { isDeliveryOutcome } from "@/lib/shipment-outcome";
import { missingShipmentFields, missingShipmentMessage } from "@/lib/shipment-required";

/** Campos sobre los que aplica la búsqueda de texto (server-side). */
const SEARCH_FIELDS = [
  "eco", "client", "legalName", "origin", "destination", "product",
  "truck", "trailer", "unit", "phone", "comments", "incident", "incidentType",
] as const;

/** Columnas permitidas para ordenar (whitelist contra inyección). */
const SORTABLE_FIELDS = new Set([
  "status", "eco", "client", "origin", "destination", "pickupDate",
  "deliveryDate", "legalName", "comments", "incidentType", "phone",
  "incident", "createdAt",
]);

const VALID_STATUSES: ShipmentStatus[] = [...SHIPMENT_STATUS_VALUES];

function toJson(s: {
  id: string;
  eco: string | null;
  client: string | null;
  origin: string | null;
  destination: string | null;
  product: string | null;
  pickupDate: Date | null;
  deliveryDate: Date | null;
  legalName: string | null;
  operatorName: string | null;
  truck: string | null;
  trailer: string | null;
  unit: string | null;
  phone: string | null;
  comments: string | null;
  originAddress?: string | null;
  reference?: string | null;
  destinationAddress?: string | null;
  extraCosts?: unknown;
  cartaPorte?: unknown;
  incident: string | null;
  incidentType: string | null;
  incidentTypes: string[];
  status: string;
  createdAt: Date;
}) {
  return {
    id: s.id,
    eco: s.eco,
    client: s.client,
    origin: s.origin,
    destination: s.destination,
    product: s.product,
    pickupDate: s.pickupDate?.toISOString() ?? null,
    deliveryDate: s.deliveryDate?.toISOString() ?? null,
    legalName: s.legalName,
    operatorName: s.operatorName,
    truck: s.truck,
    trailer: s.trailer,
    unit: s.unit,
    phone: s.phone,
    comments: s.comments,
    originAddress: s.originAddress ?? null,
    reference: s.reference ?? null,
    destinationAddress: s.destinationAddress ?? null,
    extraCosts: readExtraCosts(s.extraCosts),
    cartaPorte: s.cartaPorte ? readCartaPorte(s.cartaPorte) : null,
    incident: s.incident,
    incidentType: s.incidentType,
    incidentTypes: s.incidentTypes,
    status: s.status,
    createdAt: s.createdAt.toISOString(),
  };
}

export async function GET(request: Request) {
  try {
    const session = await requireCollaboratorOrAdmin();
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { canViewShipments: true, canViewFinances: true },
    });
    if (!me?.canViewShipments) {
      return Response.json({ error: "Sin permiso" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const all = searchParams.get("all") === "1";
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(searchParams.get("pageSize") ?? "20", 10) || 20));
    const q = (searchParams.get("q") ?? "").trim();
    const status = searchParams.get("status");
    const pickupFrom = searchParams.get("pickupFrom");
    const pickupTo = searchParams.get("pickupTo");
    const deliveryFrom = searchParams.get("deliveryFrom");
    const deliveryTo = searchParams.get("deliveryTo");
    const incidentFilter = incidentWhere(searchParams.get("incident"));
    const sortBy = searchParams.get("sortBy") ?? "createdAt";
    const sortDir = searchParams.get("sortDir") === "asc" ? "asc" : "desc";

    const where: Prisma.ShipmentWhereInput = {};

    if (status && VALID_STATUSES.includes(status as ShipmentStatus)) {
      where.status = status as ShipmentStatus;
    }

    if (q) {
      // Tipos de incidencia y de unidad se guardan por clave: también se busca
      // por el nombre que ve la gente ("Retraso en carga", "Tortón").
      const [incidentTypes, unitTypes] = await Promise.all([
        prisma.incidentTypeDef.findMany({ where: { scope: "operativa", name: { contains: q, mode: "insensitive" } }, select: { value: true } }),
        prisma.unitTypeDef.findMany({ where: { name: { contains: q, mode: "insensitive" } }, select: { value: true } }),
      ]);
      where.OR = [
        ...(SEARCH_FIELDS.flatMap((field) =>
          searchTerms(q).map((term) => ({ [field]: { contains: term, mode: "insensitive" as Prisma.QueryMode } }))
        ) as Prisma.ShipmentWhereInput[]),
        ...(incidentTypes.length ? [{ incidentTypes: { hasSome: incidentTypes.map((t) => t.value) } }] : []),
        ...(unitTypes.length ? [{ unit: { in: unitTypes.map((t) => t.value) } }] : []),
      ];
    }

    const pickup: Prisma.DateTimeNullableFilter = {};
    if (pickupFrom) pickup.gte = new Date(`${pickupFrom}T00:00:00.000Z`);
    if (pickupTo) pickup.lte = new Date(`${pickupTo}T23:59:59.999Z`);
    if (pickupFrom || pickupTo) where.pickupDate = pickup;

    const delivery: Prisma.DateTimeNullableFilter = {};
    if (deliveryFrom) delivery.gte = new Date(`${deliveryFrom}T00:00:00.000Z`);
    if (deliveryTo) delivery.lte = new Date(`${deliveryTo}T23:59:59.999Z`);
    if (deliveryFrom || deliveryTo) where.deliveryDate = delivery;

    if (incidentFilter) where.AND = [incidentFilter];

    const orderBy: Prisma.ShipmentOrderByWithRelationInput = SORTABLE_FIELDS.has(sortBy)
      ? ({ [sortBy]: sortDir } as Prisma.ShipmentOrderByWithRelationInput)
      : { createdAt: "desc" };

    const [total, shipments] = await Promise.all([
      prisma.shipment.count({ where }),
      prisma.shipment.findMany({
        where,
        orderBy,
        ...(all ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
      }),
    ]);

    // La tarifa de venta es de Finanzas: solo viaja a quien puede verlas.
    const finances = me.canViewFinances
      ? await financesForShipments(shipments)
      : null;

    return Response.json({
      data: shipments.map((s) => ({
        ...toJson(s),
        ...(finances ? effectiveTariffs(s, findFinanceForShipment(s, finances)) : {}),
      })),
      total,
      page,
      pageSize,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireCollaboratorOrAdmin();
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { canCreateShipments: true, canViewFinances: true },
    });
    if (!me?.canCreateShipments) {
      return Response.json({ error: "Sin permiso" }, { status: 403 });
    }

    const body = await request.json();
    const {
      eco, client, origin, destination, product,
      pickupDate, deliveryDate, legalName, operatorName,
      truck, trailer, unit, phone, comments, incident, incidentType, status, originAddress, destinationAddress, reference,
    } = body as Record<string, string | undefined>;

    const missing = missingShipmentFields({ client, origin, destination, unit });
    if (missing.length > 0) return Response.json({ error: missingShipmentMessage(missing) }, { status: 400 });

    const tariffs = readTariffs(body as Record<string, unknown>);
    if (!tariffs.ok) return Response.json({ error: tariffs.error }, { status: 400 });
    if (Object.keys(tariffs.data).length > 0 && !canManageTariffs(session.user, me)) {
      return Response.json({ error: "Sin permiso para capturar tarifas" }, { status: 403 });
    }

    const validStatuses: string[] = [...SHIPMENT_STATUS_VALUES];

    const newIncidentTypes = resolveIncidentTypes(incident, (body as Record<string, unknown>).incidentTypes ?? incidentType);
    const shipment = await prisma.shipment.create({
      data: {
        eco: eco?.trim() || null,
        client: client?.trim() || null,
        origin: origin?.trim() || null,
        destination: destination?.trim() || null,
        product: product?.trim() || null,
        pickupDate: pickupDate ? new Date(pickupDate) : null,
        deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
        legalName: legalName?.trim() || null,
        operatorName: operatorName?.trim() || null,
        truck: truck?.trim() || null,
        trailer: trailer?.trim() || null,
        unit: unit?.trim() || null,
        phone: phone?.trim() || null,
        comments: comments?.trim() || null,
        originAddress: (originAddress as string | undefined)?.trim() || null,
        reference: (reference as string | undefined)?.trim() || null,
        destinationAddress: (destinationAddress as string | undefined)?.trim() || null,
        cartaPorte: cartaPorteForDb((body as Record<string, unknown>).cartaPorte) ?? Prisma.DbNull,
        incident: incident?.trim() || null,
        // Sin incidencia no hay tipo de incidencia.
        incidentType: newIncidentTypes[0] ?? null,
        incidentTypes: newIncidentTypes,
        ...tariffs.data,
        deliveryOutcome: isDeliveryOutcome(status) ? status : null,
        ...(status && validStatuses.includes(status) && { status: status as "pending" }),
      },
    });

    void logAudit({
      resource: "shipment",
      resourceId: shipment.id,
      resourceLabel: `${eco ?? ""} – ${origin ?? ""} → ${destination ?? ""}`.trim(),
      action: "created",
      userId: session.user.id,
      userName: session.user.name,
    });

    return Response.json({ id: shipment.id }, { status: 201 });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
