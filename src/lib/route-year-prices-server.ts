/**
 * Tarifas (clientes) y costos (proveedores) por año. El del año en curso se
 * guarda además en `client_routes.target` y `carrier_routes.carrier_target`,
 * que es lo que leen embarques, cotizadores y tarifarios.
 */
import { prisma } from "@/lib/db";
import { tariffYear } from "@/lib/client-route-prices";

/**
 * Pone como vigente el precio del año en curso donde ya exista. Lo corre el
 * cron diario: el 1 de enero las tarifas y costos del año nuevo entran solos.
 */
export async function syncCurrentYearTargets(year = tariffYear()): Promise<{ clients: number; carriers: number }> {
  const clients = await prisma.$executeRaw`
    UPDATE client_routes cr SET target = p.target
    FROM client_route_prices p
    WHERE p.client_route_id = cr.id AND p.year = ${year} AND cr.target IS DISTINCT FROM p.target`;
  const carriers = await prisma.$executeRaw`
    UPDATE carrier_routes cr SET carrier_target = p.target
    FROM carrier_route_prices p
    WHERE p.carrier_route_id = cr.id AND p.year = ${year} AND cr.carrier_target IS DISTINCT FROM p.target`;
  return { clients, carriers };
}

/** Guarda el costo del año en curso de esas rutas de proveedor (tras cambiar `carrierTarget`). */
export async function mirrorCarrierCurrentYear(rows: { carrierRouteId: string; target: number | null }[]): Promise<void> {
  const year = tariffYear();
  await prisma.$transaction(
    rows.map((r) =>
      r.target == null
        ? prisma.carrierRoutePrice.deleteMany({ where: { carrierRouteId: r.carrierRouteId, year } })
        : prisma.carrierRoutePrice.upsert({
            where: { carrierRouteId_year: { carrierRouteId: r.carrierRouteId, year } },
            create: { carrierRouteId: r.carrierRouteId, year, target: r.target },
            update: { target: r.target },
          })
    )
  );
}
