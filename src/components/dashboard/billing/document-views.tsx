"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { HandCoins, Loader2, Pencil, Receipt, Trash2, Ban, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormSkeleton, ResourceDetailSkeleton } from "@/components/ui/skeletons";
import { ProfileField, ProfileHero, ProfileSection, ProfileStat, ProfileStats } from "@/components/dashboard/profile/profile-ui";
import { ResourceNewPage } from "@/components/dashboard/resources/resource-new-page";
import { ResourceEditHeader } from "@/components/dashboard/resources/resource-edit-header";
import { useResourceCreate } from "@/hooks/use-resource-create";
import { useResourceEdit } from "@/hooks/use-resource-edit";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BILLING_KIND_LABELS, SAT_PAYMENT_FORMS, type BillingKind } from "@/lib/billing";
import { DocumentForm, documentToForm, emptyDocumentForm } from "./document-form";
import { PaymentDialog } from "./payment-dialog";
import { CartaPorteCard } from "./carta-porte-card";
import { AttachmentsCard } from "./attachments-card";
import { CreditNotesCard } from "./credit-notes-card";
import { StatusBadge, folioLabel, money, shortDay, useBankAccounts, type BillingDocument } from "./billing-shared";

const FORM_LABEL = Object.fromEntries(SAT_PAYMENT_FORMS.map((f) => [f.value, f.label]));

export function NewDocumentView({ kind, basePath }: { kind: BillingKind; basePath: string }) {
  const { error, isSubmitting, handleSubmit } = useResourceCreate({ endpoint: "/api/billing/documents", redirectHref: basePath });
  const labels = BILLING_KIND_LABELS[kind];
  return (
    <ResourceNewPage
      title={`Nueva ${labels.singular.toLowerCase()}`}
      description={kind === "receivable" ? "Factura emitida a un cliente." : "Factura recibida de un transportista o proveedor."}
      backHref={basePath}
      backLabel={`Volver a ${labels.plural.toLowerCase()}`}
      error={error}
    >
      <DocumentForm kind={kind} initialValues={emptyDocumentForm(kind)} submitLabel="Guardar factura" cancelHref={basePath} onSubmit={handleSubmit} isSubmitting={isSubmitting} />
    </ResourceNewPage>
  );
}

export function EditDocumentView({ kind, basePath, canDelete }: { kind: BillingKind; basePath: string; canDelete: boolean }) {
  const { id } = useParams<{ id: string }>();
  const { data, isLoaded, error, isSubmitting, handleSubmit, handleDelete } = useResourceEdit<BillingDocument>({
    endpoint: "/api/billing/documents",
    redirectHref: `${basePath}/${id}`,
    deleteRedirectHref: basePath,
  });
  if (!isLoaded) return <FormSkeleton />;
  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <ResourceEditHeader
        title={data ? (data.draft ? "Borrador" : `Factura ${folioLabel(data)}`) : "Factura"}
        description={data?.partyName ?? ""}
        backHref={`${basePath}/${id}`}
        backLabel="Volver a la factura"
        deleteTitle="¿Eliminar esta factura?"
        deleteDescription="Solo se puede si no tiene pagos. Para dejar constancia, mejor cancélala."
        onDelete={handleDelete}
        showDelete={canDelete && (data?.payments.length ?? 0) === 0}
      />
      {error && <p className="text-destructive text-sm">{error}</p>}
      {data && (
        <DocumentForm
          kind={kind}
          initialValues={documentToForm(data)}
          lockedAmounts={data.fromXml ? data : undefined}
          submitLabel="Guardar cambios"
          cancelHref={`${basePath}/${id}`}
          onSubmit={handleSubmit}
          isSubmitting={isSubmitting}
        />
      )}
    </div>
  );
}

export function DocumentDetailView({
  basePath,
  canUpdate,
  canDelete,
}: {
  basePath: string;
  canUpdate: boolean;
  canDelete: boolean;
}) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [doc, setDoc] = useState<BillingDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [removing, setRemoving] = useState<BillingDocument["payments"][number] | null>(null);
  const [busy, setBusy] = useState(false);
  const accounts = useBankAccounts();

  const load = useCallback(() => {
    fetch(`/api/billing/documents/${id}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? "Esta factura ya no existe." : "No se pudo cargar la factura.");
        return r.json();
      })
      .then((d: BillingDocument) => setDoc(d))
      .catch((e: Error) => setError(e.message));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(body: Record<string, unknown>, ok: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/billing/documents/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo guardar.");
      toast.success(ok);
      setCancelling(false);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  async function removePayment(paymentId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/billing/payments/${paymentId}`, { method: "DELETE" });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo borrar.");
      const d = (await res.json().catch(() => ({}))) as { removed?: number };
      toast.success(d.removed && d.removed > 1 ? `Transferencia borrada: ${d.removed} pagos y su movimiento de banco.` : "Pago borrado y su movimiento de banco también.");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo borrar.");
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  if (error) return <p className="text-destructive py-6 text-sm">{error}</p>;
  if (!doc) return <ResourceDetailSkeleton />;
  const labels = BILLING_KIND_LABELS[doc.kind];
  const cancelled = doc.status === "cancelada";
  // El panel de soporte de TI no tiene embarques: ahí el ECO va sin liga.
  const shipmentsHref = basePath.startsWith("/admin")
    ? "/admin/dashboard/shipments"
    : basePath.startsWith("/collaborator")
      ? "/collaborator/dashboard/shipments"
      : null;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={basePath}
        icon={Receipt}
        title={doc.draft ? (doc.kind === "payable" ? "Pago programado" : "Borrador") : `Factura ${folioLabel(doc)}`}
        subtitle={doc.partyName}
        chips={<StatusBadge status={doc.status} label={doc.kind === "payable" && doc.status === "borrador" ? "Programada" : undefined} />}
        actions={
          canUpdate ? (
            <>
            {!cancelled && doc.balance > 0 && (
              <Button onClick={() => setPaying(true)}>
                <HandCoins className="size-4" />
                Registrar {labels.payment.toLowerCase()}
              </Button>
            )}
            {cancelled ? (
              <Button variant="outline" disabled={busy} onClick={() => patch({ reactivate: true }, "Factura reactivada.")}>
                <RotateCcw className="size-4" />
                Reactivar
              </Button>
            ) : (
              doc.payments.length === 0 && doc.creditNotes.length === 0 && (
                <Button variant="outline" onClick={() => { setReason(""); setCancelling(true); }}>
                  <Ban className="size-4" />
                  Cancelar factura
                </Button>
              )
            )}
            <Button variant={doc.draft ? "default" : "outline"} asChild>
              <Link href={`${basePath}/${doc.id}/edit`}>
                <Pencil className="size-4" />
                {doc.draft ? (doc.kind === "receivable" ? "Registrar factura emitida" : "Registrar factura recibida") : "Editar"}
              </Link>
            </Button>
            </>
          ) : undefined
        }
      />

      {doc.draft && !cancelled && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm">
          <p className="font-medium">Todavía no es factura</p>
          <p className="text-muted-foreground">
            {doc.kind === "receivable"
              ? "Se armó desde el embarque. Emite la factura y registra aquí su folio: hasta entonces no cuenta en el saldo por cobrar."
              : "Se armó desde el embarque. Cuando el transportista mande su factura, registra aquí su folio: hasta entonces no cuenta en el saldo por pagar."}
          </p>
        </div>
      )}

      <ProfileStats>
        <ProfileStat label="Total" value={<span className="text-2xl">{money(doc.total, doc.currency)}</span>} hint={`Subtotal ${money(doc.subtotal, doc.currency)}`} />
        <ProfileStat
          label={doc.kind === "receivable" ? "Cobrado" : "Pagado"}
          value={<span className="text-2xl">{doc.draft ? "—" : money(doc.paid, doc.currency)}</span>}
          hint={doc.draft ? "Aún es borrador" : doc.payments.length === 1 ? "1 movimiento" : `${doc.payments.length} movimientos`}
        />
        <ProfileStat
          label="Saldo"
          value={<span className="text-2xl">{doc.draft ? "—" : money(doc.balance, doc.currency)}</span>}
          hint={doc.draft ? "No cuenta hasta registrarla" : doc.balance > 0 ? (doc.kind === "receivable" ? "Por cobrar" : "Por pagar") : "Liquidada"}
        />
        <ProfileStat label="Vence" value={<span className="text-2xl">{shortDay(doc.dueDate) || "—"}</span>} hint={`Emitida el ${shortDay(doc.issueDate)}`} />
      </ProfileStats>

      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <ProfileSection title="Datos de la factura">
          <div className="grid gap-4 sm:grid-cols-2">
            <ProfileField label={labels.party} value={doc.partyName} />
            <ProfileField label="RFC" value={doc.partyRfc} copy={doc.partyRfc} />
            <ProfileField label="Folio fiscal (UUID)" value={doc.uuid} copy={doc.uuid} />
            <ProfileField label="Fecha" value={shortDay(doc.issueDate)} />
            <ProfileField label="Vence" value={shortDay(doc.dueDate)} />
            <ProfileField label="Método de pago" value={doc.paymentMethod === "PUE" ? "PUE · Una sola exhibición" : "PPD · Parcialidades o diferido"} />
            {doc.lines.length > 1 ? (
              <div className="sm:col-span-2">
                <p className="text-muted-foreground mb-1.5 text-xs">Conceptos</p>
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full min-w-max text-sm md:min-w-0">
                    <thead>
                      <tr className="bg-muted/40 border-b">
                        <th className="px-3 py-2 text-left font-medium">Concepto</th>
                        <th className="px-3 py-2 text-right font-medium">Importe</th>
                        <th className="px-3 py-2 text-right font-medium">IVA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doc.lines.map((l, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="px-3 py-2">{l.concept || "—"}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(l.amount, doc.currency)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{Math.round(l.ivaRate * 100)} %</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <ProfileField label="Concepto" value={doc.concept} />
            )}
            <ProfileField label="Referencia" value={doc.reference} />
            {doc.shipmentId && (
              <ProfileField
                label="Embarque"
                value={
                  shipmentsHref ? (
                    <Link href={`${shipmentsHref}/${doc.shipmentId}`} className="text-primary hover:underline">
                      {doc.shipmentEco ? `ECO ${doc.shipmentEco}` : "Ver embarque"}
                    </Link>
                  ) : (
                    doc.shipmentEco ? `ECO ${doc.shipmentEco}` : "Sí"
                  )
                }
              />
            )}
            <ProfileField
              label="Origen"
              value={doc.source === "alegra" ? "Capturada desde Alegra" : doc.source === "shipment" ? "Armada desde el embarque" : "Capturada en la plataforma"}
            />
            {cancelled && <ProfileField label="Motivo de cancelación" value={doc.cancelReason} />}
            {doc.notes && <ProfileField label="Notas" value={doc.notes} />}
          </div>
        </ProfileSection>

        <ProfileSection title="Importes">
            <ProfileField label="Subtotal" value={money(doc.subtotal, doc.currency)} />
            <ProfileField label={new Set(doc.lines.map((l) => l.ivaRate)).size > 1 ? "IVA" : `IVA ${Math.round(doc.ivaRate * 100)} %`} value={money(doc.iva, doc.currency)} />
            {doc.ivaWithheld > 0 && <ProfileField label="Retención de IVA" value={`-${money(doc.ivaWithheld, doc.currency)}`} />}
            {doc.isrWithheld > 0 && <ProfileField label="Retención de ISR" value={`-${money(doc.isrWithheld, doc.currency)}`} />}
            <ProfileField label="Total" value={<b>{money(doc.total, doc.currency)}</b>} />
            {doc.currency === "USD" && <ProfileField label="Tipo de cambio" value={`${doc.exchangeRate} pesos por dólar`} />}
            {!doc.draft && (
              <>
                <ProfileField label={doc.kind === "receivable" ? "Cobrado" : "Pagado"} value={money(doc.paid, doc.currency)} />
                {doc.credited > 0 && <ProfileField label="Notas de crédito" value={`-${money(doc.credited, doc.currency)}`} />}
                <ProfileField label="Saldo" value={money(doc.balance, doc.currency)} />
              </>
            )}
        </ProfileSection>
      </div>

      <CreditNotesCard doc={doc} canUpdate={canUpdate} canDelete={canDelete} onChanged={load} />

      <AttachmentsCard doc={doc} canUpdate={canUpdate && !cancelled} onChanged={load} />

      {doc.cartaPorte && (
        <CartaPorteCard documentId={doc.id} data={doc.cartaPorte} canRefresh={canUpdate && doc.draft && !cancelled} onRefreshed={load} />
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{doc.kind === "receivable" ? "Cobros" : "Pagos"}</CardTitle>
        </CardHeader>
        <CardContent>
          {doc.payments.length === 0 ? (
            <p className="text-muted-foreground text-sm">Todavía no hay {doc.kind === "receivable" ? "cobros" : "pagos"} registrados.</p>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-max text-sm md:min-w-0">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 pr-4 text-left font-medium">Fecha</th>
                    <th className="py-2 pr-4 text-right font-medium">Monto</th>
                    <th className="py-2 pr-4 text-left font-medium">Cuenta</th>
                    <th className="py-2 pr-4 text-left font-medium">Forma</th>
                    <th className="py-2 pr-4 text-left font-medium">Referencia</th>
                    {canDelete && <th className="w-10" />}
                  </tr>
                </thead>
                <tbody>
                  {doc.payments.map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">{shortDay(p.paidOn)}</td>
                      <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                        {money(p.amount, doc.currency)}
                        {p.bankAccountCurrency !== doc.currency && (
                          <span className="text-muted-foreground block text-xs">{money(p.bankAmount, p.bankAccountCurrency)} a {p.exchangeRate}</span>
                        )}
                      </td>
                      <td className="py-2 pr-4">{p.bankAccountName}</td>
                      <td className="text-muted-foreground py-2 pr-4">{p.paymentForm ? FORM_LABEL[p.paymentForm] ?? p.paymentForm : "—"}</td>
                      <td className="text-muted-foreground py-2 pr-4">
                        {p.reference ?? "—"}
                        {p.batch && (
                          <span className="block text-xs">
                            Transferencia de {money(p.batch.bankAmount, p.bankAccountCurrency)} que pagó {p.batch.count} facturas
                          </span>
                        )}
                      </td>
                      {canDelete && (
                        <td className="py-2">
                          <Button variant="ghost" size="icon" className="size-7" aria-label="Borrar pago" onClick={() => setRemoving(p)}>
                            <Trash2 className="text-destructive size-3.5" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <PaymentDialog
        doc={paying ? doc : null}
        accounts={accounts ?? []}
        onClose={() => setPaying(false)}
        onSaved={() => {
          setPaying(false);
          load();
          router.refresh();
        }}
      />

      <Dialog open={cancelling} onOpenChange={(o) => !o && setCancelling(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancelar factura {folioLabel(doc)}</DialogTitle>
            <DialogDescription>Queda en la lista como cancelada y deja de contar en el saldo. Se puede reactivar.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Por qué se cancela</Label>
            <Textarea id="cancel-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
            <p className="text-muted-foreground text-xs">Error en el RFC, se sustituyó por otra factura, el cliente no aceptó…</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelling(false)}>Volver</Button>
            <Button onClick={() => patch({ cancel: true, cancelReason: reason.trim() }, "Factura cancelada.")} disabled={busy || reason.trim().length < 3}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              Cancelar factura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{removing?.batch ? "¿Borrar la transferencia completa?" : "¿Borrar este pago?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.batch
                ? `Este pago fue parte de una transferencia que pagó ${removing.batch.count} facturas. Se borra la transferencia completa: el pago de cada factura y su movimiento en el banco.`
                : "Se quita de la factura y también su movimiento en el banco."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing && removePayment(removing.id)}>Borrar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
