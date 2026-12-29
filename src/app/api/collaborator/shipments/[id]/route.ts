import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { notifyShipmentStatus } from "@/lib/whatsapp-auto";
import { prisma } from "@/lib/db";
import { isShipmentStatus } from "@/lib/shipment-statuses";
import { readExtraCosts } from "@/lib/shipment-extras";
import { cartaPorteForDb, cartaPorteSummary, readCartaPorte } from "@/lib/carta-porte";

/** Carta porte para la bitácora: se compara completa y se muestra resumida. */
const cpText = (v: unknown): string | null => (v ? JSON.stringify(readCartaPorte(v)) : null);
const CP_FORMAT = {
  cartaPorte: (v: unknown) => (typeof v === "string" && v ? (cartaPorteSummary(readCartaPorte(JSON.parse(v))) ?? "Capturada") : null),
};

/** Costos extra en texto para la bitácora: "Maniobras $1,500/$1,000; …". */
function extrasText(v: unknown): string {
  return readExtraCosts(v).map((x) => `${x.concept} $${x.sale ?? 0}/$${x.cost ?? 0}`).join("; ");
}
import { resolveIncidentTypes } from "@/lib/incident-yes-no";
import { requireCollaboratorOrAdmin } from "@/lib/auth-server";
import { logAudit, diffObjects } from "@/lib/audit-log";
import { shipmentDeleteBlock, shipmentLockReason, LOCK_TEXT, statusChangeAllowed } from "@/lib/shipment-lock";
import { readTariffs, isTariffOnlyBody, canManageTariffs } from "@/lib/shipment-tariffs";
import { outcomeAfterStatus } from "@/lib/shipment-outcome";
import { deleteShipmentWithFinance, syncShipmentFinance } from "@/lib/shipment-tariffs-server";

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
  sale?: number | null;
  cost?: number | null;
  deliveryOutcome?: string | null;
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
    sale: s.sale ?? null,
    cost: s.cost ?? null,
    deliveryOutcome: s.deliveryOutcome ?? null,
    status: s.status,
    createdAt: s.createdAt.toISOString(),
  };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireCollaboratorOrAdmin();
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { canViewShipments: true, canViewFinances: true },
    });
    if (!me?.canViewShipments) {
      return Response.json({ error: "Sin permiso" }, { status: 403 });
    }

    const { id } = await params;
    const shipment = await prisma.shipment.findUnique({ where: { id } });
    if (!shipment) return Response.json({ error: "No encontrado" }, { status: 404 });
    // Las tarifas son de Finanzas: solo viajan a quien puede verlas.
    if (!canManageTariffs(session.user, me)) {
      const json: Partial<ReturnType<typeof toJson>> = toJson(shipment);
      delete json.sale;
      delete json.cost;
      return Response.json(json);
    }
    return Response.json(toJson(shipment));
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

const SHIPMENT_LABELS: Record<string, string> = {
  eco: "ECO",
  client: "Cliente",
  origin: "Origen",
  destination: "Destino",
  product: "Producto",
  pickupDate: "Recolección",
  deliveryDate: "Entrega",
  legalName: "Proveedor",
  operatorName: "Nombre operador",
  truck: "Tracto",
  trailer: "Caja",
  unit: "Unidad",
  phone: "Celular",
  comments: "Comentarios",
  originAddress: "Dirección de origen",
  reference: "Referencia",
  destinationAddress: "Dirección de destino",
  extraCosts: "Costos extra",
  cartaPorte: "Carta porte",
  incident: "Incidencia",
  incidentTypes: "Tipos de incidencia",
  status: "Estado",
  sale: "Tarifa de venta",
  cost: "Tarifa de compra",
};

const SHIPMENT_CLOSED_STATUS = "returned";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireCollaboratorOrAdmin();
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { canUpdateShipments: true, canViewFinances: true },
    });
    if (!me?.canUpdateShipments) {
      return Response.json({ error: "Sin permiso" }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const canTariffs = canManageTariffs(session.user, me);
    const {
      eco, client, origin, destination, product,
      pickupDate, deliveryDate, legalName, operatorName,
      truck, trailer, unit, phone, comments, incident, incidentType, status, originAddress, destinationAddress, reference,
      _confirmedEmail,
    } = body as Record<string, string | null | undefined>;

    const tariffs = readTariffs(body as Record<string, unknown>);
    if (!tariffs.ok) return Response.json({ error: tariffs.error }, { status: 400 });
    const touchesTariffs = Object.keys(tariffs.data).length > 0;
    if (touchesTariffs && !canTariffs) {
      return Response.json({ error: "Sin permiso para capturar tarifas" }, { status: 403 });
    }

    const shipment = await prisma.shipment.findUnique({ where: { id } });
    if (!shipment) return Response.json({ error: "No encontrado" }, { status: 404 });


    // Regla: cuando el embarque está cerrado, no se permite modificar nada más a menos
    // que dirección lo desbloquee confirmando su correo (_confirmedEmail === session.user.email).
    // El colaborador no desbloquea: decisión del cliente.
    const emailConfirmed =
      session.user.role === "admin" &&
      typeof _confirmedEmail === "string" &&
      _confirmedEmail.toLowerCase() === session.user.email.toLowerCase();

    // Cerrado o sin incidencias: solo lectura, salvo que confirme su correo.
    const lock = shipmentLockReason(shipment);
    // Las tarifas se pueden capturar aunque esté bloqueado: suelen confirmarse al cerrar.
    const tariffOnly = canTariffs && isTariffOnlyBody(body as Record<string, unknown>);
    // El estado se cambia aunque esté "sin incidencias" (cambio rápido desde la tabla).
    const statusOnly = statusChangeAllowed(lock, body as Record<string, unknown>);
    if (lock && !emailConfirmed && !tariffOnly && !statusOnly) {
      return Response.json(
        {
          error:
            session.user.role === "admin"
              ? `${LOCK_TEXT[lock].title}: no se puede modificar. Confirma tu correo electrónico para editar.`
              : `${LOCK_TEXT[lock].title}: solo dirección puede desbloquearlo.`,
        },
        { status: 403 },
      );
    }

    const data: Record<string, unknown> = {};
    if (eco !== undefined) data.eco = (eco as string)?.trim() || null;
    if (client !== undefined) data.client = (client as string)?.trim() || null;
    if (origin !== undefined) data.origin = (origin as string)?.trim() || null;
    if (destination !== undefined) data.destination = (destination as string)?.trim() || null;
    if (product !== undefined) data.product = (product as string)?.trim() || null;
    if (pickupDate !== undefined) data.pickupDate = pickupDate ? new Date(pickupDate) : null;
    if (deliveryDate !== undefined) data.deliveryDate = deliveryDate ? new Date(deliveryDate) : null;
    if (legalName !== undefined) data.legalName = (legalName as string)?.trim() || null;
    if (operatorName !== undefined) data.operatorName = (operatorName as string)?.trim() || null;
    if (truck !== undefined) data.truck = (truck as string)?.trim() || null;
    if (trailer !== undefined) data.trailer = (trailer as string)?.trim() || null;
    if (unit !== undefined) data.unit = (unit as string)?.trim() || null;
    if (phone !== undefined) data.phone = (phone as string)?.trim() || null;
    if (comments !== undefined) data.comments = (comments as string)?.trim() || null;
    if (originAddress !== undefined) data.originAddress = (originAddress as string)?.trim() || null;
    if (reference !== undefined) data.reference = (reference as string)?.trim() || null;
    if (destinationAddress !== undefined) data.destinationAddress = (destinationAddress as string)?.trim() || null;
    if ((body as Record<string, unknown>).cartaPorte !== undefined) {
      data.cartaPorte = cartaPorteForDb((body as Record<string, unknown>).cartaPorte) ?? Prisma.DbNull;
    }
    if (incident !== undefined) data.incident = (incident as string)?.trim() || null;
    // Sin incidencia no hay tipos (con la incidencia que quede guardada). Llegan
    // como lista (incidentTypes) o, de pantallas viejas, uno solo (incidentType).
    const finalIncident = incident !== undefined ? (data.incident as string | null) : shipment.incident;
    const bodyTypes = (body as Record<string, unknown>).incidentTypes;
    const nextTypes = resolveIncidentTypes(finalIncident, bodyTypes !== undefined ? bodyTypes : incidentType !== undefined ? incidentType : shipment.incidentTypes);
    data.incidentTypes = nextTypes;
    data.incidentType = nextTypes[0] ?? null;
    if (status !== undefined) {
      if (isShipmentStatus(status)) data.status = status;
    }
    Object.assign(data, tariffs.data);
    // El resultado de la entrega sobrevive al cierre (lo usa la calificación de transportistas).
    if (data.status !== undefined && data.status !== shipment.status) {
      data.deliveryOutcome = outcomeAfterStatus(data.status as string, shipment.deliveryOutcome);
    }

    const updated = await prisma.shipment.update({ where: { id }, data });
    // Al cliente le llega un WhatsApp con el nuevo estado (si está prendido).
    // Va después de responder: un mensaje que no sale no frena el cambio.
    if (updated.status !== shipment.status) {
      const actor = { id: session.user.id, name: session.user.name };
      after(() => notifyShipmentStatus(updated, actor));
    }
    // Un solo registro de finanzas por embarque: se crea al cerrarlo y se
    // actualiza si se edita cerrado o se reabre y se vuelve a cerrar.
    if (touchesTariffs || updated.status === SHIPMENT_CLOSED_STATUS || shipment.status === SHIPMENT_CLOSED_STATUS) {
      const finance = await syncShipmentFinance(updated, SHIPMENT_CLOSED_STATUS);
      if (finance) {
        void logAudit({
          resource: "finance",
          resourceId: finance.id,
          resourceLabel: `${finance.eco ?? ""} – ${finance.origin ?? ""} → ${finance.destination ?? ""}`.trim(),
          action: "created",
          userId: session.user.id,
          userName: session.user.name,
        });
      }
    }

    const changes = diffObjects(
      { ...shipment, extraCosts: extrasText(shipment.extraCosts), cartaPorte: cpText(shipment.cartaPorte) } as unknown as Record<string, unknown>,
      { ...updated, extraCosts: extrasText(updated.extraCosts), cartaPorte: cpText(updated.cartaPorte) } as unknown as Record<string, unknown>,
      SHIPMENT_LABELS,
      CP_FORMAT
    );
    if (changes.length > 0) {
      void logAudit({
        resource: "shipment",
        resourceId: id,
        resourceLabel: `${updated.eco ?? ""} – ${updated.origin ?? ""} → ${updated.destination ?? ""}`.trim(),
        action: "updated",
        userId: session.user.id,
        userName: session.user.name,
        changes,
      });
    }

    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireCollaboratorOrAdmin();
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { canDeleteShipments: true },
    });
    if (!me?.canDeleteShipments) {
      return Response.json({ error: "Sin permiso" }, { status: 403 });
    }

    const { id } = await params;
    const shipment = await prisma.shipment.findUnique({ where: { id } });
    if (!shipment) return Response.json({ error: "No encontrado" }, { status: 404 });
    // Cerrado o sin incidencias: solo dirección, confirmando su correo.
    const body = (await req.json().catch(() => ({}))) as { confirmEmail?: unknown };
    const block = shipmentDeleteBlock(shipment, {
      isAdmin: session.user.role === "admin",
      emailConfirmed:
        typeof body.confirmEmail === "string" &&
        body.confirmEmail.trim().toLowerCase() === session.user.email.toLowerCase(),
    });
    if (block) return Response.json({ error: block }, { status: 403 });
    await deleteShipmentWithFinance(shipment);
    void logAudit({
      resource: "shipment",
      resourceId: id,
      resourceLabel: `${shipment.eco ?? ""} – ${shipment.origin ?? ""} → ${shipment.destination ?? ""}`.trim(),
      action: "deleted",
      userId: session.user.id,
      userName: session.user.name,
    });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
