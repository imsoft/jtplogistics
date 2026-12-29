/**
 * Evaluación mensual de proveedores: los que tuvieron embarques en el mes, con
 * su calificación automática, sus incidencias por tipo y la evaluación de cada
 * persona de JTP (agrupada por departamento). La usan admin y colaboradores.
 */

import { prisma } from "@/lib/db";
import {
  monthKeyOf,
  monthlyAverage,
  scoreShipments,
  scoreToStars,
  shipmentMonth,
  type DepartmentAverage,
  type ScoreStats,
} from "@/lib/carrier-evaluation";
import { ratingStatus } from "@/lib/shipment-outcome";
import { shipmentStatusLabel } from "@/lib/shipment-statuses";

export interface MonthShipment {
  id: string;
  eco: string | null;
  client: string | null;
  origin: string | null;
  destination: string | null;
  status: string;
  incident: boolean;
  incidentType: string | null;
  incidentTypes: string[];
}

export interface PersonMonthEvaluation {
  userId: string;
  userName: string;
  department: string;
  stars: number;
  comment: string | null;
  updatedAt: string;
}

export interface CarrierMonthRow {
  legalName: string;
  stats: ScoreStats | null;
  autoStars: number | null;
  /** Tipo de incidencia (clave del catálogo, o "sin_tipo") → cuántas. */
  incidentsByType: Record<string, number>;
  shipments: MonthShipment[];
  evaluations: PersonMonthEvaluation[];
  departments: DepartmentAverage[];
  /** Automática + promedio de cada departamento, a un decimal. */
  average: number | null;
  /** La de quien consulta, si ya evaluó. */
  mine: PersonMonthEvaluation | null;
}

export interface MonthOverview {
  month: string;
  /** Meses con embarques, del más reciente al más viejo (para el calendario). */
  months: string[];
  /** Departamento con el que evalúa quien consulta. */
  myDepartment: string;
  carriers: CarrierMonthRow[];
}

const hasIncident = (v: string | null) => {
  const t = (v ?? "").trim().toLowerCase();
  return t !== "" && t !== "no";
};

/** Departamento con el que evalúa una persona (el de su ficha de colaborador). */
export async function evaluatorDepartment(user: { id: string; role?: string | null }): Promise<string> {
  const profile = await prisma.employeeProfile.findUnique({ where: { userId: user.id }, select: { department: true } });
  const dep = profile?.department?.trim();
  if (dep) return dep;
  return user.role === "admin" ? "Dirección" : "Sin departamento";
}

/** Límites amplios del mes (±1 día) para no perder embarques por la zona horaria; se afina con shipmentMonth. */
function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  return { gte: new Date(Date.UTC(y, m - 1, 0)), lt: new Date(Date.UTC(y, m, 2)) };
}

export async function monthOverview(month: string, viewer: { id: string; role?: string | null }): Promise<MonthOverview> {
  const range = monthRange(month);
  const [shipments, allDates, evaluations, myDepartment] = await Promise.all([
    prisma.shipment.findMany({
      where: {
        legalName: { not: null },
        OR: [
          { pickupDate: range },
          { pickupDate: null, deliveryDate: range },
          { pickupDate: null, deliveryDate: null, createdAt: range },
        ],
      },
      select: {
        id: true, eco: true, client: true, origin: true, destination: true, legalName: true,
        status: true, deliveryOutcome: true, incident: true, incidentType: true, incidentTypes: true,
        pickupDate: true, deliveryDate: true, createdAt: true,
      },
    }),
    prisma.shipment.findMany({
      where: { legalName: { not: null } },
      select: { pickupDate: true, deliveryDate: true, createdAt: true },
    }),
    prisma.carrierDepartmentEvaluation.findMany({
      where: { month },
      include: { user: { select: { name: true } } },
    }),
    evaluatorDepartment(viewer),
  ]);

  const byCarrier = new Map<string, { name: string; list: typeof shipments }>();
  for (const s of shipments) {
    if (shipmentMonth(s) !== month) continue;
    const name = s.legalName!.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const entry = byCarrier.get(key) ?? { name, list: [] };
    entry.list.push(s);
    byCarrier.set(key, entry);
  }

  const evalsByCarrier = new Map<string, PersonMonthEvaluation[]>();
  for (const e of evaluations) {
    const key = e.legalName.trim().toLowerCase();
    // Si ya no tiene embarques ese mes, igual se muestra su evaluación.
    if (!byCarrier.has(key)) byCarrier.set(key, { name: e.legalName, list: [] });
    evalsByCarrier.set(key, [
      ...(evalsByCarrier.get(key) ?? []),
      {
        userId: e.userId,
        userName: e.user.name,
        department: e.department,
        stars: e.stars,
        comment: e.comment,
        updatedAt: e.updatedAt.toISOString(),
      },
    ]);
  }

  const carriers: CarrierMonthRow[] = [...byCarrier.entries()].map(([key, { name, list }]) => {
    const stats = scoreShipments(list);
    const autoStars = stats ? scoreToStars(stats.overallScore) : null;
    const evals = (evalsByCarrier.get(key) ?? []).sort((a, b) => a.department.localeCompare(b.department, "es"));
    const { average, departments } = monthlyAverage(autoStars, evals);
    const incidentsByType: Record<string, number> = {};
    for (const s of list) {
      if (!hasIncident(s.incident)) continue;
      // Un embarque con varios tipos cuenta en cada uno.
      const types = s.incidentTypes.length ? s.incidentTypes : [s.incidentType?.trim() || "sin_tipo"];
      for (const t of types) incidentsByType[t] = (incidentsByType[t] ?? 0) + 1;
    }
    return {
      legalName: name,
      stats,
      autoStars,
      incidentsByType,
      shipments: list
        .map((s) => ({
          id: s.id,
          eco: s.eco,
          client: s.client,
          origin: s.origin,
          destination: s.destination,
          status: shipmentStatusLabel(ratingStatus(s.status, s.deliveryOutcome)),
          incident: hasIncident(s.incident),
          incidentType: s.incidentType,
          incidentTypes: s.incidentTypes,
        }))
        .sort((a, b) => (a.eco ?? "").localeCompare(b.eco ?? "", "es", { numeric: true })),
      evaluations: evals,
      departments,
      average,
      mine: evals.find((e) => e.userId === viewer.id) ?? null,
    };
  });
  carriers.sort((a, b) => a.legalName.localeCompare(b.legalName, "es"));

  const months = [...new Set([...allDates.map(shipmentMonth), monthKeyOf(new Date())])].sort().reverse();
  return { month, months, myDepartment, carriers };
}

/** Promedio del mes (automática + departamentos) por mes, para una razón social. */
export async function departmentAveragesFor(legalName: string): Promise<Map<string, { department: string; stars: number }[]>> {
  const rows = await prisma.carrierDepartmentEvaluation.findMany({
    where: { legalName: { equals: legalName.trim(), mode: "insensitive" } },
    select: { month: true, department: true, stars: true },
  });
  const out = new Map<string, { department: string; stars: number }[]>();
  for (const r of rows) out.set(r.month, [...(out.get(r.month) ?? []), { department: r.department, stars: r.stars }]);
  return out;
}
