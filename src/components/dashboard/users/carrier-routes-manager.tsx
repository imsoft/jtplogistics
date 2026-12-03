"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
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
  route: {
    origin: string;
    destination: string;
    target: number | null;
    description: string | null;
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

  // La columna de diferencia muestra importe y porcentaje, por eso es más ancha.
  const gridCols = readOnly
    ? "grid-cols-[1fr_120px_120px_110px_200px]"
    : "grid-cols-[1fr_120px_120px_110px_200px_48px]";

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
    <div className="overflow-x-auto">
      <div className="min-w-180">
        <div className={`grid ${gridCols} gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground`}>
          <span>Ruta</span>
          <span>Target JTP</span>
          <span>Target carrier</span>
          <span>Dif.</span>
          <span>Término y condición</span>
          {!readOnly && <span className="text-center">Acción</span>}
        </div>
        {routesToShow.map((cr) => (
          <div
            key={cr.id}
            className={`grid ${gridCols} gap-3 items-center border-b px-4 py-3 last:border-0`}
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
  );
}
