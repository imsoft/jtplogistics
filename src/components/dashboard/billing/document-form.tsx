"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileText, FileUp, Loader2, Paperclip, Plus, X } from "lucide-react";
import Image from "next/image";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ActionBar } from "@/components/ui/form-actions";
import { FormSection, RequiredText } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AppSelect } from "@/components/ui/app-select";
import { formatMxn, formatMxnLive, parseMxn } from "@/lib/utils";
import { BILLING_KIND_LABELS, IVA_WITHHOLDING_OPTIONS, r2, type BillingKind } from "@/lib/billing";
import { BILLING_LINES_MAX, linesTotals, type BillingLine } from "@/lib/billing-lines";
import { money, todayKey, uploadAttachment, type BillingAttachmentRow, type BillingDocument, type UploadedAttachment } from "./billing-shared";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/confirm-provider";

export interface DocumentFormData {
  /** Borrador armado desde un embarque: el folio llega al emitir la factura. */
  draft: boolean;
  fromAlegra: boolean;
  partyName: string;
  partyRfc: string;
  clientId: string;
  series: string;
  folio: string;
  uuid: string;
  issueDate: string;
  dueDate: string;
  currency: "MXN" | "USD";
  exchangeRate: string;
  subtotal: string;
  ivaRate: string;
  withholdingRate: string;
  paymentMethod: "PUE" | "PPD";
  concept: string;
  /** Renglones de la factura: concepto, importe (texto con formato) y tasa de IVA. */
  lines: FormLine[];
  reference: string;
  notes: string;
}

export interface FormLine {
  concept: string;
  amount: string;
  ivaRate: string;
}

const emptyLine = (): FormLine => ({ concept: "", amount: "", ivaRate: "0.16" });
const rateKey = (rate: number) => (rate === 0.08 ? "0.08" : rate === 0 ? "0" : "0.16");

/** Los renglones con importe, ya como números (los incompletos no cuentan). */
function numericLines(lines: FormLine[]): BillingLine[] {
  return lines.flatMap((l) => {
    const amount = parseMxn(l.amount);
    return amount !== undefined && amount > 0 ? [{ concept: l.concept.trim(), amount: r2(amount), ivaRate: Number(l.ivaRate) }] : [];
  });
}

const IVA_OPTIONS = [
  { value: "0.16", label: "16 %" },
  { value: "0.08", label: "8 %" },
  { value: "0", label: "0 %" },
];

function addDays(key: string, days: number) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Campos "sobre el papel": borde punteado, sin sombra. */
const PAPER = "border-dashed bg-transparent shadow-none";
const SHEET_HEAD = "text-primary text-xs font-bold tracking-widest";

export function emptyDocumentForm(kind: BillingKind): DocumentFormData {
  const today = todayKey();
  return {
    draft: false,
    fromAlegra: true,
    partyName: "",
    partyRfc: "",
    clientId: "",
    series: "",
    folio: "",
    uuid: "",
    issueDate: today,
    dueDate: addDays(today, 30),
    currency: "MXN",
    exchangeRate: "",
    subtotal: "",
    ivaRate: "0.16",
    // Al cobrar, JTP factura con IVA normal sin retención; al pagarle a un
    // transportista, JTP retiene el 4 %.
    withholdingRate: kind === "payable" ? "0.04" : "0",
    paymentMethod: "PPD",
    concept: "",
    lines: [emptyLine()],
    reference: "",
    notes: "",
  };
}

export function documentToForm(d: BillingDocument): DocumentFormData {
  const withholdingRate = d.subtotal > 0 ? d.ivaWithheld / d.subtotal : 0;
  const closest = IVA_WITHHOLDING_OPTIONS.reduce((best, o) =>
    Math.abs(Number(o.value) - withholdingRate) < Math.abs(Number(best.value) - withholdingRate) ? o : best
  );
  return {
    draft: d.draft,
    fromAlegra: d.source === "alegra",
    partyName: d.partyName,
    partyRfc: d.partyRfc ?? "",
    clientId: d.clientId ?? "",
    series: d.series ?? "",
    folio: d.folio ?? "",
    uuid: d.uuid ?? "",
    issueDate: d.issueDate,
    dueDate: d.dueDate,
    currency: d.currency,
    exchangeRate: d.currency === "USD" ? String(d.exchangeRate) : "",
    subtotal: formatMxn(d.subtotal),
    ivaRate: String(d.ivaRate),
    withholdingRate: closest.value,
    paymentMethod: d.paymentMethod,
    concept: d.concept ?? "",
    // Las facturas de un solo concepto (las de antes) se muestran como un renglón.
    lines: d.lines?.length
      ? d.lines.map((l) => ({ concept: l.concept, amount: formatMxn(l.amount), ivaRate: rateKey(l.ivaRate) }))
      : [{ concept: d.concept ?? "", amount: formatMxn(d.subtotal), ivaRate: rateKey(d.ivaRate) }],
    reference: d.reference ?? "",
    notes: d.notes ?? "",
  };
}

/** Lo que viaja a la API. Los importes los vuelve a calcular el servidor. */
function toPayload(kind: BillingKind, f: DocumentFormData, attachmentIds: string[] = [], fromXml = false) {
  // Con XML los importes son los del CFDI: no se guardan renglones.
  const lines = fromXml ? [] : numericLines(f.lines);
  return {
    kind,
    attachmentIds,
    draft: f.draft,
    source: f.fromAlegra ? "alegra" : "manual",
    partyName: f.partyName.trim(),
    partyRfc: f.partyRfc.trim(),
    clientId: kind === "receivable" ? f.clientId || null : null,
    series: f.series.trim(),
    folio: f.folio.trim(),
    uuid: f.uuid.trim(),
    issueDate: f.issueDate,
    dueDate: f.dueDate,
    currency: f.currency,
    exchangeRate: f.currency === "USD" ? f.exchangeRate : "1",
    subtotal: f.subtotal,
    ivaRate: f.ivaRate,
    withholdingRate: f.withholdingRate,
    paymentMethod: f.paymentMethod,
    concept: fromXml ? (f.lines[0]?.concept ?? f.concept).trim() : f.concept.trim(),
    lines,
    reference: f.reference.trim(),
    notes: f.notes.trim(),
  };
}

export function DocumentForm({
  kind,
  initialValues,
  submitLabel,
  cancelHref,
  onSubmit,
  isSubmitting = false,
  lockedAmounts,
}: {
  kind: BillingKind;
  initialValues: DocumentFormData;
  /** Ya tiene su XML: folio, fecha e importes son los del CFDI y no se tocan. */
  lockedAmounts?: { subtotal: number; iva: number; ivaWithheld: number; isrWithheld: number; total: number };
  submitLabel: string;
  cancelHref: string;
  onSubmit: (data: ReturnType<typeof toPayload>) => void;
  isSubmitting?: boolean;
}) {
  const labels = BILLING_KIND_LABELS[kind];
  const [form, setForm] = useState(initialValues);
  const [error, setError] = useState<string | null>(null);
  const [parties, setParties] = useState<{ name: string; rfc: string | null; clientId: string | null; creditDays?: number | null }[]>([]);
  // Archivos subidos mientras se captura; se ligan a la factura al guardarla.
  const [files, setFiles] = useState<BillingAttachmentRow[]>([]);
  const confirm = useConfirm();
  const [xml, setXml] = useState<NonNullable<UploadedAttachment["fields"]> | null>(null);
  const [uploading, setUploading] = useState(false);
  const lockedByXml = Boolean(lockedAmounts);
  const fromXml = lockedByXml || xml !== null;

  useEffect(() => {
    fetch(`/api/billing/parties?kind=${kind}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setParties(Array.isArray(d) ? d : []))
      .catch(() => setParties([]));
  }, [kind]);

  const set = <K extends keyof DocumentFormData>(key: K) => (value: DocumentFormData[K]) => setForm((f) => ({ ...f, [key]: value }));

  // Los días de crédito del cliente elegido: con ellos se calcula el vencimiento.
  const partyDays = parties.find((p) => p.name.toLowerCase() === form.partyName.trim().toLowerCase())?.creditDays ?? null;

  function onPartyChange(name: string) {
    const match = parties.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
    setForm((f) => ({
      ...f,
      partyName: name,
      clientId: match?.clientId ?? "",
      partyRfc: match?.rfc && !f.partyRfc ? match.rfc : f.partyRfc,
      ...(match?.creditDays != null && { dueDate: addDays(f.issueDate, match.creditDays) }),
    }));
  }

  function onIssueDateChange(issueDate: string) {
    setForm((f) => ({ ...f, issueDate, ...(partyDays != null && issueDate && { dueDate: addDays(issueDate, partyDays) }) }));
  }

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(list)) {
        if (file.name.toLowerCase().endsWith(".xml") && (xml || files.some((f) => f.kind === "xml"))) {
          toast.error("Ya subiste un XML: quítalo primero si es otro.");
          continue;
        }
        const up = await uploadAttachment(file, kind);
        setFiles((prev) => [...prev, up.attachment]);
        if (up.fields && up.cfdi) applyXml(up.fields, up.cfdi);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir el archivo.");
    } finally {
      setUploading(false);
    }
  }

  /** Llena el formulario con el XML. Si el RFC está en el catálogo, se usa ese nombre. */
  function applyXml(f: NonNullable<UploadedAttachment["fields"]>, cfdi: NonNullable<UploadedAttachment["cfdi"]>) {
    const known = parties.find((p) => p.rfc && p.rfc.toUpperCase() === f.partyRfc);
    const withholding = f.subtotal > 0 ? f.ivaWithheld / f.subtotal : 0;
    const closest = IVA_WITHHOLDING_OPTIONS.reduce((best, o) =>
      Math.abs(Number(o.value) - withholding) < Math.abs(Number(best.value) - withholding) ? o : best
    );
    setXml(f);
    setForm((prev) => ({
      ...prev,
      partyName: known?.name ?? f.partyName,
      clientId: known?.clientId ?? "",
      partyRfc: f.partyRfc,
      series: f.series ?? "",
      folio: f.folio ?? "",
      uuid: f.uuid ?? "",
      issueDate: cfdi.issueDate,
      dueDate: addDays(cfdi.issueDate, known?.creditDays ?? 30),
      currency: f.currency,
      exchangeRate: f.currency === "USD" ? String(f.exchangeRate) : "",
      subtotal: formatMxn(f.subtotal),
      ivaRate: f.ivaRate === 0.08 ? "0.08" : f.ivaRate === 0 ? "0" : "0.16",
      withholdingRate: closest.value,
      paymentMethod: f.paymentMethod,
      concept: prev.concept || cfdi.concept || "",
      lines: [{ concept: prev.lines.map((l) => l.concept).filter(Boolean).join(" · ") || cfdi.concept || "", amount: formatMxn(f.subtotal), ivaRate: rateKey(f.ivaRate) }],
    }));
  }

  async function removeFile(id: string) {
    const removed = files.find((f) => f.id === id);
    if (
      !(await confirm({
        title: "¿Quitar el archivo?",
        description: `Se borra ${removed?.fileName ?? "el archivo"} del servidor y habrá que subirlo de nuevo si lo necesitas.`,
        confirmLabel: "Quitar",
        destructive: true,
      }))
    )
      return;
    await fetch(`/api/billing/attachments/${id}`, { method: "DELETE" }).catch(() => null);
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (removed?.kind === "xml") setXml(null);
  }

  const totals = useMemo(() => {
    const lines = numericLines(form.lines);
    return lines.length > 0 ? linesTotals(lines, Number(form.withholdingRate)) : null;
  }, [form.lines, form.withholdingRate]);

  const setLine = (index: number, patch: Partial<FormLine>) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) }));
  const addLine = () => setForm((f) => (f.lines.length >= BILLING_LINES_MAX ? f : { ...f, lines: [...f.lines, emptyLine()] }));
  const removeLine = (index: number) => setForm((f) => ({ ...f, lines: f.lines.length > 1 ? f.lines.filter((_, i) => i !== index) : [emptyLine()] }));
  // Con XML los importes son exactamente los del CFDI (incluida la retención de ISR).
  const shown = xml
    ? { subtotal: xml.subtotal, iva: xml.iva, ivaWithheld: xml.ivaWithheld, isrWithheld: xml.isrWithheld, total: xml.total }
    : (lockedAmounts ?? (totals && { ...totals, isrWithheld: 0 }));

  // Un borrador se puede guardar tal cual o registrarse ya como factura emitida.
  const startedAsDraft = initialValues.draft;

  function submit(asDraft: boolean) {
    if (!form.partyName.trim()) return setError(`Escribe el ${labels.party.toLowerCase()}.`);
    if (!asDraft && !form.folio.trim() && !xml) return setError("Escribe el folio de la factura.");
    if (!xml && !lockedByXml && (!totals || totals.subtotal <= 0)) return setError("Escribe al menos un concepto con su importe.");
    if (!xml && !lockedByXml && form.lines.some((l) => l.concept.trim() && !(Number(parseMxn(l.amount)) > 0))) return setError("Falta el importe de un concepto.");
    if (form.dueDate < form.issueDate) return setError("El vencimiento no puede ser antes de la fecha de la factura.");
    if (form.currency === "USD" && !(Number(form.exchangeRate) > 0)) return setError("Escribe el tipo de cambio.");
    setError(null);
    onSubmit(toPayload(kind, { ...form, draft: asDraft && !xml }, files.map((f) => f.id), fromXml));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submit(form.draft);
  }

  return (
    <form onSubmit={handleSubmit} className="min-w-0 space-y-4 sm:space-y-5">
      {startedAsDraft && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm">
          <p className="font-medium">Borrador</p>
          <p className="text-muted-foreground">
            {kind === "receivable"
              ? "Cuando emitas la factura, escribe su folio y su folio fiscal y presiona «Registrar factura emitida». Mientras sea borrador no cuenta en el saldo."
              : "Cuando el transportista mande su factura, escribe su folio y su folio fiscal y presiona «Registrar factura recibida». Mientras sea borrador no cuenta en el saldo."}
          </p>
        </div>
      )}
      {!lockedByXml && (
        <FormSection
          icon={FileUp}
          title="XML y PDF de la factura"
          description={`Sube el XML y la factura se llena sola: ${labels.party.toLowerCase()}, RFC, folio, folio fiscal e importes. El PDF queda guardado junto con ella.`}
          className="space-y-3"
        >
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" disabled={uploading} asChild>
                <label className="cursor-pointer">
                  {uploading ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
                  Subir XML o PDF
                  <input
                    type="file"
                    accept=".xml,.pdf,application/xml,text/xml,application/pdf"
                    multiple
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      void onFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </Button>
              {xml && <span className="text-sm text-green-700 dark:text-green-500">Datos tomados del XML.</span>}
            </div>
            {files.length > 0 && (
              <ul className="space-y-1 text-sm">
                {files.map((f) => (
                  <li key={f.id} className="flex items-center gap-2">
                    <FileText className="text-muted-foreground size-4 shrink-0" />
                    <span className="truncate">{f.fileName}</span>
                    <span className="text-muted-foreground text-xs uppercase">{f.kind}</span>
                    <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Quitar ${f.fileName}`} onClick={() => removeFile(f.id)}>
                      <X className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
        </FormSection>
      )}

      {/* La factura se llena sobre su propia hoja, como en Alegra. */}
      <div className="bg-card overflow-hidden rounded-xl border shadow-sm">
        <div className="space-y-6 p-4 sm:space-y-7 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="flex items-center gap-4">
              <Image src="/images/logo/jtp-logistics.png" alt="JTP Logistics" width={104} height={104} className="-my-5 -ml-3 size-26 shrink-0 object-contain" />
              <div className="text-sm">
                <p className="text-base font-bold">JTP Logistics</p>
                <p className="text-muted-foreground">{kind === "receivable" ? "Factura a cliente" : "Factura de proveedor"}</p>
              </div>
            </div>
            <div className="w-full sm:w-auto sm:text-right">
              <p className="text-primary text-2xl font-bold tracking-wide sm:text-3xl">Factura</p>
              <div className="mt-2 flex items-end gap-2 sm:justify-end">
                <div className="w-20 space-y-1">
                  <Label htmlFor="doc-series" className="text-muted-foreground text-xs">Serie</Label>
                  <Input id="doc-series" className={PAPER} value={form.series} onChange={(e) => set("series")(e.target.value)} disabled={fromXml} />
                </div>
                <div className="w-36 space-y-1">
                  <Label htmlFor="doc-folio" className="text-muted-foreground text-xs">
                    {!startedAsDraft && !fromXml ? <RequiredText>Folio</RequiredText> : "Folio"}
                  </Label>
                  <Input id="doc-folio" className={`${PAPER} text-base font-bold`} value={form.folio} onChange={(e) => set("folio")(e.target.value)} required={!startedAsDraft && !fromXml} disabled={fromXml} />
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 border-t pt-6 lg:grid-cols-2 lg:gap-8">
            <div className="space-y-3">
              <p className={SHEET_HEAD}>{kind === "receivable" ? "Facturar a" : "Proveedor"}</p>
              <div className="space-y-1">
                <Label htmlFor="doc-party" className="text-muted-foreground text-xs">
                  <RequiredText>{labels.party}</RequiredText>
                </Label>
                <Input id="doc-party" list="doc-parties" className={`${PAPER} text-base font-semibold`} value={form.partyName} onChange={(e) => onPartyChange(e.target.value)} required />
                <datalist id="doc-parties">
                  {parties.map((p) => (
                    <option key={p.name} value={p.name} />
                  ))}
                </datalist>
                <p className="text-muted-foreground text-xs">
                  {kind === "receivable"
                    ? "Elige un cliente del catálogo o escribe la razón social."
                    : "Elige un transportista o escribe la razón social del proveedor."}
                  {form.clientId && " Ligada al cliente del catálogo."}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="doc-rfc" className="text-muted-foreground text-xs">RFC</Label>
                  <Input id="doc-rfc" className={PAPER} value={form.partyRfc} onChange={(e) => set("partyRfc")(e.target.value)} disabled={fromXml} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="doc-ref" className="text-muted-foreground text-xs">Referencia</Label>
                  <Input id="doc-ref" className={PAPER} value={form.reference} onChange={(e) => set("reference")(e.target.value)} />
                  <p className="text-muted-foreground text-xs">ECO o embarques que cubre.</p>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="doc-uuid" className="text-muted-foreground text-xs">Folio fiscal (UUID)</Label>
                <Input id="doc-uuid" className={PAPER} value={form.uuid} onChange={(e) => set("uuid")(e.target.value)} disabled={fromXml} />
              </div>
            </div>

            <div className="space-y-3">
              <p className={SHEET_HEAD}>Fechas y pago</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="doc-issue" className="text-muted-foreground text-xs">
                    <RequiredText>Fecha de la factura</RequiredText>
                  </Label>
                  <DatePicker id="doc-issue" value={form.issueDate} onChange={(v) => onIssueDateChange(v)} required disabled={fromXml} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="doc-due" className="text-muted-foreground text-xs">
                    <RequiredText>Vence</RequiredText>
                  </Label>
                  <DatePicker id="doc-due" value={form.dueDate} onChange={(v) => set("dueDate")(v)} required />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-muted-foreground text-xs">Plazo</span>
                {[15, 30, 45, 60].map((n) => {
                  const on = form.dueDate === addDays(form.issueDate, n);
                  return (
                    <Button key={n} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} className="h-7 rounded-full px-3 text-xs" onClick={() => set("dueDate")(addDays(form.issueDate, n))}>
                      {n} días
                    </Button>
                  );
                })}
                {partyDays != null && (
                  <span className="text-muted-foreground text-xs">
                    {kind === "receivable" ? "Crédito del cliente" : "Días de pago al transportista"}: {partyDays} días.
                  </span>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-muted-foreground text-xs">Método de pago</Label>
                  <AppSelect
                    value={form.paymentMethod}
                    onValueChange={(v) => set("paymentMethod")(v === "PUE" ? "PUE" : "PPD")}
                    options={[
                      { value: "PPD", label: "PPD · En parcialidades o diferido" },
                      { value: "PUE", label: "PUE · Una sola exhibición" },
                    ]}
                    className="w-full"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-muted-foreground text-xs">Moneda</Label>
                  <AppSelect
                    value={form.currency}
                    onValueChange={(v) => set("currency")(v === "USD" ? "USD" : "MXN")}
                    disabled={fromXml}
                    options={[
                      { value: "MXN", label: "Pesos (MXN)" },
                      { value: "USD", label: "Dólares (USD)" },
                    ]}
                    className="w-full"
                  />
                </div>
                {form.currency === "USD" && (
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="doc-rate" className="text-muted-foreground text-xs">Tipo de cambio</Label>
                    <Input id="doc-rate" inputMode="decimal" className={PAPER} value={form.exchangeRate} onChange={(e) => set("exchangeRate")(e.target.value.replace(/[^\d.]/g, ""))} disabled={fromXml} />
                    <p className="text-muted-foreground text-xs">Pesos por dólar el día de la factura.</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="bg-primary text-primary-foreground text-xs">
                    <th className="px-3 py-2.5 text-left font-semibold">Concepto</th>
                    <th className="w-40 px-3 py-2.5 text-right font-semibold">Importe</th>
                    <th className="w-28 px-3 py-2.5 text-left font-semibold">IVA</th>
                    <th className="w-40 px-3 py-2.5 text-right font-semibold">Total</th>
                    <th className="w-11"><span className="sr-only">Quitar</span></th>
                  </tr>
                </thead>
                <tbody>
                  {form.lines.map((line, i) => {
                    const amount = parseMxn(line.amount);
                    const lineTotal = amount !== undefined && amount > 0 ? r2(amount + r2(amount * Number(line.ivaRate))) : null;
                    return (
                      <tr key={i} className="border-t align-top">
                        <td className="p-2">
                          <Input className={PAPER} aria-label={`Concepto ${i + 1}`} value={line.concept} onChange={(e) => setLine(i, { concept: e.target.value })} />
                        </td>
                        <td className="p-2">
                          <Input className={`${PAPER} text-right tabular-nums`} aria-label={`Importe del concepto ${i + 1}`} inputMode="decimal" value={line.amount} onChange={(e) => setLine(i, { amount: formatMxnLive(e.target.value) })} disabled={fromXml} />
                        </td>
                        <td className="p-2">
                          <AppSelect value={line.ivaRate} onValueChange={(v) => setLine(i, { ivaRate: v || "0.16" })} options={IVA_OPTIONS} className="w-full" disabled={fromXml} />
                        </td>
                        <td className="px-3 py-4 text-right font-medium whitespace-nowrap tabular-nums">{lineTotal !== null ? money(lineTotal, form.currency) : "—"}</td>
                        <td className="p-2">
                          {!fromXml && (
                            <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`Quitar el concepto ${i + 1}`} onClick={() => removeLine(i)}>
                              <X className="size-4" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {fromXml ? (
              <p className="text-muted-foreground mt-2 text-xs">Los importes son los del XML: no se cambian a mano.</p>
            ) : (
              <Button type="button" variant="ghost" size="sm" className="text-primary mt-2" onClick={addLine} disabled={form.lines.length >= BILLING_LINES_MAX}>
                <Plus className="size-4" />
                Agregar concepto
              </Button>
            )}
          </div>

          <div className="flex flex-wrap justify-between gap-6">
            <div className="min-w-0 flex-1 basis-80 space-y-3">
              <div className="space-y-1">
                <Label htmlFor="doc-notes" className="text-muted-foreground text-xs">Notas internas</Label>
                <Textarea id="doc-notes" rows={3} className={PAPER} value={form.notes} onChange={(e) => set("notes")(e.target.value)} />
              </div>
              <div className="flex items-center gap-3">
                <Switch id="doc-alegra" checked={form.fromAlegra} onCheckedChange={(v) => set("fromAlegra")(Boolean(v))} />
                <Label htmlFor="doc-alegra">Viene de Alegra</Label>
              </div>
            </div>
            <div className="w-full text-sm sm:w-80">
              <div className="flex justify-between py-1.5">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">{shown ? money(shown.subtotal, form.currency) : "—"}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-muted-foreground">IVA</span>
                <span className="tabular-nums">{shown ? money(shown.iva, form.currency) : "—"}</span>
              </div>
              <div className="flex items-center justify-between gap-3 py-1">
                <span className="text-muted-foreground">Retención de IVA</span>
                {fromXml ? (
                  <span className="tabular-nums">{shown && shown.ivaWithheld > 0 ? `-${money(shown.ivaWithheld, form.currency)}` : "—"}</span>
                ) : (
                  <AppSelect value={form.withholdingRate} onValueChange={(v) => set("withholdingRate")(v || "0")} options={IVA_WITHHOLDING_OPTIONS} className="w-40" />
                )}
              </div>
              {!fromXml && shown && shown.ivaWithheld > 0 && (
                <div className="flex justify-between py-1.5">
                  <span className="text-muted-foreground">Importe retenido</span>
                  <span className="tabular-nums">-{money(shown.ivaWithheld, form.currency)}</span>
                </div>
              )}
              {shown && shown.isrWithheld > 0 && (
                <div className="flex justify-between py-1.5">
                  <span className="text-muted-foreground">Retención de ISR</span>
                  <span className="tabular-nums">-{money(shown.isrWithheld, form.currency)}</span>
                </div>
              )}
              <div className="bg-muted mt-2 flex items-baseline justify-between rounded-lg px-4 py-3">
                <span className="text-primary font-bold">Total</span>
                <span className="text-xl font-bold tabular-nums">{shown ? money(shown.total, form.currency) : "—"}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {error && <p className="text-destructive text-sm font-medium">{error}</p>}

      <ActionBar sticky>
        <Button type="button" variant="outline" asChild className="w-full sm:w-auto">
          <Link href={cancelHref}>Cancelar</Link>
        </Button>
        {startedAsDraft ? (
          <>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => submit(true)} className="w-full sm:w-auto">
              Guardar borrador
            </Button>
            <Button type="button" disabled={isSubmitting} onClick={() => submit(false)} className="w-full sm:w-auto">
              {isSubmitting && <Loader2 className="size-4 animate-spin" />}
              {kind === "receivable" ? "Registrar factura emitida" : "Registrar factura recibida"}
            </Button>
          </>
        ) : (
          <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {submitLabel}
          </Button>
        )}
      </ActionBar>
    </form>
  );
}
