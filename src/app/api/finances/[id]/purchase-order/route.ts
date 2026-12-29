import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth-server";
import { DEFAULT_FROM, EmailSendError, sendEmail } from "@/lib/email";
import { buildPurchaseOrderEmail } from "@/lib/purchase-order-email";
import { carrierMatches } from "@/lib/shipment-billing";
import { logAudit } from "@/lib/audit-log";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Tope del adjunto ya en base64. Una orden de compra pesa menos de 200 KB. */
const MAX_PDF_BASE64 = 6 * 1024 * 1024;

/** Quien ve Finanzas puede mandar la orden de compra: dirección, soporte de TI o el colaborador con ese permiso. */
async function requireFinances() {
  const session = await requireSession();
  const role = session.user.role;
  if (role !== "admin" && role !== "developer" && role !== "collaborator") throw Response.json({ error: "Prohibido" }, { status: 403 });
  if (role === "collaborator") {
    const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { canViewFinances: true } });
    if (!me?.canViewFinances) throw Response.json({ error: "Sin permiso" }, { status: 403 });
  }
  return session;
}

/** Correo del transportista del embarque, si está dado de alta en la plataforma. */
async function carrierEmail(legalName: string | null): Promise<string | null> {
  if (!legalName?.trim()) return null;
  const carriers = await prisma.user.findMany({
    where: { role: "carrier", parentCarrierId: null, profile: { isNot: null } },
    select: { email: true, profile: { select: { legalName: true, commercialName: true } } },
  });
  // Si dos transportistas se llaman igual, el embarque guarda "Nombre (correo)".
  const tagged = legalName.match(/\(([^()\s]+@[^()\s]+)\)\s*$/)?.[1]?.toLowerCase();
  const matches = carriers.filter((c) => c.profile && carrierMatches(legalName, c.profile));
  return (tagged ? matches.find((c) => c.email.toLowerCase() === tagged) : matches[0])?.email ?? null;
}

/** GET: a qué correo se propondría mandar la orden de compra de este embarque. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireFinances();
    const { id } = await params;
    const shipment = await prisma.shipment.findUnique({ where: { id }, select: { legalName: true } });
    if (!shipment) return Response.json({ error: "No encontrado" }, { status: 404 });
    return Response.json({ to: await carrierEmail(shipment.legalName) });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("[purchase-order GET]", e);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

/**
 * POST { to, message?, pdfBase64 }: manda la orden de compra al transportista
 * con el PDF adjunto. Sale a nombre de quien la envía; si su dominio no está
 * verificado en Resend, sale con el remitente de la plataforma y las
 * respuestas le siguen llegando a esa persona.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireFinances();
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as { to?: unknown; message?: unknown; pdfBase64?: unknown };
    const to = typeof body.to === "string" ? body.to.trim().toLowerCase() : "";
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
    const pdfBase64 = typeof body.pdfBase64 === "string" ? body.pdfBase64 : "";
    if (!EMAIL_RE.test(to)) return Response.json({ error: "Escribe un correo válido." }, { status: 400 });
    if (!pdfBase64) return Response.json({ error: "Falta el PDF de la orden de compra." }, { status: 400 });
    if (pdfBase64.length > MAX_PDF_BASE64) return Response.json({ error: "El PDF es demasiado grande para enviarlo." }, { status: 400 });
    if (!Buffer.from(pdfBase64.slice(0, 16), "base64").toString("latin1").startsWith("%PDF-")) {
      return Response.json({ error: "El adjunto no es un PDF." }, { status: 400 });
    }

    const shipment = await prisma.shipment.findUnique({ where: { id }, select: { eco: true, legalName: true, origin: true, destination: true } });
    if (!shipment) return Response.json({ error: "No encontrado" }, { status: 404 });
    if (!shipment.legalName?.trim()) return Response.json({ error: "El embarque no tiene transportista." }, { status: 400 });

    const profile = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { name: true, email: true, position: true, employeeProfile: { select: { position: true } } },
    });
    const senderName = profile?.name ?? session.user.name;
    const senderEmail = profile?.email ?? session.user.email;
    const carrierName = shipment.legalName.replace(/\s*\([^()\s]+@[^()\s]+\)\s*$/, "").trim();
    const { subject, html, text } = buildPurchaseOrderEmail({
      eco: shipment.eco,
      carrierName,
      origin: shipment.origin,
      destination: shipment.destination,
      senderName,
      senderPosition: profile?.employeeProfile?.position ?? profile?.position ?? null,
      message,
    });
    const eco = (shipment.eco ?? "").replace(/[^\w-]+/g, "");
    const attachments = [{ filename: `Orden-de-compra${eco ? `-${eco}` : ""}.pdf`, content: pdfBase64 }];

    let fellBack = false;
    try {
      await sendEmail({ to, subject, html, text, from: `${senderName} <${senderEmail}>`, replyTo: senderEmail, attachments });
    } catch (e) {
      if (!(e instanceof EmailSendError && e.domainNotVerified)) throw e;
      fellBack = true;
      await sendEmail({ to, subject, html, text, from: DEFAULT_FROM, replyTo: senderEmail, attachments });
    }

    void logAudit({
      resource: "shipment",
      resourceId: id,
      resourceLabel: `Orden de compra ${shipment.eco ?? ""} enviada a ${to}`.replace(/\s+/g, " "),
      action: "updated",
      userId: session.user.id,
      userName: session.user.name,
    });
    return Response.json({ ok: true, to, fellBack, replyTo: senderEmail });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("[purchase-order POST]", e);
    return Response.json({ error: "No se pudo enviar el correo. Intenta de nuevo en un momento." }, { status: 500 });
  }
}
