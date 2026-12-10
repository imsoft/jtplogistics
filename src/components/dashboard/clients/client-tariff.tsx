"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppSelect } from "@/components/ui/app-select";
import { priceForYear, tariffYear } from "@/lib/client-route-prices";
import type { QuoteTermsJson } from "@/components/dashboard/carrier-quotes/quote-pdf";
import { type AssignedRoute, sortRoutes } from "./client-routes";
export { EMPTY_ROUTE_FILTERS, RouteFilterBar, type RouteFilters, filterRoutes } from "@/components/dashboard/routes/route-filter-bar";

/**
 * Descarga el tarifario del cliente para un año: el mismo PDF de las
 * cotizaciones, con título "Tarifario" y las tarifas de ese año.
 */
export function ClientTariffButton({
  client,
  routes,
  years,
  unitTypeLabel,
}: {
  client: { id: string; name: string; contactName: string | null; phone: string | null; email: string | null };
  routes: AssignedRoute[];
  years: number[];
  unitTypeLabel: Record<string, string>;
}) {
  const [year, setYear] = useState(String(years.includes(tariffYear()) ? tariffYear() : years[years.length - 1] ?? tariffYear()));
  const [busy, setBusy] = useState(false);

  async function download() {
    const y = Number(year);
    const rows = sortRoutes(routes)
      .map((r) => ({ r, price: priceForYear(r.prices ?? [], y, y === tariffYear() ? r.clientTarget : null) }))
      .filter((x) => x.price != null)
      .map(({ r, price }) => ({
        origin: r.origin,
        destination: r.destination,
        destinationState: r.destinationState,
        cost: price as number,
        unitLabel: unitTypeLabel[r.unitType] ?? r.unitType,
      }));
    if (rows.length === 0) {
      toast.error(`No hay tarifas capturadas para ${y}.`);
      return;
    }
    setBusy(true);
    try {
      const [termsRes, profileRes] = await Promise.all([fetch("/api/quote-config?scope=nacional"), fetch("/api/profile")]);
      const termsJson: QuoteTermsJson = termsRes.ok ? await termsRes.json() : { bulletsJson: "", contractJson: "", privacyJson: "", limitsJson: "" };
      const me = (profileRes.ok ? await profileRes.json() : {}) as { name?: string; position?: string | null; employeeProfile?: { position?: string | null } | null };
      const [{ pdf }, { QuotePdf }] = await Promise.all([import("@react-pdf/renderer"), import("@/components/dashboard/carrier-quotes/quote-pdf")]);
      const blob = await pdf(
        <QuotePdf
          data={{
            quoteNumber: String(y),
            company: client.name,
            contact: client.contactName ?? "",
            phone: client.phone ?? "",
            email: client.email ?? "",
            validUntil: `${y}-12-31`,
            rows,
          }}
          logoUrl={`${window.location.origin}/images/logo/jtp-logistics.png`}
          termsJson={termsJson}
          creatorName={me.name}
          creatorPosition={me.employeeProfile?.position ?? me.position ?? undefined}
          documentTitle="Tarifario"
          numberText={`Tarifario ${y}`}
          validityText={`Vigencia del 1 de enero al 31 de diciembre del ${y}`}
          acceptLabel="Aceptamos tarifario"
        />
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Tarifario-${client.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${y}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      console.error("[tarifario]", e);
      toast.error("No se pudo generar el tarifario.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <AppSelect value={year} onValueChange={setYear} options={years.map((y) => ({ value: String(y), label: String(y) }))} className="w-24" />
      <Button variant="outline" size="sm" onClick={download} disabled={busy || routes.length === 0}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
        Tarifario
      </Button>
    </div>
  );
}
