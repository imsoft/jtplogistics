import { prisma } from "@/lib/db";
import { adminHandler } from "@/lib/api-handler";
import { generalAverage, scoreShipments, scoreToStars, shipmentMonth, toHalfStars, type PersonEvaluation } from "@/lib/carrier-evaluation";

export interface CarrierRating {
  legalName: string;
  totalShipments: number;
  delivered: number;
  deliveredWithDelay: number;
  notDelivered: number;
  inTransit: number; // pending, in_transit y at_risk
  withIncident: number;
  /** 0–100 | null if no closed shipments */
  punctualityScore: number | null;
  /** 0–100 | null sin embarques */
  incidentFreeScore: number | null;
  /** 0–100 | null if no closed shipments */
  deliveryRateScore: number | null;
  /** 0–100 ponderado | null sin embarques */
  overallScore: number | null;
  /** Automática: 1–5 en medias (4.5) | null sin embarques */
  stars: number | null;
  /** Promedio de sus meses con las evaluaciones del equipo (a un decimal) | null si nadie lo ha evaluado */
  teamAverage: number | null;
  /** General sin la manual: la del equipo si la hay; si no, la automática. */
  generalStars: number | null;
  /** Calificación de JTP (1–5 en medias) | null si no se ha calificado */
  manualStars: number | null;
  manualNotes: string | null;
  manualRatedByName: string | null;
  /** ISO | null */
  manualRatedAt: string | null;
}

export function GET() {
  return adminHandler(async () => {
    const [shipments, manualRatings, carriers, teamEvals] = await Promise.all([
      prisma.shipment.findMany({
        where: { legalName: { not: null } },
        select: { legalName: true, status: true, deliveryOutcome: true, incident: true, pickupDate: true, deliveryDate: true, createdAt: true },
      }),
      prisma.carrierManualRating.findMany({
        select: { legalName: true, stars: true, notes: true, updatedAt: true, ratedBy: { select: { name: true } } },
      }),
      // Todos los proveedores: también los que aún no tienen embarques se
      // pueden evaluar a mano (antes solo salían los que tenían embarques).
      prisma.user.findMany({
        where: { role: "carrier", parentCarrierId: null },
        select: { profile: { select: { legalName: true } } },
      }),
      prisma.carrierDepartmentEvaluation.findMany({ select: { legalName: true, month: true, department: true, stars: true } }),
    ]);

    // Evaluaciones del equipo por razón social (sin mayúsculas) y mes.
    const evalsByCarrier = new Map<string, Map<string, PersonEvaluation[]>>();
    for (const e of teamEvals) {
      const key = e.legalName.trim().toLowerCase();
      const months = evalsByCarrier.get(key) ?? new Map<string, PersonEvaluation[]>();
      months.set(e.month, [...(months.get(e.month) ?? []), { department: e.department, stars: e.stars }]);
      evalsByCarrier.set(key, months);
    }
    /** Promedio general con el equipo: cada mes con embarques o evaluaciones, automática del mes + departamentos. */
    const teamAverageFor = (legalName: string, list: typeof shipments) => {
      const evals = evalsByCarrier.get(legalName.toLowerCase());
      if (!evals) return null;
      const byMonth = new Map<string, typeof shipments>();
      for (const s of list) byMonth.set(shipmentMonth(s), [...(byMonth.get(shipmentMonth(s)) ?? []), s]);
      const months = [...new Set([...byMonth.keys(), ...evals.keys()])];
      return generalAverage(
        months.map((m) => {
          const st = scoreShipments(byMonth.get(m) ?? []);
          return { autoStars: st ? scoreToStars(st.overallScore) : null, evaluations: evals.get(m) ?? [] };
        }),
      );
    };

    const manualMap = new Map(manualRatings.map((m) => [m.legalName, m]));

    // Agrupados por razón social, igual que siempre.
    const byCarrier = new Map<string, typeof shipments>();
    for (const s of shipments) {
      const name = s.legalName!.trim();
      if (!name) continue;
      byCarrier.set(name, [...(byCarrier.get(name) ?? []), s]);
    }

    const ratings: CarrierRating[] = [];
    for (const [legalName, list] of byCarrier) {
      const stats = scoreShipments(list);
      if (!stats) continue;
      const manual = manualMap.get(legalName);
      const teamAverage = teamAverageFor(legalName, list);
      const auto = scoreToStars(stats.overallScore);
      ratings.push({
        legalName,
        totalShipments: stats.total,
        delivered: stats.delivered,
        deliveredWithDelay: stats.deliveredWithDelay,
        notDelivered: stats.notDelivered,
        inTransit: stats.inTransit,
        withIncident: stats.withIncident,
        punctualityScore: stats.punctualityScore,
        incidentFreeScore: stats.incidentFreeScore,
        deliveryRateScore: stats.deliveryRateScore,
        overallScore: stats.overallScore,
        stars: auto,
        teamAverage,
        generalStars: toHalfStars(teamAverage) ?? auto,
        manualStars: manual?.stars ?? null,
        manualNotes: manual?.notes ?? null,
        manualRatedByName: manual?.ratedBy?.name ?? null,
        manualRatedAt: manual?.updatedAt.toISOString() ?? null,
      });
    }

    const seen = new Set(ratings.map((r) => r.legalName.toLowerCase()));
    for (const c of carriers) {
      const legalName = c.profile?.legalName?.trim();
      if (!legalName || seen.has(legalName.toLowerCase())) continue;
      seen.add(legalName.toLowerCase());
      const manual = manualMap.get(legalName);
      const teamAverage = teamAverageFor(legalName, []);
      ratings.push({
        legalName,
        totalShipments: 0,
        delivered: 0,
        deliveredWithDelay: 0,
        notDelivered: 0,
        inTransit: 0,
        withIncident: 0,
        punctualityScore: null,
        incidentFreeScore: null,
        deliveryRateScore: null,
        overallScore: null,
        stars: null,
        teamAverage,
        generalStars: toHalfStars(teamAverage),
        manualStars: manual?.stars ?? null,
        manualNotes: manual?.notes ?? null,
        manualRatedByName: manual?.ratedBy?.name ?? null,
        manualRatedAt: manual?.updatedAt.toISOString() ?? null,
      });
    }

    // Primero los que tienen embarques (por puntaje), luego el resto por nombre.
    ratings.sort(
      (a, b) =>
        (b.overallScore ?? -1) - (a.overallScore ?? -1) ||
        b.totalShipments - a.totalShipments ||
        a.legalName.localeCompare(b.legalName, "es")
    );
    return Response.json(ratings);
  });
}
