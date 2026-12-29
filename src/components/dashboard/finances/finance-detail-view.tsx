"use client";

import { useEffect, useState } from "react";
import { removeItem, useConfirm } from "@/components/ui/confirm-provider";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Building2, CalendarClock, Send, Check, CheckCircle2, Circle, CircleDollarSign, FileText, Loader2, Package, Receipt, Truck } from "lucide-react";
import { ProfileChip, ProfileHero, ProfileQuickFact, ProfileStat, ProfileStats } from "@/components/dashboard/profile/profile-ui";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoRow } from "@/components/dashboard/users/info-row";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";
import { useIncidentTypes } from "@/hooks/use-incident-types";
import { useUnitTypes } from "@/hooks/use-unit-types";
import { INCIDENT_YES_NO_OPTIONS, formatIncidentYesNo } from "@/lib/incident-yes-no";
import { incidentBadgeClass } from "@/lib/constants/incident-colors";
import { AppSelect } from "@/components/ui/app-select";
import { IncidentTypeBadge, IncidentTypeBadges, shipmentIncidentTypes } from "@/components/dashboard/resources/incident-type-badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { carrierPayTotals } from "@/lib/billing";
import { formatMxn, formatPhone } from "@/lib/utils";
import { shipmentStatusDisplay } from "@/components/dashboard/resources/shipments-table";
import { KIND_SLUG, useBillingPerms } from "@/components/dashboard/billing/billing-shared";
import type { FinanceShipmentDetail } from "@/types/finance.types";
import type { PurchaseOrderData } from "./purchase-order-pdf";

function shortDate(iso: string) {
  return new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}
function fmtDate(iso: string | null | undefined) {
  if (!iso) return null;
  // La fecha se guarda a medianoche UTC: en hora de México sería el día anterior.
  return new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("es-MX", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}
const money = (v: number | null | undefined) => (v != null ? `$${formatMxn(v)}` : null);

/** Tarifa con su desglose: base, cada costo extra y el total. */
function TariffRows({ label, base, total, extras }: { label: string; base: number | null | undefined; total: number | null; extras: { concept: string; amount: number | null }[] }) {
  const withExtras = extras.filter((x) => x.amount != null && x.amount !== 0);
  if (withExtras.length === 0) return <InfoRow label={label} value={money(total)} />;
  return (
    <>
      <InfoRow label={`${label} (base)`} value={money(base)} />
      {withExtras.map((x, i) => (
        <InfoRow key={i} label={`+ ${x.concept}`} value={money(x.amount)} />
      ))}
      <InfoRow label={`${label} total`} value={<b>{money(total)}</b>} />
    </>
  );
}

/**
 * Ficha de un embarque en Finanzas: lo del cliente (venta), lo del proveedor
 * (compra) y el embarque, por separado. Las evidencias se marcan aquí.
 */
export function FinanceDetailView({ panel, canMarkEvidence }: { panel: "admin" | "collaborator"; canMarkEvidence: boolean }) {
  const base = `/${panel}/dashboard/finances`;
  const api = `/api/${panel}/finances`;
  const { id } = useParams<{ id: string }>();
  const [row, setRow] = useState<FinanceShipmentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState<string | null>(null);
  const confirm = useConfirm();
  const incidentTypes = useIncidentTypes();
  const financeTypes = useIncidentTypes("financiera");
  const unitTypes = useUnitTypes();

  useEffect(() => {
    if (!id) return;
    fetch(`${api}/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: FinanceShipmentDetail) => setRow(d))
      .catch(() => setError("No se pudo cargar el embarque."));
  }, [api, id]);

  const unitLabel = row?.unit?.trim() ? unitTypes.find((t) => t.value === row.unit)?.label ?? row.unit : null;

  /** Finanzas registra su propia incidencia (Sí/No y uno o varios tipos financieros). */
  async function saveIncident(financeIncident: string, financeIncidentTypes: string[], financeIncidentComments?: string) {
    if (!row) return;
    setBusy(true);
    try {
      const res = await fetch(`${api}/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ financeIncident, financeIncidentTypes: financeIncident === "si" ? financeIncidentTypes : [], ...(financeIncidentComments !== undefined && { financeIncidentComments }) }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; financeIncident?: string | null; financeIncidentTypes?: string[]; financeIncidentComments?: string | null };
      if (!res.ok) throw new Error(d.error ?? "No se pudo guardar.");
      setRow({ ...row, financeIncident: d.financeIncident ?? null, financeIncidentTypes: d.financeIncidentTypes ?? [], financeIncidentComments: d.financeIncidentComments ?? null });
      if (financeIncidentComments !== undefined) setComment(null);
      toast.success(financeIncidentComments !== undefined ? "Comentarios guardados." : "Incidencia guardada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleEvidence() {
    if (!row) return;
    // Quitar la marca se confirma (deshace un dato guardado); marcarla no.
    if (row.evidenceReceivedOn && !(await confirm(removeItem("la marca de evidencias recibidas", true)))) return;
    setBusy(true);
    try {
      const res = await fetch(`${api}/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evidenceReceived: !row.evidenceReceivedOn }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; evidenceReceivedOn?: string | null };
      if (!res.ok) throw new Error(d.error ?? "No se pudo guardar.");
      setRow({ ...row, evidenceReceivedOn: d.evidenceReceivedOn ?? null });
      toast.success(d.evidenceReceivedOn ? "Evidencias marcadas como recibidas." : "Se quitó la marca de evidencias.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="text-destructive py-6 text-sm">{error}</p>;
  if (!row) return <ResourceDetailSkeleton />;

  const status = shipmentStatusDisplay(row.status, row.incident);
  const extras = row.extraCosts ?? [];

  const profit = row.sale != null && row.cost != null ? row.sale - row.cost : null;
  const margin = profit != null && row.sale ? Math.round((profit / row.sale) * 100) : null;
  // Lo que se le paga al transportista: flete al 12 % (16 % − 4 % de retención) y adicionales al 16 %.
  const extraCost = extras.reduce((sum, x) => sum + (x.cost ?? 0), 0);
  const pay = row.cost != null && row.cost > 0 ? carrierPayTotals(row.cost - extraCost, extraCost) : null;
  const commentText = comment ?? row.financeIncidentComments ?? "";
  const commentDirty = comment !== null && comment.trim() !== (row.financeIncidentComments ?? "");
  const hasOperational = Boolean(row.incident || row.incidentType || row.comments);

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={base}
        backLabel="Volver a finanzas"
        icon={CircleDollarSign}
        title={row.eco || "Embarque"}
        subtitle={[row.origin, row.destination].filter(Boolean).join(" → ") || undefined}
        chips={
          <>
            <Badge variant="outline" className={`shrink-0 border-0 px-3 py-1 text-xs font-bold whitespace-nowrap ${status.badgeClass}`}>{status.label}</Badge>
            {row.evidenceReceivedOn ? <ProfileChip tone="green">Evidencias recibidas</ProfileChip> : <ProfileChip tone="amber">Evidencias pendientes</ProfileChip>}
            {row.financeIncident === "si" && <ProfileChip tone="red">Incidencia financiera</ProfileChip>}
          </>
        }
        facts={
          row.client || row.legalName || row.product ? (
            <>
              {row.client && <ProfileQuickFact icon={Building2}>{row.client}</ProfileQuickFact>}
              {row.legalName && <ProfileQuickFact icon={Truck}>{row.legalName}</ProfileQuickFact>}
              {row.product && <ProfileQuickFact icon={Package}>{row.product}</ProfileQuickFact>}
            </>
          ) : undefined
        }
      />
      <p className="text-muted-foreground text-[10px] font-semibold tracking-wide sm:text-xs">Las tarifas y los datos se editan en la tabla de embarques.</p>

      <ProfileStats>
        <ProfileStat label="Venta" value={<span className="text-2xl">{money(row.sale) ?? "—"}</span>} hint={row.sale != null ? "Total al cliente" : "Sin tarifa de venta"} />
        <ProfileStat label="Compra" value={<span className="text-2xl">{money(row.cost) ?? "—"}</span>} hint={row.cost != null ? "Total al transportista" : "Sin tarifa de compra"} />
        {panel === "admin" && (
          <ProfileStat
            label="Utilidad"
            value={<span className={profit != null && profit < 0 ? "text-destructive text-2xl" : "text-2xl"}>{profit != null ? `${profit < 0 ? "-" : ""}$${formatMxn(Math.abs(profit))}` : "—"}</span>}
            hint={margin != null ? `${margin} % de la venta` : "Faltan tarifas para calcularla"}
          />
        )}
        <ProfileStat label="Entrega" value={<span className="text-2xl">{row.deliveryDate ? shortDate(row.deliveryDate) : "—"}</span>} hint={row.pickupDate ? `Recolección: ${shortDate(row.pickupDate)}` : undefined} />
      </ProfileStats>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-muted-foreground text-sm font-semibold uppercase tracking-wider">Embarque</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-8 px-4 pb-4 lg:grid-cols-2">
          <div>
            <InfoRow label="ECO" value={row.eco} />
            <InfoRow label="Origen" value={row.origin} />
            <InfoRow label="Destino" value={row.destination} />
            <InfoRow label="Producto" value={row.product} />
          </div>
          <div>
            <InfoRow label="Recolección" value={fmtDate(row.pickupDate)} />
            <InfoRow label="Entrega" value={fmtDate(row.deliveryDate)} />
            <InfoRow label="Referencia" value={row.reference} />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-sm font-semibold uppercase tracking-wider">Cliente</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <InfoRow label="Cliente" value={row.client} />
            <TariffRows label="Tarifa de venta" base={row.baseSale} total={row.sale} extras={extras.map((x) => ({ concept: x.concept, amount: x.sale }))} />
            <InfoRow label="Dirección de carga" value={row.originAddress} />
            <InfoRow label="Dirección de entrega" value={row.destinationAddress} />
            <InvoiceAction shipmentId={row.id} panel={panel} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-sm font-semibold uppercase tracking-wider">Proveedor</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <InfoRow label="Transportista" value={row.legalName} />
            <TariffRows label="Tarifa de compra" base={row.baseCost} total={row.cost} extras={extras.map((x) => ({ concept: x.concept, amount: x.cost }))} />
            {pay && (
              <>
                <InfoRow label="IVA flete 12 % (16 % − 4 % de retención)" value={money(pay.ivaFreightNet)} />
                {pay.extras > 0 && <InfoRow label="IVA adicionales 16 %" value={money(pay.ivaExtras)} />}
                <InfoRow label="Total a pagar con IVA" value={<b>{money(pay.total)}</b>} />
              </>
            )}
            <InfoRow label="Operador" value={row.operatorName} />
            <InfoRow label="Celular" value={formatPhone(row.phone)} />
            <InfoRow label="Tracto" value={row.truck} />
            <InfoRow label="Caja" value={row.trailer} />
            <InfoRow label="Unidad" value={unitLabel} />
            <div className="flex flex-wrap items-start gap-2 pt-4">
              <PurchaseOrderButton row={row} unitLabel={unitLabel} />
              <PaymentAction shipmentId={row.id} panel={panel} />
            </div>

            {/* Incidente: lo registra Finanzas; con "Sí" se abren los comentarios. */}
            <div className="mt-5 border-t pt-4">
              <p className="text-xs font-bold uppercase tracking-wide">Incidente</p>
              <p className="text-muted-foreground mb-2 text-xs">Lo registra Finanzas. No cuenta en la calificación del transportista.</p>
              {canMarkEvidence ? (
                <>
                  <InfoRow
                    label="Incidente"
                    value={
                      <AppSelect
                        value={row.financeIncident ?? ""}
                        onValueChange={(v) => saveIncident(v, row.financeIncidentTypes ?? [])}
                        options={INCIDENT_YES_NO_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                        disabled={busy}
                        className="w-32"
                      />
                    }
                  />
                  {row.financeIncident === "si" && (
                    <>
                      <div className="py-2">
                        <p className="text-muted-foreground mb-2 text-xs">Tipos de incidencia (puedes marcar varios):</p>
                        <div className="flex flex-wrap gap-2">
                          {financeTypes.map((t) => {
                            const on = (row.financeIncidentTypes ?? []).includes(t.value);
                            return (
                              <button
                                key={t.value}
                                type="button"
                                aria-pressed={on}
                                disabled={busy}
                                onClick={() => {
                                  const cur = row.financeIncidentTypes ?? [];
                                  saveIncident("si", on ? cur.filter((v) => v !== t.value) : [...cur, t.value]);
                                }}
                                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                                  on ? `border-transparent ${incidentBadgeClass(t.color)}` : "text-muted-foreground hover:bg-muted"
                                }`}
                              >
                                {on && <Check className="size-3.5" aria-hidden />}
                                {t.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="space-y-2 py-2">
                        <label htmlFor="finance-incident-comments" className="text-muted-foreground block text-xs">Comentarios</label>
                        <Textarea id="finance-incident-comments" rows={3} maxLength={2000} value={commentText} onChange={(e) => setComment(e.target.value)} disabled={busy} />
                        <p className="text-muted-foreground text-xs">Qué pasó y cómo se resolvió.</p>
                        <Button size="sm" onClick={() => saveIncident("si", row.financeIncidentTypes ?? [], commentText)} disabled={busy || !commentDirty}>
                          {busy && <Loader2 className="size-4 animate-spin" />}
                          Guardar comentarios
                        </Button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  <InfoRow label="Incidente" value={row.financeIncident ? formatIncidentYesNo(row.financeIncident) : null} />
                  {row.financeIncident === "si" && (
                    <>
                      <InfoRow
                        label="Tipos de incidencia"
                        value={
                          row.financeIncidentTypes?.length ? (
                            <span className="flex flex-wrap justify-end gap-1">
                              {row.financeIncidentTypes.map((v) => (
                                <IncidentTypeBadge key={v} value={v} types={financeTypes} />
                              ))}
                            </span>
                          ) : null
                        }
                      />
                      <InfoRow label="Comentarios" value={row.financeIncidentComments} />
                    </>
                  )}
                </>
              )}
            </div>

            {/* Evidencias de entrega */}
            <div className={`mt-4 flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${row.evidenceReceivedOn ? "border-green-300" : ""}`}>
              <div className="flex items-center gap-3">
                {row.evidenceReceivedOn ? <CheckCircle2 className="size-5 shrink-0 text-green-600" /> : <Circle className="text-muted-foreground size-5 shrink-0" />}
                <div>
                  <p className="text-sm font-semibold">{row.evidenceReceivedOn ? "Evidencias recibidas" : "Evidencias pendientes"}</p>
                  <p className="text-muted-foreground text-xs">
                    {row.evidenceReceivedOn ? `Se marcaron el ${fmtDate(row.evidenceReceivedOn)}.` : "Remisión o carta porte firmada y sellada de la entrega."}
                  </p>
                </div>
              </div>
              {canMarkEvidence && (
                <Button variant={row.evidenceReceivedOn ? "outline" : "default"} onClick={toggleEvidence} disabled={busy} className="shrink-0">
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  {row.evidenceReceivedOn ? "Quitar marca" : "Marcar como recibidas"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {hasOperational && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-sm font-semibold uppercase tracking-wider">Incidencia operativa</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-muted-foreground mb-2 text-xs">Se captura en Embarques y cuenta en la calificación del transportista.</p>
            <InfoRow label="Incidencia" value={row.incident ? formatIncidentYesNo(row.incident) : null} />
            <InfoRow label="Tipos de incidencia" value={shipmentIncidentTypes(row).length > 0 ? <IncidentTypeBadges values={shipmentIncidentTypes(row)} types={incidentTypes} /> : null} />
            <InfoRow label="Comentarios" value={row.comments} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

interface ShipmentInvoicing {
  blocked: string | null;
  receivable: { reason: string | null };
  payable: { reason: string | null };
  /** Cuándo se pagaría si se programa hoy ("YYYY-MM-DD") y los días de pago del transportista. */
  payableDueDate: string;
  paymentDays: number;
  documents: { id: string; kind: "receivable" | "payable"; dueDate: string }[];
}

/** "Programar a pago": crea la cuenta por pagar al transportista con su fecha de pago. */
function PaymentAction({ shipmentId, panel }: { shipmentId: string; panel: "admin" | "collaborator" }) {
  const perms = useBillingPerms(panel);
  const [data, setData] = useState<ShipmentInvoicing | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!perms.canView) return;
    fetch(`/api/billing/shipments/${shipmentId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: ShipmentInvoicing | null) => setData(d))
      .catch(() => setData(null));
  }, [perms.canView, shipmentId]);

  if (!perms.isLoaded || !perms.canView || !data) return null;
  const payables = `/${panel}/dashboard/billing/${KIND_SLUG.payable}`;
  const existing = data.documents.find((d) => d.kind === "payable");
  const reason = data.blocked ? "Se programa a pago cuando el embarque ya se entregó." : data.payable.reason;

  async function schedule() {
    setBusy(true);
    try {
      const res = await fetch(`/api/billing/shipments/${shipmentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kinds: ["payable"] }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; documents?: { id: string }[] };
      if (!res.ok || !d.documents?.[0]) throw new Error(d.error ?? "No se pudo programar el pago.");
      const fresh = (await fetch(`/api/billing/shipments/${shipmentId}`).then((r) => (r.ok ? r.json() : null))) as ShipmentInvoicing | null;
      if (fresh) setData(fresh);
      toast.success("Programado a pago: ya está en cuentas por pagar.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo programar el pago.");
    } finally {
      setBusy(false);
    }
  }

  if (existing) {
    return (
      <div className="w-full pt-2">
        <InfoRow label="Fecha de pago" value={<b>{fmtDate(existing.dueDate)}</b>} />
        <div className="pt-3">
          <Button variant="outline" asChild>
            <Link href={`${payables}/${existing.id}`}>
              <CalendarClock className="size-4" />
              Ver en cuentas por pagar
            </Link>
          </Button>
        </div>
      </div>
    );
  }
  if (!perms.canCreate) return null;
  return (
    <div>
      <Button onClick={schedule} disabled={busy || Boolean(reason)}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <CalendarClock className="size-4" />}
        Programar a pago
      </Button>
      <p className="text-muted-foreground mt-2 text-xs">
        {reason ?? `Fecha de pago: ${fmtDate(data.payableDueDate)} (${data.paymentDays} días de pago del transportista).`}
      </p>
    </div>
  );
}

/** "Convertir a factura": arma el borrador de la factura al cliente con las tarifas del embarque. */
function InvoiceAction({ shipmentId, panel }: { shipmentId: string; panel: "admin" | "collaborator" }) {
  const perms = useBillingPerms(panel);
  const router = useRouter();
  const [data, setData] = useState<ShipmentInvoicing | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!perms.canView) return;
    fetch(`/api/billing/shipments/${shipmentId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: ShipmentInvoicing | null) => setData(d))
      .catch(() => setData(null));
  }, [perms.canView, shipmentId]);

  if (!perms.isLoaded || !perms.canView || !data) return null;
  const invoices = `/${panel}/dashboard/billing/${KIND_SLUG.receivable}`;
  const existing = data.documents.find((d) => d.kind === "receivable");
  const reason = data.blocked ?? data.receivable.reason;

  async function convert() {
    setBusy(true);
    try {
      const res = await fetch(`/api/billing/shipments/${shipmentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kinds: ["receivable"] }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; documents?: { id: string }[] };
      if (!res.ok || !d.documents?.[0]) throw new Error(d.error ?? "No se pudo crear la factura.");
      toast.success("Factura en borrador creada.");
      router.push(`${invoices}/${d.documents[0].id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo crear la factura.");
      setBusy(false);
    }
  }

  return (
    <div className="pt-4">
      {existing ? (
        <Button variant="outline" asChild>
          <Link href={`${invoices}/${existing.id}`}>
            <Receipt className="size-4" />
            Ver factura
          </Link>
        </Button>
      ) : perms.canCreate ? (
        <>
          <Button onClick={convert} disabled={busy || Boolean(reason)}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Receipt className="size-4" />}
            Convertir a factura
          </Button>
          {reason && <p className="text-muted-foreground mt-2 text-xs">{reason}</p>}
        </>
      ) : null}
    </div>
  );
}

/** Arma el PDF de la orden de compra; null (con aviso) si faltan datos. */
async function buildPurchaseOrder(row: FinanceShipmentDetail, unitLabel: string | null): Promise<Blob | null> {
  const baseCost = row.baseCost ?? row.cost;
  if (!row.legalName?.trim() || baseCost == null) {
    toast.error("Para la orden de compra faltan el transportista o la tarifa de compra.");
    return null;
  }
  const data: PurchaseOrderData = {
    eco: row.eco ?? "",
    legalName: row.legalName,
    client: row.client ?? "",
    product: row.product ?? "",
    unit: unitLabel ?? "",
    pickupDate: row.pickupDate ?? "",
    deliveryDate: row.deliveryDate ?? "",
    origin: row.origin ?? "",
    destination: row.destination ?? "",
    originAddress: row.originAddress ?? "",
    destinationAddress: row.destinationAddress ?? "",
    operatorName: row.operatorName ?? "",
    truck: row.truck ?? "",
    trailer: row.trailer ?? "",
    baseCost,
    extras: (row.extraCosts ?? []).filter((x) => x.cost).map((x) => ({ concept: x.concept, amount: x.cost! })),
  };
  const [{ pdf }, { PurchaseOrderPdf }] = await Promise.all([import("@react-pdf/renderer"), import("./purchase-order-pdf")]);
  return pdf(<PurchaseOrderPdf data={data} logoUrl={`${window.location.origin}/images/logo/jtp-logistics.png`} />).toBlob();
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Orden de compra para el transportista: descargarla en PDF o mandársela por correo. */
function PurchaseOrderButton({ row, unitLabel }: { row: FinanceShipmentDetail; unitLabel: string | null }) {
  const [busy, setBusy] = useState<"pdf" | "mail" | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ to: string; fellBack: boolean; replyTo: string } | null>(null);

  async function generate() {
    setBusy("pdf");
    try {
      const blob = await buildPurchaseOrder(row, unitLabel);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `orden-de-compra${row.eco ? `-${row.eco.replace(/[^\w-]+/g, "")}` : ""}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar la orden de compra.");
    } finally {
      setBusy(null);
    }
  }

  /** Arma el PDF y propone el correo del transportista antes de abrir el diálogo. */
  async function openMail() {
    setBusy("mail");
    setError(null);
    setSent(null);
    try {
      const blob = await buildPurchaseOrder(row, unitLabel);
      if (!blob) return;
      const suggested = (await fetch(`/api/finances/${row.id}/purchase-order`).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { to?: string | null } | null;
      setTo(suggested?.to ?? "");
      setPdfBase64(await blobToBase64(blob));
    } catch (e) {
      console.error(e);
      toast.error("No se pudo preparar la orden de compra.");
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!pdfBase64) return;
    if (!to.trim()) {
      setError("Escribe el correo del transportista.");
      return;
    }
    setError(null);
    setSending(true);
    try {
      const res = await fetch(`/api/finances/${row.id}/purchase-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: to.trim(), message: message.trim(), pdfBase64 }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; to?: string; fellBack?: boolean; replyTo?: string };
      if (!res.ok) {
        setError(d.error ?? "No se pudo enviar la orden de compra.");
        return;
      }
      setSent({ to: d.to ?? to.trim(), fellBack: Boolean(d.fellBack), replyTo: d.replyTo ?? "" });
      setMessage("");
    } catch {
      setError("No se pudo enviar la orden de compra.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={generate} disabled={busy !== null}>
        {busy === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
        Generar orden de compra
      </Button>
      <Button variant="outline" onClick={openMail} disabled={busy !== null}>
        {busy === "mail" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        Enviar orden por correo
      </Button>

      <Dialog open={pdfBase64 !== null} onOpenChange={(open) => !open && setPdfBase64(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Enviar orden de compra{row.eco ? ` · ${row.eco}` : ""}</DialogTitle>
            <DialogDescription>Se manda al transportista con el PDF adjunto. Las respuestas te llegan a ti.</DialogDescription>
          </DialogHeader>
          {sent ? (
            <div className="space-y-2 text-sm">
              <p className="font-medium">
                Orden enviada a <span className="text-email">{sent.to}</span>.
              </p>
              {sent.fellBack && (
                <p className="text-muted-foreground text-xs">
                  Salió desde el correo de la plataforma; las respuestas llegan a <span className="text-email">{sent.replyTo}</span>.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="po-email-to">Correo del transportista</Label>
                <Input id="po-email-to" type="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} className="text-email" />
                <p className="text-muted-foreground text-xs">Se propone el correo con el que está dado de alta; puedes cambiarlo.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-email-message">Mensaje</Label>
                <Textarea id="po-email-message" rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
                <p className="text-muted-foreground text-xs">Opcional. Va en el correo, antes de tu firma.</p>
              </div>
              {error && <p className="text-destructive text-sm">{error}</p>}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setPdfBase64(null)}>
              {sent ? "Cerrar" : "Cancelar"}
            </Button>
            {!sent && (
              <Button type="button" onClick={send} disabled={sending}>
                {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                Enviar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
