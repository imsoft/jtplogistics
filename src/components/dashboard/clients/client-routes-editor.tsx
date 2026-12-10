"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { Percent, Route as RouteIcon, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InfoHint } from "@/components/ui/info-hint";
import { FormSection } from "@/components/ui/form-section";
import { Badge } from "@/components/ui/badge";
import { removeItem, useConfirm } from "@/components/ui/confirm-provider";
import { useUnitTypes } from "@/hooks/use-unit-types";
import { ROUTE_STATUS_LABELS } from "@/lib/constants/route-status";
import { formatMxnLive, parseMxn, formatMxn } from "@/lib/utils";
import { tariffYear, withIncrease, yearsOf } from "@/lib/client-route-prices";
import {
  type AssignedRoute,
  ROUTE_STATUS_VARIANT,
  clientRoutesEndpoint,
  groupByUnitType,
  matchesRouteSearch,
  sortRoutes,
} from "./client-routes";
import { RouteFilterBar } from "./client-tariff";

/** Tarifas capturadas: ruta → año → texto del campo. */
type PriceInputs = Record<string, Record<number, string>>;

/**
 * Estado de la tabla de tarifas por año y volumen de cada ruta en la edición
 * de un cliente. Lo usan la página de admin y la del colaborador.
 */
export function useClientRoutesEditor(clientId: string | undefined) {
  const current = tariffYear();
  const [routes, setRoutes] = useState<AssignedRoute[]>([]);
  const [routesLoaded, setRoutesLoaded] = useState(false);
  const [prices, setPrices] = useState<PriceInputs>({});
  const [years, setYears] = useState<number[]>([current]);
  const [volumes, setVolumes] = useState<Record<string, string>>({});

  const reload = useCallback(() => {
    if (!clientId) return;
    fetch(`${clientRoutesEndpoint(clientId)}?idsOnly=false`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data: AssignedRoute[]) => {
        setRoutes(data);
        const p: PriceInputs = {};
        const v: Record<string, string> = {};
        for (const r of data) {
          const row: Record<number, string> = {};
          for (const yp of r.prices ?? []) row[yp.year] = formatMxn(yp.target);
          // La tarifa del año en curso puede venir solo de la ruta (registros viejos).
          if (row[current] == null && r.clientTarget != null) row[current] = formatMxn(r.clientTarget);
          p[r.clientRouteId] = row;
          if (r.clientWeeklyVolume != null) v[r.clientRouteId] = String(r.clientWeeklyVolume);
        }
        setPrices(p);
        setYears(yearsOf(data.map((r) => ({ prices: r.prices ?? [] })), current));
        setVolumes(v);
        setRoutesLoaded(true);
      })
      .catch(() => setRoutesLoaded(true));
  }, [clientId, current]);

  useEffect(() => {
    reload();
  }, [reload]);

  const setPrice = useCallback((clientRouteId: string, year: number, value: string) => {
    setPrices((prev) => ({ ...prev, [clientRouteId]: { ...prev[clientRouteId], [year]: formatMxnLive(value) } }));
  }, []);
  const setVolume = useCallback((clientRouteId: string, value: string) => {
    setVolumes((prev) => ({ ...prev, [clientRouteId]: value }));
  }, []);

  /** Arma la columna del año siguiente con el % sobre el último año. */
  const addYearWithIncrease = useCallback(
    (percent: number) => {
      const base = years[years.length - 1];
      const next = base + 1;
      setPrices((prev) => {
        const out: PriceInputs = {};
        for (const [id, row] of Object.entries(prev)) {
          const baseValue = parseMxn(row[base] ?? "");
          out[id] = { ...row, [next]: baseValue != null ? formatMxn(withIncrease(baseValue, percent)) : "" };
        }
        return out;
      });
      setYears((prev) => [...prev, next]);
      return next;
    },
    [years]
  );

  /** Quita una columna futura (se borra al guardar). */
  const removeYear = useCallback((year: number) => {
    setPrices((prev) => Object.fromEntries(Object.entries(prev).map(([id, row]) => [id, { ...row, [year]: "" }])));
    setYears((prev) => prev.filter((y) => y !== year));
  }, []);

  /** Guarda tarifas por año y volumen de cada ruta. Avisa con un toast si algo falló. */
  const saveTargets = useCallback(async () => {
    if (!clientId) return;
    const num = (v: string | undefined) => {
      const n = v?.trim() ? parseMxn(v) : null;
      return n != null && !isNaN(n) ? n : null;
    };
    // Todos los años que llegaron a existir (los quitados se mandan vacíos para borrarse).
    const allYears = new Set<number>(years);
    for (const row of Object.values(prices)) for (const y of Object.keys(row)) allYears.add(Number(y));
    const priceRows = routes.flatMap((r) => [...allYears].map((year) => ({ clientRouteId: r.clientRouteId, year, target: num(prices[r.clientRouteId]?.[year]) })));
    try {
      const results = await Promise.all([
        fetch(`/api/clients/${clientId}/route-prices`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prices: priceRows }),
        }),
        ...routes.map((route) => {
          const rawVolume = volumes[route.clientRouteId]?.trim();
          const parsedVolume = rawVolume ? Math.round(Number(rawVolume)) : null;
          return fetch(clientRoutesEndpoint(clientId), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clientRouteId: route.clientRouteId,
              target: num(prices[route.clientRouteId]?.[current]),
              weeklyVolume: parsedVolume != null && !isNaN(parsedVolume) ? parsedVolume : null,
            }),
          });
        }),
      ]);
      if (!results.every((r) => r.ok)) toast.error("No se pudieron guardar algunas tarifas.");
    } catch {
      toast.error("No se pudieron guardar las tarifas.");
    }
  }, [clientId, routes, prices, years, volumes, current]);

  /** Le quita la ruta al cliente (pregunta antes en la tarjeta). */
  const removeRoute = useCallback(
    async (clientRouteId: string) => {
      if (!clientId) return false;
      const res = await fetch(`${clientRoutesEndpoint(clientId)}?clientRouteId=${encodeURIComponent(clientRouteId)}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("No se pudo quitar la ruta.");
        return false;
      }
      setRoutes((prev) => prev.filter((r) => r.clientRouteId !== clientRouteId));
      toast.success("Ruta quitada del cliente.");
      return true;
    },
    [clientId]
  );

  return { routes, routesLoaded, prices, years, current, volumes, setPrice, setVolume, addYearWithIncrease, removeYear, reload, saveTargets, removeRoute };
}

type Editor = ReturnType<typeof useClientRoutesEditor>;

/** Ruta, una columna por año, volumen, estado y quitar. */
function gridTemplate(yearCount: number) {
  return ["minmax(200px,2fr)", ...Array(yearCount).fill("minmax(120px,1fr)"), "minmax(90px,1fr)", "minmax(80px,1fr)", "40px"].join(" ");
}

/** Tarjeta con la tarifa de cada año y el volumen semanal de cada ruta asignada. */
export function ClientRoutesEditorCard({ editor }: { editor: Editor }) {
  const { routes, routesLoaded, prices, years, current, volumes, setPrice, setVolume, addYearWithIncrease, removeYear, removeRoute } = editor;
  const confirm = useConfirm();
  const unitTypes = useUnitTypes();
  const unitTypeLabel = useMemo(() => {
    const map: Record<string, string> = {};
    for (const ut of unitTypes) map[ut.value] = ut.label;
    return map;
  }, [unitTypes]);
  const [search, setSearch] = useState("");
  const [unit, setUnit] = useState("");
  const [increaseOpen, setIncreaseOpen] = useState(false);
  const [percent, setPercent] = useState("");

  const unitOptions = useMemo(
    () => [...new Set(routes.map((r) => r.unitType))].map((u) => ({ value: u, label: unitTypeLabel[u] ?? u })).sort((a, b) => a.label.localeCompare(b.label, "es")),
    [routes, unitTypeLabel]
  );
  const shown = useMemo(
    () => sortRoutes(routes.filter((r) => (!unit || r.unitType === unit) && matchesRouteSearch(r, search))),
    [routes, unit, search]
  );

  if (!routesLoaded || routes.length === 0) return null;

  const lastYear = years[years.length - 1];
  function applyIncrease() {
    const p = Number(percent.replace(",", "."));
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      toast.error("Escribe un porcentaje entre 0 y 100.");
      return;
    }
    const next = addYearWithIncrease(p);
    toast.success(`Se armó ${next} con ${p}% sobre ${lastYear}. Revisa y guarda los cambios.`);
    setIncreaseOpen(false);
    setPercent("");
  }

  return (
    <FormSection
      icon={RouteIcon}
      title={`Tarifas y volumen por ruta (${routes.length})`}
      description={`Lo acordado con el cliente en cada ruta, por año. En los embarques se propone la tarifa de ${current}.`}
      aside={
        <Button type="button" variant="outline" size="sm" onClick={() => setIncreaseOpen((o) => !o)}>
          <Percent className="size-4" />
          Aumento anual
        </Button>
      }
      className="p-0 sm:p-0"
    >
      {increaseOpen && (
        <div className="mx-4 mt-4 flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-row sm:items-end">
          <div className="w-full space-y-1.5 sm:w-60">
            <Label htmlFor="increase-pct" className="flex items-center gap-1.5">
              Aumento para {lastYear + 1} (%)
              <InfoHint>
                Crea la columna {lastYear + 1} con las tarifas de {lastYear} más ese porcentaje. Puedes ajustar cualquier tarifa antes de guardar.
              </InfoHint>
            </Label>
            <Input
              id="increase-pct"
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
      )}
      <div className="pt-4">
        <RouteFilterBar search={search} onSearch={setSearch} unit={unit} onUnit={setUnit} unitOptions={unitOptions} />
      </div>
      {shown.length === 0 && <p className="text-muted-foreground px-4 pb-4 text-sm">Ninguna ruta coincide con la búsqueda.</p>}
      <div className="space-y-0">
        {groupByUnitType(shown).map(([ut, items]) => (
          <div key={ut}>
            <div className="border-b bg-muted/60 px-4 py-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{unitTypeLabel[ut] ?? ut}</span>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-160">
                <div
                  className="grid gap-x-4 border-b bg-muted/20 px-4 py-1.5 text-xs font-medium text-muted-foreground"
                  style={{ gridTemplateColumns: gridTemplate(years.length) }}
                >
                  <span>Ruta</span>
                  {years.map((y) => (
                    <span key={y} className="flex items-center gap-1">
                      Tarifa {y}
                      {y > current && (
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`Quitar las tarifas de ${y}`}
                          onClick={async () => {
                            if (await confirm(removeItem(`las tarifas de ${y} de todas las rutas`))) removeYear(y);
                          }}
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </span>
                  ))}
                  <span>Vol/sem</span>
                  <span>Estado</span>
                  <span className="sr-only">Quitar</span>
                </div>
                {items.map((route) => (
                  <div
                    key={route.clientRouteId}
                    className="grid gap-x-4 items-center border-b px-4 py-3 last:border-0 transition-colors hover:bg-blue-50"
                    style={{ gridTemplateColumns: gridTemplate(years.length) }}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {route.origin} → {route.destination}
                      </p>
                      {route.destinationState && <p className="text-muted-foreground text-xs truncate">{route.destinationState}</p>}
                    </div>
                    {years.map((y) => (
                      <div key={y} className="flex items-center gap-1">
                        <span className="text-muted-foreground text-xs shrink-0">$</span>
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={prices[route.clientRouteId]?.[y] ?? ""}
                          onChange={(e) => setPrice(route.clientRouteId, y, e.target.value)}
                          className="h-7 w-28 text-xs"
                          aria-label={`Tarifa ${y} ${route.origin} → ${route.destination}`}
                        />
                      </div>
                    ))}
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={volumes[route.clientRouteId] ?? ""}
                      onChange={(e) => setVolume(route.clientRouteId, e.target.value)}
                      className="h-7 w-20 text-xs"
                      aria-label={`Volumen semanal ${route.origin} → ${route.destination}`}
                    />
                    <Badge variant={ROUTE_STATUS_VARIANT[route.status] ?? "outline"} className="text-xs">
                      {ROUTE_STATUS_LABELS[route.status as keyof typeof ROUTE_STATUS_LABELS] ?? route.status}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Quitar ${route.origin} → ${route.destination}`}
                      onClick={async () => {
                        if (await confirm(removeItem(`la ruta ${route.origin} → ${route.destination} de este cliente`, true))) await removeRoute(route.clientRouteId);
                      }}
                    >
                      <Trash2 className="text-destructive size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </FormSection>
  );
}
