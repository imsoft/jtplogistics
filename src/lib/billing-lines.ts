/**
 * Conceptos de una factura (varios renglones, como en Alegra): cada uno con
 * su importe y su tasa de IVA. Puro, para que pantalla y servidor calculen
 * exactamente lo mismo. La retención de IVA va sobre el subtotal completo.
 */
import { r2 } from "@/lib/billing";

export interface BillingLine {
  concept: string;
  /** Importe sin impuestos. */
  amount: number;
  /** 0.16, 0.08 o 0. */
  ivaRate: number;
}

export const BILLING_LINES_MAX = 50;
const IVA_RATES = [0.16, 0.08, 0];

const toNumber = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(/[$,\s]/g, "")) : NaN);

/**
 * Lee los renglones que llegan del formulario o de la base. Los que vienen
 * sin concepto y sin importe se ignoran; uno inválido devuelve el motivo.
 */
export function readBillingLines(raw: unknown): { ok: true; lines: BillingLine[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: true, lines: [] };
  const lines: BillingLine[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const concept = typeof r.concept === "string" ? r.concept.trim().slice(0, 300) : "";
    const amountRaw = r.amount;
    const empty = amountRaw === undefined || amountRaw === null || amountRaw === "";
    if (!concept && empty) continue;
    const amount = toNumber(amountRaw);
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: `El importe de «${concept || "un concepto"}» debe ser mayor a cero.` };
    const rate = r.ivaRate === undefined || r.ivaRate === "" ? 0.16 : toNumber(r.ivaRate);
    if (!IVA_RATES.includes(rate)) return { ok: false, error: "La tasa de IVA de un concepto no es válida." };
    lines.push({ concept, amount: r2(amount), ivaRate: rate });
  }
  if (lines.length > BILLING_LINES_MAX) return { ok: false, error: `Máximo ${BILLING_LINES_MAX} conceptos por factura.` };
  return { ok: true, lines };
}

/** Subtotal, IVA (renglón por renglón), retención y total. */
export function linesTotals(lines: BillingLine[], withholdingRate = 0) {
  const subtotal = r2(lines.reduce((sum, l) => sum + l.amount, 0));
  const iva = r2(lines.reduce((sum, l) => sum + r2(l.amount * l.ivaRate), 0));
  const ivaWithheld = r2(subtotal * withholdingRate);
  // Una sola tasa si todos los renglones la comparten; si no, la efectiva.
  const uniform = lines.length > 0 && lines.every((l) => l.ivaRate === lines[0].ivaRate);
  const ivaRate = uniform ? lines[0].ivaRate : subtotal > 0 ? Math.round((iva / subtotal) * 10000) / 10000 : 0;
  return { subtotal, iva, ivaWithheld, total: r2(subtotal + iva - ivaWithheld), ivaRate };
}

/** El concepto de la factura (el que sale en listas y búsquedas): los renglones juntos. */
export function conceptFromLines(lines: BillingLine[]): string | null {
  const text = lines.map((l) => l.concept).filter(Boolean).join(" · ");
  return text ? text.slice(0, 500) : null;
}
