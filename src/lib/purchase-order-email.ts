/**
 * Correo con el que se manda la orden de compra al transportista. Lo firma
 * quien la envía, y el PDF va adjunto.
 */

import { brandedEmail, escapeHtml } from "@/lib/email-layout";
import type { BuiltEmail } from "@/lib/celebration-email";

export interface PurchaseOrderEmailInput {
  eco: string | null;
  carrierName: string;
  origin: string | null;
  destination: string | null;
  senderName: string;
  senderPosition?: string | null;
  /** Nota opcional que escribe quien la envía. */
  message?: string | null;
}

export function buildPurchaseOrderEmail(input: PurchaseOrderEmailInput): BuiltEmail {
  const folio = input.eco?.trim() ? `OC ${input.eco.trim()}` : "Orden de compra";
  const route = [input.origin, input.destination].filter((x) => x?.trim()).join(" – ");
  const signature = input.senderPosition ? `${input.senderName} · ${input.senderPosition.toLowerCase()}` : input.senderName;
  const note = input.message?.trim();
  const intro = `Les compartimos la orden de compra <strong>${escapeHtml(folio)}</strong>${route ? ` del servicio ${escapeHtml(route)}` : ""}. La encuentran en el PDF adjunto.`;

  return {
    subject: `${folio} · JTP Logistics`,
    html: brandedEmail({
      preheader: route || undefined,
      eyebrow: "Orden de compra JTP Logistics",
      heading: folio,
      paragraphs: [
        `Estimados <strong>${escapeHtml(input.carrierName)}</strong>,`,
        intro,
        ...(note ? [escapeHtml(note)] : []),
        "Para cualquier duda pueden responder directamente a este correo.",
        `<strong>${escapeHtml(signature)}</strong>`,
      ],
      highlight: "La factura debe emitirse por el importe de esta orden e indicar el número ECO.",
    }),
    text: [
      `Estimados ${input.carrierName},`,
      "",
      `Les compartimos la orden de compra ${folio}${route ? ` del servicio ${route}` : ""}. La encuentran en el PDF adjunto.`,
      ...(note ? ["", note] : []),
      "",
      "La factura debe emitirse por el importe de esta orden e indicar el número ECO.",
      "",
      "Para cualquier duda pueden responder directamente a este correo.",
      "",
      signature,
      "JTP Logistics",
    ].join("\n"),
  };
}
