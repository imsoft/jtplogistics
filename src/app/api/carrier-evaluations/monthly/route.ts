import { prisma } from "@/lib/db";
import { requireCollaboratorOrAdmin } from "@/lib/auth-server";
import { logAudit } from "@/lib/audit-log";
import { isHalfStar, isMonthKey, monthKeyOf, monthLabel } from "@/lib/carrier-evaluation";
import { evaluatorDepartment, monthOverview } from "@/lib/carrier-month-evaluations-server";

function handle(fn: () => Promise<Response>) {
  return fn().catch((e) => {
    if (e instanceof Response) return e;
    console.error("[carrier-evaluations/monthly]", e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  });
}

/** GET ?month=YYYY-MM — proveedores con embarques ese mes y sus evaluaciones. */
export function GET(request: Request) {
  return handle(async () => {
    const session = await requireCollaboratorOrAdmin();
    const param = new URL(request.url).searchParams.get("month");
    const month = isMonthKey(param) ? param : monthKeyOf(new Date());
    return Response.json(await monthOverview(month, session.user));
  });
}

/** PUT { legalName, month, stars, comment } — la evaluación de quien está en sesión (una por persona y mes). */
export function PUT(request: Request) {
  return handle(async () => {
    const session = await requireCollaboratorOrAdmin();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const legalName = typeof body.legalName === "string" ? body.legalName.trim() : "";
    if (!legalName) return Response.json({ error: "Falta el proveedor." }, { status: 400 });
    if (!isMonthKey(body.month)) return Response.json({ error: "El mes no es válido." }, { status: 400 });
    const month = body.month;
    if (month > monthKeyOf(new Date())) return Response.json({ error: "No se pueden evaluar meses futuros." }, { status: 400 });
    const stars = Number(body.stars);
    if (!isHalfStar(stars)) {
      return Response.json({ error: "La calificación va de 1 a 5 estrellas, en medias (por ejemplo 4.5)." }, { status: 400 });
    }
    const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) || null : null;
    const department = await evaluatorDepartment(session.user);

    const existing = await prisma.carrierDepartmentEvaluation.findUnique({
      where: { legalName_month_userId: { legalName, month, userId: session.user.id } },
    });
    await prisma.carrierDepartmentEvaluation.upsert({
      where: { legalName_month_userId: { legalName, month, userId: session.user.id } },
      create: { legalName, month, userId: session.user.id, department, stars, comment },
      update: { stars, comment, department },
    });

    void logAudit({
      resource: "carrier_department_evaluation",
      resourceId: `${legalName}:${month}:${session.user.id}`,
      resourceLabel: `${legalName} · ${monthLabel(month)} · ${department}`,
      action: existing ? "updated" : "created",
      userId: session.user.id,
      userName: session.user.name,
      changes: [
        { field: "stars", label: "Estrellas", from: existing ? String(existing.stars) : null, to: String(stars) },
        { field: "comment", label: "Comentario", from: existing?.comment ?? null, to: comment },
      ],
    });
    return Response.json(await monthOverview(month, session.user));
  });
}

/** DELETE { legalName, month } — quita la evaluación propia. */
export function DELETE(request: Request) {
  return handle(async () => {
    const session = await requireCollaboratorOrAdmin();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const legalName = typeof body.legalName === "string" ? body.legalName.trim() : "";
    if (!legalName || !isMonthKey(body.month)) return Response.json({ error: "Datos incompletos." }, { status: 400 });
    const month = body.month;
    const existing = await prisma.carrierDepartmentEvaluation.findUnique({
      where: { legalName_month_userId: { legalName, month, userId: session.user.id } },
    });
    if (existing) {
      await prisma.carrierDepartmentEvaluation.delete({ where: { id: existing.id } });
      void logAudit({
        resource: "carrier_department_evaluation",
        resourceId: `${legalName}:${month}:${session.user.id}`,
        resourceLabel: `${legalName} · ${monthLabel(month)} · ${existing.department}`,
        action: "deleted",
        userId: session.user.id,
        userName: session.user.name,
      });
    }
    return Response.json(await monthOverview(month, session.user));
  });
}
