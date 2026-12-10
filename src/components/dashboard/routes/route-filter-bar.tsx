"use client";

import { useMemo } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppSelect } from "@/components/ui/app-select";
import { formatMxnLive } from "@/lib/utils";

/**
 * Buscador y filtros de rutas con precio por año: las rutas de un cliente
 * (tarifas) y las de un proveedor (costos).
 */

/** Lo mínimo que necesita una ruta para filtrarse. */
export interface FilterableRoute {
  origin: string;
  destination: string;
  destinationState: string | null;
  unitType: string;
  status: string;
}

const sortByRoute = <T extends { origin: string; destination: string }>(list: T[]) =>
  [...list].sort((a, b) => a.origin.localeCompare(b.origin, "es") || a.destination.localeCompare(b.destination, "es"));

function matchesRouteSearch(r: FilterableRoute, q: string): boolean {
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const needle = norm(q.trim());
  return !needle || norm(`${r.origin} ${r.destination} ${r.destinationState ?? ""}`).includes(needle);
}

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
export function filterRoutes<T extends FilterableRoute>(routes: T[], f: RouteFilters, priceOf: (r: T) => number | null): T[] {
  const min = toNumber(f.min);
  const max = toNumber(f.max);
  return sortByRoute(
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
  priceWord = "tarifa",
}: {
  routes: FilterableRoute[];
  filters: RouteFilters;
  onChange: (next: RouteFilters) => void;
  unitTypeLabel: Record<string, string>;
  /** Año de la tarifa que filtran "con/sin tarifa" y el rango de precio. */
  year: number;
  /** "tarifa" (clientes) o "costo" (proveedores). */
  priceWord?: string;
}) {
  const Word = priceWord.charAt(0).toUpperCase() + priceWord.slice(1);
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
            { value: ALL, label: `Con y sin ${priceWord} ${year}` },
            { value: "with", label: `Con ${priceWord} ${year}` },
            { value: "without", label: `Sin ${priceWord} ${year}` },
          ]}
          className="w-full"
        />
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
          <span className="text-muted-foreground shrink-0 text-xs">{Word} {year}:</span>
          <Input inputMode="decimal" value={filters.min} onChange={(e) => onChange({ ...filters, min: formatMxnLive(e.target.value) })} aria-label={`${Word} ${year} desde`} className="h-9" />
          <span className="text-muted-foreground text-xs">a</span>
          <Input inputMode="decimal" value={filters.max} onChange={(e) => onChange({ ...filters, max: formatMxnLive(e.target.value) })} aria-label={`${Word} ${year} hasta`} className="h-9" />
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

