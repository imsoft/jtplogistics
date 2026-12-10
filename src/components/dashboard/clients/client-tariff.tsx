"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { FileDown, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppSelect } from "@/components/ui/app-select";
import { priceForYear, tariffYear } from "@/lib/client-route-prices";
import type { QuoteTermsJson } from "@/components/dashboard/carrier-quotes/quote-pdf";
import { formatMxnLive } from "@/lib/utils";
import { type AssignedRoute, matchesRouteSearch, sortRoutes } from "./client-routes";

const ALL = "__all__";

/** Filtros de las rutas del cliente. Vacío = sin filtrar. */
export interface RouteFilters {
  search: string;
  unit: string;
  status: string;
  /** "with" = con tarifa del año en curso, "without" = sin tarifa. */
  tariff: string;
  destState: string;
  origin: string;
  /** Rango de la tarifa del año en curso (texto del campo). */
  min: string;
  max: string;
}

export const EMPTY_ROUTE_FILTERS: RouteFilters = { search: "", unit: "", status: "", tariff: "", destState: "", origin: "", min: "", max: "" };

const STATUS_OPTIONS = [
  { value: "active", label: "Activas" },
  { value: "inactive", label: "Inactivas" },
  { value: "pending", label: "Pendientes" },
];

const toNumber = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, ""));
  return v.trim() && Number.isFinite(n) ? n : null;
};

/** Las rutas que pasan los filtros, en orden alfabético. `priceOf` da la tarifa del año en curso. */
export function filterRoutes(routes: AssignedRoute[], f: RouteFilters, priceOf: (r: AssignedRoute) => number | null): AssignedRoute[] {
  const min = toNumber(f.min);
  const max = toNumber(f.max);
  return sortRoutes(
    routes.filter((r) => {
      if (f.unit && r.unitType !== f.unit) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.destState && (r.destinationState ?? "") !== f.destState) return false;
      if (f.origin && r.origin !== f.origin) return false;
      const price = priceOf(r);
      if (f.tariff === "with" && price == null) return false;
      if (f.tariff === "without" && price != null) return false;
      if ((min != null || max != null) && price == null) return false;
      if (min != null && price != null && price < min) return false;
      if (max != null && price != null && price > max) return false;
      return matchesRouteSearch(r, f.search);
    })
  );
}

const uniqueSorted = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v && !!v.trim()))].sort((a, b) => a.localeCompare(b, "es")).map((v) => ({ value: v, label: v }));

/** Buscador y filtros de las rutas del cliente (perfil y edición). */
export function RouteFilterBar({
  routes,
  filters,
  onChange,
  unitTypeLabel,
  year,
}: {
  routes: AssignedRoute[];
  filters: RouteFilters;
  onChange: (next: RouteFilters) => void;
  unitTypeLabel: Record<string, string>;
  /** Año de la tarifa que filtran "con/sin tarifa" y el rango de precio. */
  year: number;
}) {
  const set = (key: keyof RouteFilters) => (v: string) => onChange({ ...filters, [key]: v === ALL ? "" : v });
  const unitOptions = useMemo(
    () => [...new Set(routes.map((r) => r.unitType))].map((u) => ({ value: u, label: unitTypeLabel[u] ?? u })).sort((a, b) => a.label.localeCompare(b.label, "es")),
    [routes, unitTypeLabel]
  );
  const stateOptions = useMemo(() => uniqueSorted(routes.map((r) => r.destinationState)), [routes]);
  const originOptions = useMemo(() => uniqueSorted(routes.map((r) => r.origin)), [routes]);
  const active = Object.values(filters).some((v) => v.trim());

  return (
    <div className="space-y-2 px-4 pb-3">
      <div className="relative">
        <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input value={filters.search} onChange={(e) => onChange({ ...filters, search: e.target.value })} className="pl-8" aria-label="Buscar ruta por origen, destino o estado" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <AppSelect value={filters.unit || ALL} onValueChange={set("unit")} options={[{ value: ALL, label: "Todos los tipos de unidad" }, ...unitOptions]} className="w-full" />
        <AppSelect value={filters.status || ALL} onValueChange={set("status")} options={[{ value: ALL, label: "Todos los estados de ruta" }, ...STATUS_OPTIONS]} className="w-full" />
        <AppSelect value={filters.origin || ALL} onValueChange={set("origin")} options={[{ value: ALL, label: "Todos los orígenes" }, ...originOptions]} className="w-full" />
        <AppSelect value={filters.destState || ALL} onValueChange={set("destState")} options={[{ value: ALL, label: "Todos los estados de destino" }, ...stateOptions]} className="w-full" />
        <AppSelect
          value={filters.tariff || ALL}
          onValueChange={set("tariff")}
          options={[
            { value: ALL, label: `Con y sin tarifa ${year}` },
            { value: "with", label: `Con tarifa ${year}` },
            { value: "without", label: `Sin tarifa ${year}` },
          ]}
          className="w-full"
        />
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
          <span className="text-muted-foreground shrink-0 text-xs">Tarifa {year}:</span>
          <Input inputMode="decimal" value={filters.min} onChange={(e) => onChange({ ...filters, min: formatMxnLive(e.target.value) })} aria-label={`Tarifa ${year} desde`} className="h-9" />
          <span className="text-muted-foreground text-xs">a</span>
          <Input inputMode="decimal" value={filters.max} onChange={(e) => onChange({ ...filters, max: formatMxnLive(e.target.value) })} aria-label={`Tarifa ${year} hasta`} className="h-9" />
        </div>
        {active && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(EMPTY_ROUTE_FILTERS)} className="justify-self-start">
            <X className="size-4" />
            Quitar filtros
          </Button>
        )}
      </div>
    </div>
  );
}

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
