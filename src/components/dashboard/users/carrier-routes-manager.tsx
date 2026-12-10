"use client";

import { useMemo, useState } from "react";
import { Percent, Trash2, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { InfoHint } from "@/components/ui/info-hint";
import { SAVE_CHANGES, removeItem, useConfirm } from "@/components/ui/confirm-provider";
import { tariffYear, withIncrease, yearsOf } from "@/lib/client-route-prices";
import { useUnitTypes } from "@/hooks/use-unit-types";
import { EMPTY_ROUTE_FILTERS, RouteFilterBar, type RouteFilters, filterRoutes } from "@/components/dashboard/routes/route-filter-bar";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { formatMxn, formatMxnLive, parseMxn } from "@/lib/utils";

interface CarrierRouteListItem {
  id: string;
  unitType: string;
  carrierTarget: number | null;
  /** Condición pactada para el tarifario ("grado alimenticio", "caja limpia"…). */
  terms?: string | null;
  editUnlockRequested: boolean;
  editUnlockApproved: boolean;
  /** Costo de cada año; el del año en curso es `carrierTarget`. */
  prices?: { year: number; target: number }[];
  route: {
    origin: string;
    destination: string;
    target: number | null;
    description: string | null;
    destinationState?: string | null;
    status?: string;
  };
}

interface CarrierRoutesManagerProps {
  routes: CarrierRouteListItem[];
  /** Con él, JTP puede cambiar el costo del proveedor en cada ruta. */
  carrierId?: string;
  onRouteDeleted?: (routeId: string) => void;
  /** Vista de solo lectura: oculta la columna de acción y el botón de desvincular. */
  readOnly?: boolean;
}

export function CarrierRoutesManager({ routes, carrierId, onRouteDeleted, readOnly = false }: CarrierRoutesManagerProps) {
  const [deleting, setDeleting] = useState<string | null>(null);
  const [routesToShow, setRoutesToShow] = useState(routes);
  const [savingTerms, setSavingTerms] = useState<string | null>(null);
  const confirm = useConfirm();
  const current = tariffYear();
  // Costos de los demás años (el del año en curso es carrierTarget).
  const [yearPrices, setYearPrices] = useState<Record<string, Record<number, number | null>>>(() =>
    Object.fromEntries(routes.map((r) => [r.id, Object.fromEntries((r.prices ?? []).filter((p) => p.year !== current).map((p) => [p.year, p.target]))]))
  );
  const [extraYears, setExtraYears] = useState<number[]>([]);
  const [hiddenYears, setHiddenYears] = useState<number[]>([]);
  const years = useMemo(
    () => [...new Set([...yearsOf(routes.map((r) => ({ prices: r.prices ?? [] })), current), ...extraYears])].filter((y) => !hiddenYears.includes(y)).sort((a, b) => a - b),
    [routes, current, extraYears, hiddenYears]
  );
  const otherYears = years.filter((y) => y !== current);
  const [increaseOpen, setIncreaseOpen] = useState(false);
  const [percent, setPercent] = useState("");
  const editable = !readOnly && !!carrierId;
  const costOf = (cr: CarrierRouteListItem, year: number) => (year === current ? cr.carrierTarget : yearPrices[cr.id]?.[year] ?? null);

  // Ruta, target JTP, costo del año en curso, diferencia, costos de otros años, condición y acción.
  const gridTemplate = ["minmax(200px,1fr)", "110px", "130px", "100px", ...otherYears.map(() => "130px"), "190px", ...(readOnly ? [] : ["48px"])].join(" ");
  // Buscador y filtros (los mismos que en las rutas de los clientes).
  const unitTypes = useUnitTypes();
  const unitTypeLabel = useMemo(() => Object.fromEntries(unitTypes.map((u) => [u.value, u.label])), [unitTypes]);
  const [filters, setFilters] = useState<RouteFilters>(EMPTY_ROUTE_FILTERS);
  const rows = useMemo(
    () =>
      routesToShow.map((cr) => ({
        ...cr,
        origin: cr.route.origin,
        destination: cr.route.destination,
        destinationState: cr.route.destinationState ?? null,
        status: cr.route.status ?? "",
      })),
    [routesToShow]
  );
  const sorted = useMemo(
    () => filterRoutes(rows, filters, (cr) => (cr.carrierTarget ?? null)),
    [rows, filters]
  );

  /** Varios costos a la vez (aumento anual o quitar un año). */
  async function savePrices(prices: { carrierRouteId: string; year: number; target: number | null }[]) {
    const res = await fetch(`/api/admin/carriers/${carrierId}/routes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prices }),
    });
    const d = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(d.error ?? "No se pudieron guardar los costos");
  }

  /** Crea el año siguiente con el % sobre el último año, y lo guarda. */
  async function applyIncrease() {
    const p = Number(percent.replace(",", "."));
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      toast.error("Escribe un porcentaje entre 0 y 100.");
      return;
    }
    const base = years[years.length - 1];
    const next = base + 1;
    const rows = routesToShow.map((cr) => {
      const b = costOf(cr, base);
      return { carrierRouteId: cr.id, year: next, target: b != null ? withIncrease(b, p) : null };
    });
    if (!(await confirm({ ...SAVE_CHANGES, description: `Se guardan los costos ${next}: los de ${base} más ${p}%. Después puedes ajustar cada uno.` }))) return;
    try {
      await savePrices(rows);
      setYearPrices((prev) => {
        const out = { ...prev };
        for (const r of rows) out[r.carrierRouteId] = { ...out[r.carrierRouteId], [next]: r.target };
        return out;
      });
      setExtraYears((prev) => [...prev, next]);
      setHiddenYears((prev) => prev.filter((y) => y !== next));
      setIncreaseOpen(false);
      setPercent("");
      toast.success(`Costos ${next} guardados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudieron guardar los costos");
    }
  }

  /** Quita los costos de un año futuro. */
  async function removeYear(year: number) {
    if (!(await confirm(removeItem(`los costos de ${year} de todas las rutas`, true)))) return;
    try {
      await savePrices(routesToShow.map((cr) => ({ carrierRouteId: cr.id, year, target: null })));
      setHiddenYears((prev) => [...prev, year]);
      setExtraYears((prev) => prev.filter((y) => y !== year));
      toast.success(`Costos ${year} quitados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudieron quitar los costos");
    }
  }

  /** JTP cambia el costo de otro año (al salir del campo). */
  async function handleYearCostBlur(carrierRouteId: string, year: number, value: string) {
    const next = parseMxn(value) ?? null;
    if ((yearPrices[carrierRouteId]?.[year] ?? null) === next) return;
    try {
      const res = await fetch(`/api/admin/carriers/${carrierId}/routes`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carrierRouteId, carrierTarget: next, year }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error ?? "No se pudo guardar el costo");
      setYearPrices((prev) => ({ ...prev, [carrierRouteId]: { ...prev[carrierRouteId], [year]: next } }));
      toast.success(`Costo ${year} guardado`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar el costo");
    }
  }

  /**
   * Guarda la condición al salir del campo. Solo se llama al cambiar el texto,
   * para no escribir en la base cada vez que se pasa por el campo.
   */
  async function handleTermsBlur(carrierRouteId: string, value: string) {
    const current = routesToShow.find((r) => r.id === carrierRouteId);
    const next = value.trim();
    if ((current?.terms ?? "") === next) return;

    setSavingTerms(carrierRouteId);
    try {
      const res = await fetch(`/api/admin/carrier-routes/${carrierRouteId}/terms`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terms: next || null }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(err.error ?? "No se pudo guardar la condición");
      }
      const { terms } = await res.json() as { terms: string | null };
      setRoutesToShow((prev) =>
        prev.map((r) => (r.id === carrierRouteId ? { ...r, terms } : r))
      );
      toast.success("Condición guardada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar la condición");
    } finally {
      setSavingTerms(null);
    }
  }

  /** JTP cambia el costo del proveedor en esa ruta (al salir del campo). */
  async function handleCostBlur(carrierRouteId: string, value: string) {
    if (!carrierId) return;
    const current = routesToShow.find((r) => r.id === carrierRouteId);
    const next = parseMxn(value) ?? null;
    if ((current?.carrierTarget ?? null) === next) return;
    try {
      const res = await fetch(`/api/admin/carriers/${carrierId}/routes`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carrierRouteId, carrierTarget: next }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; carrierTarget?: number | null };
      if (!res.ok) throw new Error(d.error ?? "No se pudo guardar el costo");
      setRoutesToShow((prev) => prev.map((r) => (r.id === carrierRouteId ? { ...r, carrierTarget: d.carrierTarget ?? null } : r)));
      toast.success("Costo guardado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar el costo");
    }
  }

  async function handleDelete(carrierRouteId: string, routeLabel: string) {
    setDeleting(carrierRouteId);
    try {
      const res = await fetch("/api/admin/carrier-routes/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carrierRouteId }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "No se pudo desvincular la ruta");
      }

      setRoutesToShow((prev) => prev.filter((r) => r.id !== carrierRouteId));
      toast.success(`Ruta ${routeLabel} desvinculada correctamente`);
      onRouteDeleted?.(carrierRouteId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo desvincular la ruta");
    } finally {
      setDeleting(null);
    }
  }

  if (routesToShow.length === 0) {
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed mx-4 mb-4 p-4 text-center text-sm">
        Este transportista no ha seleccionado ninguna ruta.
      </p>
    );
  }

  return (
    <div>
      {editable && (
        <div className="flex flex-wrap items-end justify-end gap-3 px-4 pb-3">
          {increaseOpen ? (
            <div className="flex w-full flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-row sm:items-end">
              <div className="w-full space-y-1.5 sm:w-60">
                <Label htmlFor="carrier-increase-pct" className="flex items-center gap-1.5">
                  Aumento para {years[years.length - 1] + 1} (%)
                  <InfoHint>
                    Crea los costos {years[years.length - 1] + 1} con los de {years[years.length - 1]} más ese porcentaje y los guarda. Después puedes ajustar cada uno.
                  </InfoHint>
                </Label>
                <Input
                  id="carrier-increase-pct"
                  inputMode="decimal"
                  value={percent}
                  onChange={(e) => setPercent(e.target.value.replace(/[^0-9.,]/g, ""))}
                  className="w-full"
                />
              </div>
              <div className="flex gap-2 sm:ml-auto">
                <Button type="button" variant="ghost" size="sm" onClick={() => setIncreaseOpen(false)}>
                  Cancelar
                </Button>
                <Button type="button" size="sm" onClick={applyIncrease} disabled={!percent.trim()}>
                  Aplicar
                </Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={() => setIncreaseOpen(true)}>
              <Percent className="size-4" />
              Aumento anual
            </Button>
          )}
        </div>
      )}
      <RouteFilterBar routes={rows} filters={filters} onChange={setFilters} unitTypeLabel={unitTypeLabel} year={current} priceWord="costo" />
      {sorted.length === 0 && <p className="text-muted-foreground px-4 pb-4 text-sm">Ninguna ruta coincide con los filtros.</p>}
    <div className="overflow-x-auto">
      <div className="min-w-180">
        <div className="grid gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground" style={{ gridTemplateColumns: gridTemplate }}>
          <span>Ruta</span>
          <span>Target JTP</span>
          <span>Costo {current}</span>
          <span>Dif.</span>
          {otherYears.map((y) => (
            <span key={y} className="flex items-center gap-1">
              Costo {y}
              {editable && y > current && (
                <button type="button" className="text-muted-foreground hover:text-destructive" aria-label={`Quitar los costos de ${y}`} onClick={() => removeYear(y)}>
                  <X className="size-3.5" />
                </button>
              )}
            </span>
          ))}
          <span>Término y condición</span>
          {!readOnly && <span className="text-center">Acción</span>}
        </div>
        {sorted.map((cr) => (
          <div
            key={cr.id}
            className="grid gap-3 items-center border-b px-4 py-3 last:border-0"
            style={{ gridTemplateColumns: gridTemplate }}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {cr.route.origin} → {cr.route.destination}
              </p>
              {cr.route.description && (
                <p className="text-muted-foreground truncate text-xs">
                  {cr.route.description}
                </p>
              )}
            </div>
            <span className="font-mono text-sm text-muted-foreground">
              {cr.route.target != null ? `$${formatMxn(cr.route.target)}` : "—"}
            </span>
            {readOnly || !carrierId ? (
              <span className="font-mono text-sm font-medium">
                {cr.carrierTarget != null ? `$${formatMxn(cr.carrierTarget)}` : "—"}
              </span>
            ) : (
              <Input
                defaultValue={cr.carrierTarget != null ? formatMxn(cr.carrierTarget) : ""}
                onChange={(e) => (e.target.value = formatMxnLive(e.target.value))}
                onBlur={(e) => handleCostBlur(cr.id, e.target.value)}
                inputMode="decimal"
                aria-label={`Costo del proveedor en ${cr.route.origin} → ${cr.route.destination}`}
                className="h-8 font-mono text-sm"
              />
            )}
            {(() => {
              const jtp = cr.route.target;
              const carrier = cr.carrierTarget;
              if (jtp == null || carrier == null) {
                return <span className="text-xs text-muted-foreground">—</span>;
              }
              const diff = carrier - jtp;
              const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
              // Sin target de JTP (o en cero) no hay base para el porcentaje.
              const pct = jtp !== 0 ? Math.abs((diff / jtp) * 100) : null;
              const color =
                diff > 0
                  ? "text-destructive"
                  : diff < 0
                    ? "text-green-600"
                    : "text-muted-foreground";
              return (
                <span className={color}>
                  {/* El porcentaje es el dato principal; el importe lo acompaña. */}
                  <span className="block text-sm font-semibold tabular-nums leading-tight">
                    {pct != null ? `${sign}${pct.toFixed(1)}%` : "—"}
                  </span>
                  <span className="block text-xs tabular-nums opacity-70">
                    {sign}${formatMxn(Math.abs(diff))}
                  </span>
                </span>
              );
            })()}
            {otherYears.map((y) =>
              editable ? (
                <Input
                  key={y}
                  defaultValue={costOf(cr, y) != null ? formatMxn(costOf(cr, y) as number) : ""}
                  onChange={(e) => (e.target.value = formatMxnLive(e.target.value))}
                  onBlur={(e) => handleYearCostBlur(cr.id, y, e.target.value)}
                  inputMode="decimal"
                  aria-label={`Costo ${y} en ${cr.route.origin} → ${cr.route.destination}`}
                  className="h-8 font-mono text-sm"
                />
              ) : (
                <span key={y} className="font-mono text-sm">
                  {costOf(cr, y) != null ? `$${formatMxn(costOf(cr, y) as number)}` : "—"}
                </span>
              )
            )}
            {/* Condición del tarifario: la captura JTP, no el transportista. */}
            {readOnly ? (
              <span className="truncate text-xs text-muted-foreground">
                {cr.terms || "—"}
              </span>
            ) : (
              <Input
                defaultValue={cr.terms ?? ""}
                onBlur={(e) => handleTermsBlur(cr.id, e.target.value)}
                disabled={savingTerms === cr.id}
                maxLength={300}
                aria-label={`Término y condición de ${cr.route.origin} → ${cr.route.destination}`}
                className="h-8 text-xs"
              />
            )}
            {!readOnly && (
            <div className="flex justify-center">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={deleting === cr.id}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>¿Desvincular ruta?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Se desvinculará la ruta {cr.route.origin} → {cr.route.destination} del
                      transportista. Esta acción no se puede deshacer.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <div className="flex gap-3 justify-end">
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() =>
                        handleDelete(cr.id, `${cr.route.origin} → ${cr.route.destination}`)
                      }
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Desvincular
                    </AlertDialogAction>
                  </div>
                </AlertDialogContent>
              </AlertDialog>
            </div>
            )}
          </div>
        ))}
      </div>
    </div>
    </div>
  );
}
