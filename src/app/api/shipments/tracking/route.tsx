import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth-server";
import { TRACKING_BOARD_MAX, loadTrackingCards, renderTrackingBoard } from "@/lib/tracking-image";

/**
 * GET /api/shipments/tracking?ids=a,b,c[&format=json] — un solo seguimiento
 * con los embarques elegidos en la tabla: la imagen (por omisión) o sus datos
 * (format=json, para armar el PDF). Mismos permisos que la imagen por embarque.
 */

async function canSee(): Promise<boolean> {
  const session = await requireSession();
  const role = session.user.role;
  if (role === "admin" || role === "developer") return true;
  if (role !== "collaborator") return false;
  const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { canViewShipments: true } });
  return Boolean(me?.canViewShipments);
}

export async function GET(request: Request) {
  try {
    if (!(await canSee())) return Response.json({ error: "Sin permiso" }, { status: 403 });
    const url = new URL(request.url);
    const ids = [...new Set((url.searchParams.get("ids") ?? "").split(",").map((v) => v.trim()).filter(Boolean))];
    if (ids.length === 0) return Response.json({ error: "Elige al menos un embarque." }, { status: 400 });
    if (ids.length > TRACKING_BOARD_MAX) {
      return Response.json({ error: `Elige máximo ${TRACKING_BOARD_MAX} embarques por seguimiento.` }, { status: 400 });
    }
    const cards = await loadTrackingCards(ids);
    if (cards.length === 0) return Response.json({ error: "No encontrado" }, { status: 404 });
    if (url.searchParams.get("format") === "json") return Response.json({ cards });
    return await renderTrackingBoard(cards, request.url);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "No se pudo generar el seguimiento." }, { status: 500 });
  }
}
