import { prisma } from "@/lib/db";
import { requireCollaboratorOrAdmin } from "@/lib/auth-server";
import { isMonthKey } from "@/lib/carrier-evaluation";
import { evaluatorDepartment } from "@/lib/carrier-month-evaluations-server";

/**
 * GET ?legalName=…&month=YYYY-MM — la evaluación de quien está en sesión para
 * ese proveedor y mes. La usa el diálogo "Incidencias y calificación" de las
 * tablas de embarques y de finanzas.
 */
export async function GET(request: Request) {
  try {
    const session = await requireCollaboratorOrAdmin();
    const params = new URL(request.url).searchParams;
    const legalName = (params.get("legalName") ?? "").trim();
    const month = params.get("month");
    if (!legalName || !isMonthKey(month)) return Response.json({ error: "Datos incompletos." }, { status: 400 });
    const [mine, department] = await Promise.all([
      prisma.carrierDepartmentEvaluation.findUnique({
        where: { legalName_month_userId: { legalName, month, userId: session.user.id } },
        select: { stars: true, comment: true },
      }),
      evaluatorDepartment(session.user),
    ]);
    return Response.json({ mine, department });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("[carrier-evaluations/monthly/mine]", e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
