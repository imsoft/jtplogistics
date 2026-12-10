import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth-server";
import { incidentScope, incidentTypeDefOrderBy } from "@/lib/prisma/incident-type-order";

/** GET ?scope=financiera para los tipos de Finanzas; sin él, los operativos. */
export async function GET(request: Request) {
  try {
    await requireSession();
    const types = await prisma.incidentTypeDef.findMany({
      where: { scope: incidentScope(new URL(request.url).searchParams.get("scope")) },
      orderBy: incidentTypeDefOrderBy,
    });
    return Response.json(types.map((t) => ({ id: t.id, name: t.name, value: t.value, label: t.name, color: t.color })));
  } catch (e) {
    if (e instanceof Response) return e;
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
