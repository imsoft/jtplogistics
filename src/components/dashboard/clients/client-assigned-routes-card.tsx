"use client";

import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CardListSkeleton } from "@/components/ui/skeletons";
import { useUnitTypes } from "@/hooks/use-unit-types";
import { ROUTE_STATUS_LABELS } from "@/lib/constants/route-status";
import { formatMxn } from "@/lib/utils";
import { priceForYear, tariffYear, yearsOf } from "@/lib/client-route-prices";
import { type AssignedRoute, ROUTE_STATUS_VARIANT, groupByUnitType, matchesRouteSearch, sortRoutes } from "./client-routes";
import { ClientTariffButton, RouteFilterBar } from "./client-tariff";

/**
 * Tarjeta de solo lectura con las rutas asignadas a un cliente (perfil): en
 * orden alfabético, con buscador, una columna de tarifa por año y el botón del
 * tarifario en PDF.
 */
export function ClientAssignedRoutesCard({
  routes,
  loaded,
  canAssign,
  client,
}: {
  routes: AssignedRoute[];
  loaded: boolean;
  /** Si quien mira puede asignar rutas, el vacío le dice cómo. */
  canAssign: boolean;
  /** Con él aparece el botón del tarifario. */
  client?: { id: string; name: string; contactName: string | null; phone: string | null; email: string | null };
}) {
  const unitTypes = useUnitTypes();
  const unitTypeLabel = useMemo(() => {
    const map: Record<string, string> = {};
    for (const ut of unitTypes) map[ut.value] = ut.label;
    return map;
  }, [unitTypes]);
  const [search, setSearch] = useState("");
  const [unit, setUnit] = useState("");

  const current = tariffYear();
  const years = useMemo(() => yearsOf(routes.map((r) => ({ prices: r.prices ?? [] })), current), [routes, current]);
  const unitOptions = useMemo(
    () => [...new Set(routes.map((r) => r.unitType))].map((u) => ({ value: u, label: unitTypeLabel[u] ?? u })).sort((a, b) => a.label.localeCompare(b.label, "es")),
    [routes, unitTypeLabel]
  );
  const shown = useMemo(
    () => sortRoutes(routes.filter((r) => (!unit || r.unitType === unit) && matchesRouteSearch(r, search))),
    [routes, unit, search]
  );

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Rutas asignadas {loaded && `(${routes.length})`}
        </CardTitle>
        {client && loaded && routes.length > 0 && <ClientTariffButton client={client} routes={routes} years={years} unitTypeLabel={unitTypeLabel} />}
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {!loaded ? (
          <CardListSkeleton cards={2} lines={1} className="px-4 pb-4" />
        ) : routes.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed mx-4 mb-4 p-4 text-center text-sm">
            {canAssign
              ? 'No hay rutas asignadas. Usa el botón "Seleccionar rutas" para asignarlas.'
              : "No hay rutas asignadas."}
          </p>
        ) : (
          <>
            <RouteFilterBar search={search} onSearch={setSearch} unit={unit} onUnit={setUnit} unitOptions={unitOptions} />
            {shown.length === 0 && <p className="text-muted-foreground px-4 pb-4 text-sm">Ninguna ruta coincide con la búsqueda.</p>}
            <div className="space-y-0">
              {groupByUnitType(shown).map(([ut, items]) => (
                <div key={ut}>
                  <div className="border-b bg-muted/60 px-4 py-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {unitTypeLabel[ut] ?? ut}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <div className="min-w-165">
                      <div className={`grid gap-x-6 border-b bg-muted/20 px-4 py-1.5 text-xs font-medium text-muted-foreground`} style={{ gridTemplateColumns: gridTemplate(years.length) }}>
                        <span>Ruta</span>
                        {years.map((y) => (
                          <span key={y}>Tarifa {y}</span>
                        ))}
                        <span>Vol/sem</span>
                        <span>Creado por</span>
                        <span>Estado</span>
                      </div>
                      {items.map((route) => (
                        <div
                          key={route.clientRouteId}
                          className="grid gap-x-6 items-center border-b px-4 py-3 last:border-0 transition-colors hover:bg-blue-50"
                          style={{ gridTemplateColumns: gridTemplate(years.length) }}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {route.origin} → {route.destination}
                            </p>
                            {route.destinationState && (
                              <p className="text-muted-foreground text-xs truncate">{route.destinationState}</p>
                            )}
                          </div>
                          {years.map((y) => {
                            const v = priceForYear(route.prices ?? [], y, y === current ? route.clientTarget : null);
                            return (
                              <span key={y} className="text-xs text-muted-foreground whitespace-nowrap">
                                {v != null ? `$${formatMxn(v)}` : "—"}
                              </span>
                            );
                          })}
                          <span className="text-xs text-muted-foreground whitespace-nowrap">
                            {route.weeklyVolume != null ? route.weeklyVolume : "—"}
                          </span>
                          <span className="text-xs text-muted-foreground whitespace-nowrap truncate">
                            {route.createdByName ?? "—"}
                          </span>
                          <Badge variant={ROUTE_STATUS_VARIANT[route.status] ?? "outline"} className="text-xs">
                            {ROUTE_STATUS_LABELS[route.status as keyof typeof ROUTE_STATUS_LABELS] ?? route.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Ruta, una columna por año, volumen, creador y estado. */
function gridTemplate(yearCount: number) {
  return ["minmax(200px,2fr)", ...Array(yearCount).fill("minmax(90px,1fr)"), "minmax(70px,1fr)", "minmax(110px,1fr)", "minmax(80px,1fr)"].join(" ");
}
