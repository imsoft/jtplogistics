"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Mail, Pencil, Phone, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";
import { ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection, ProfileStat, ProfileStats } from "@/components/dashboard/profile/profile-ui";
import { QuoteComments } from "@/components/dashboard/quotes/quote-comments";
import { QuoteDownloadButton } from "@/components/dashboard/quotes/quote-download-button";
import { QuoteSendButton } from "@/components/dashboard/quotes/quote-send-button";
import { QuoteProvidersCard } from "@/components/dashboard/quotes/quote-providers-card";
import { QUOTE_STATUS_CONFIG, getQuoteDisplayStatus } from "@/lib/constants/quote-status";
import { QUOTE_REJECTION_LABELS } from "@/lib/quote-rejection";
import { formatMxn, formatPhone } from "@/lib/utils";
import type { QuoteRow } from "@/types/carrier-quote.types";
import type { QuoteStatus } from "@prisma/client";

interface QuoteDetail {
  id: string;
  quoteNumber: string;
  company: string;
  contact: string;
  phone: string | null;
  email: string | null;
  validUntil: string;
  rows: QuoteRow[];
  status: QuoteStatus;
  rejectionReason: string | null;
  rejectionNote: string | null;
  creatorName: string;
  creatorPosition: string | null;
  createdAt: string;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/**
 * Perfil de una cotización: todo lo que tiene, sin entrar a editarla.
 * Desde aquí se descarga el PDF, se envía o (con permiso) se abre la edición.
 */
export function QuoteDetailView({
  apiEndpoint,
  listHref,
  editBase,
  showComments = true,
  showProviders = true,
}: {
  apiEndpoint: string;
  listHref: string;
  /** Sin él no se ofrece editar (vendedor o colaborador sin permiso). */
  editBase?: string;
  showComments?: boolean;
  /** Proveedores con los que se cotizó: solo el equipo (es nuestro costo). */
  showProviders?: boolean;
}) {
  const { id } = useParams<{ id: string }>();
  const [quote, setQuote] = useState<QuoteDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${apiEndpoint}/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: QuoteDetail) => setQuote(d))
      .catch(() => setError("No se pudo cargar la cotización."));
  }, [apiEndpoint, id]);

  if (error) return <p className="text-destructive py-6 text-sm">{error}</p>;
  if (!quote) return <ResourceDetailSkeleton />;

  const display = getQuoteDisplayStatus(quote.status, quote.validUntil);
  const status = QUOTE_STATUS_CONFIG[display];
  const rows = Array.isArray(quote.rows) ? quote.rows : [];

  const short = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const companyInitials = (quote.company || "Cotización")
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("");

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={listHref}
        backLabel="Volver a cotizaciones"
        initials={companyInitials}
        title={quote.quoteNumber}
        subtitle={quote.company || "Sin cliente"}
        chips={
          <Badge variant="outline" className={`shrink-0 border-0 px-3 py-1 text-xs font-bold ${status.badgeClass}`}>
            {status.label}
          </Badge>
        }
        actions={
          <>
          <QuoteDownloadButton id={quote.id} quoteNumber={quote.quoteNumber} apiEndpoint={apiEndpoint} />
          <QuoteSendButton id={quote.id} quoteNumber={quote.quoteNumber} apiEndpoint={apiEndpoint} />
          {editBase && (
            <Button asChild>
              <Link href={`${editBase}/${quote.id}/edit`}>
                <Pencil className="size-4" />
                Editar
              </Link>
            </Button>
          )}
          </>
        }
        facts={
          quote.contact || quote.phone || quote.email ? (
            <>
              {quote.contact && <ProfileQuickFact icon={User}>{quote.contact}</ProfileQuickFact>}
              {quote.phone && (
                <ProfileQuickFact icon={Phone} href={`tel:${quote.phone.replace(/[^\d+]/g, "")}`}>
                  {formatPhone(quote.phone)}
                </ProfileQuickFact>
              )}
              {quote.email && (
                <ProfileQuickFact icon={Mail} href={`mailto:${quote.email}`} isEmail>
                  {quote.email}
                </ProfileQuickFact>
              )}
            </>
          ) : undefined
        }
      />

      <ProfileStats>
        <ProfileStat label="Rutas cotizadas" value={rows.length} hint={rows.length === 1 ? "1 opción en la cotización" : "Opciones en la cotización"} />
        <ProfileStat label="Vigencia" value={short(quote.validUntil)} hint={display === "vencida" ? "Ya venció" : "Fecha límite de la oferta"} />
        <ProfileStat label="Generada" value={short(quote.createdAt)} hint={quote.creatorName ? `Por ${quote.creatorName}` : undefined} />
        <ProfileStat label="Estado" value={<span className="text-2xl">{status.label}</span>} hint={quote.status === "rechazada" ? "Motivo en los datos de la cotización" : undefined} />
      </ProfileStats>

      <ProfileColumns
        main={
          <>
            <ProfileSection title={`Rutas cotizadas (${rows.length})`}>
              {rows.length === 0 ? (
                <p className="text-muted-foreground text-sm">Sin rutas.</p>
              ) : (
                <div className="w-full overflow-x-auto rounded-md border">
                  <table className="w-full text-xs font-medium tracking-wide">
                    <thead>
                      <tr className="bg-primary/[0.07] border-b">
                        {["Origen", "Destino", "Estado", "Unidad"].map((h) => (
                          <th key={h} className="text-primary px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide">{h}</th>
                        ))}
                        <th className="text-primary px-3 py-2.5 text-right text-xs font-semibold uppercase tracking-wide">Precio</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="px-3 py-2.5">{r.origin}</td>
                          <td className="px-3 py-2.5">{r.destination}</td>
                          <td className="text-muted-foreground px-3 py-2.5">
                            {r.destinationState ?? "—"}
                            {r.destinationZip ? ` · C.P. ${r.destinationZip}` : ""}
                          </td>
                          <td className="px-3 py-2.5">{r.unitLabel}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                            ${formatMxn(Number(r.cost) || 0)}
                            {r.currency ? ` ${r.currency}` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ProfileSection>

            {showProviders && <QuoteProvidersCard quoteId={quote.id} rows={rows} />}
          </>
        }
        side={
          <>
            <ProfileSection title="Cliente">
              <ProfileField label="Compañía" value={quote.company || null} />
              <ProfileField label="Contacto" value={quote.contact || null} />
              <ProfileField label="Teléfono" value={quote.phone ? formatPhone(quote.phone) : null} />
              <ProfileField label="Correo" value={quote.email} copy={quote.email} isEmail />
            </ProfileSection>

            <ProfileSection title="Datos de la cotización">
              {quote.status === "rechazada" && (
                <>
                  <ProfileField
                    label="Motivo del rechazo"
                    value={quote.rejectionReason ? QUOTE_REJECTION_LABELS[quote.rejectionReason as keyof typeof QUOTE_REJECTION_LABELS] ?? quote.rejectionReason : null}
                  />
                  {quote.rejectionNote && <ProfileField label="Nota" value={quote.rejectionNote} />}
                </>
              )}
              <ProfileField label="Vigencia" value={day(quote.validUntil)} />
              <ProfileField label="Generada" value={day(quote.createdAt)} />
              <ProfileField label="Generada por" value={[quote.creatorName, quote.creatorPosition].filter(Boolean).join(" · ") || null} />
            </ProfileSection>
            {showComments && <QuoteComments quoteId={quote.id} />}
          </>
        }
      />
    </div>
  );
}
