import type { Finance, Shipment } from "@prisma/client";
import { prisma } from "@/lib/db";
import { financeMatchesShipment } from "@/lib/finance-shipment-match";
import { shipmentTotals } from "@/lib/shipment-tariffs";

/** Los datos del embarque que se copian a su registro de finanzas. */
function financeData(s: Shipment) {
  return {
    eco: s.eco,
    client: s.client,
    origin: s.origin,
    destination: s.destination,
    // Finanzas guarda el total: tarifa base más costos extra.
    sale: shipmentTotals(s).sale,
    product: s.product,
    pickupDate: s.pickupDate,
    deliveryDate: s.deliveryDate,
    legalName: s.legalName,
    cost: shipmentTotals(s).cost,
    operatorName: s.operatorName,
    truck: s.truck,
    trailer: s.trailer,
    unit: s.unit,
    phone: s.phone,
    comments: s.comments,
    incident: s.incident,
    incidentType: s.incidentType,
    incidentTypes: s.incidentTypes,
  };
}

/** El registro de finanzas del embarque: el ligado, o uno viejo sin liga que coincida. */
export async function financeOf(shipment: Shipment): Promise<Finance | null> {
  const linked = await prisma.finance.findUnique({ where: { shipmentId: shipment.id } });
  if (linked) return linked;
  if (!shipment.eco || !shipment.client || !shipment.origin || !shipment.destination) return null;
  const candidates = await prisma.finance.findMany({
    where: { shipmentId: null, eco: shipment.eco, client: shipment.client, origin: shipment.origin, destination: shipment.destination },
    orderBy: { createdAt: "desc" },
  });
  return candidates.find((f) => financeMatchesShipment(f, shipment)) ?? null;
}

/**
 * Mantiene el registro de finanzas de un embarque: uno solo por embarque.
 * - Cerrado: se crea si no existe; si existe, se actualiza con lo del embarque
 *   (aunque se haya editado después de cerrarlo o reabierto y vuelto a cerrar).
 * - No cerrado: si ya tenía registro (se reabrió), solo se le llevan las tarifas.
 * Devuelve el registro si se acaba de crear, para dejarlo en la bitácora.
 */
export async function syncShipmentFinance(shipment: Shipment, closedStatus: string): Promise<Finance | null> {
  const existing = await financeOf(shipment);
  if (shipment.status === closedStatus) {
    const data = { ...financeData(shipment), shipmentId: shipment.id };
    if (existing) {
      await prisma.finance.update({ where: { id: existing.id }, data });
      return null;
    }
    return prisma.finance.create({ data });
  }
  if (existing) {
    await prisma.finance.update({
      where: { id: existing.id },
      data: {
        shipmentId: shipment.id,
        ...(shipmentTotals(shipment).sale != null && { sale: shipmentTotals(shipment).sale }),
        ...(shipmentTotals(shipment).cost != null && { cost: shipmentTotals(shipment).cost }),
      },
    });
  }
  return null;
}

/**
 * Los registros de finanzas que pueden corresponder a estos embarques (los
 * ligados y los viejos sin liga del mismo ECO), en lugar de traer toda la
 * tabla en cada página.
 */
export function financesForShipments(shipments: Shipment[]): Promise<Finance[]> {
  if (shipments.length === 0) return Promise.resolve([]);
  const ecos = [...new Set(shipments.map((s) => s.eco).filter((e): e is string => Boolean(e)))];
  return prisma.finance.findMany({
    where: { OR: [{ shipmentId: { in: shipments.map((s) => s.id) } }, ...(ecos.length ? [{ shipmentId: null, eco: { in: ecos } }] : [])] },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Elimina el embarque junto con su registro de finanzas: si el registro se
 * quedara huérfano, su venta y su costo seguirían sumando en los resúmenes.
 */
export async function deleteShipmentWithFinance(shipment: Shipment): Promise<void> {
  const finance = await financeOf(shipment);
  await prisma.$transaction([
    ...(finance ? [prisma.finance.delete({ where: { id: finance.id } })] : []),
    prisma.shipment.delete({ where: { id: shipment.id } }),
  ]);
}

/** Quita la tarifa de venta y la de compra del embarque y de su registro de finanzas. */
export async function clearShipmentTariffs(shipment: Shipment): Promise<void> {
  const finance = await financeOf(shipment);
  await prisma.$transaction([
    prisma.shipment.update({ where: { id: shipment.id }, data: { sale: null, cost: null } }),
    ...(finance ? [prisma.finance.update({ where: { id: finance.id }, data: { sale: null, cost: null } })] : []),
  ]);
}
