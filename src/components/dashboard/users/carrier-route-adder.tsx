"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/app-select";
import { useUnitTypes } from "@/hooks/use-unit-types";
import { formatMxnLive, parseMxn } from "@/lib/utils";
import type { Route } from "@/types/route.types";

/**
 * JTP le asigna una ruta al proveedor con su costo (las que se le mandan por
 * WhatsApp). Se elige de todo el catálogo, esté activa o no.
 */
export function CarrierRouteAdder({ carrierId }: { carrierId: string }) {
  const router = useRouter();
  const unitTypes = useUnitTypes();
  const [routes, setRoutes] = useState<Route[]>([]);
  const [unitType, setUnitType] = useState("");
  const [origin, setOrigin] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [cost, setCost] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/routes")
      .then((r) => (r.ok ? r.json() : []))
      .then((d: Route[]) => setRoutes(Array.isArray(d) ? d : []))
      .catch(() => setRoutes([]));
  }, []);

  /** Tipos de unidad que ofrece una ruta. */
  const typesOf = (r: Route) => (r.unitTargets?.length ? r.unitTargets.map((u) => u.unitType) : [r.unitType]);
  const byAlpha = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "es");

  // Paso a paso: tipo de unidad → origen → destino (cada lista según lo anterior).
  const unitOptions = useMemo(() => {
    const values = new Set(routes.flatMap(typesOf));
    return [...values].map((v) => ({ value: v, label: unitTypes.find((t) => t.value === v)?.label ?? v })).sort(byAlpha);
  }, [routes, unitTypes]);
  const withUnit = useMemo(() => routes.filter((r) => unitType && typesOf(r).includes(unitType)), [routes, unitType]);
  const originOptions = useMemo(
    () => [...new Set(withUnit.map((r) => r.origin))].map((o) => ({ value: o, label: o })).sort(byAlpha),
    [withUnit]
  );
  const destinationOptions = useMemo(
    () =>
      withUnit
        .filter((r) => r.origin === origin)
        .map((r) => ({ value: r.id, label: `${r.destination}${r.destinationState ? ` (${r.destinationState})` : ""}` }))
        .sort(byAlpha),
    [withUnit, origin]
  );

  async function add() {
    if (!unitType || !destinationId) {
      toast.error("Elige el tipo de unidad, el origen y el destino.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/carriers/${carrierId}/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routeId: destinationId, unitType, carrierTarget: parseMxn(cost) ?? null }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error ?? "No se pudo agregar.");
      toast.success("Ruta agregada al proveedor.");
      // Se queda el tipo de unidad y el origen: lo común es agregar varios destinos seguidos.
      setDestinationId("");
      setCost("");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo agregar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="text-sm font-semibold">Agregar ruta al proveedor</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_160px_auto] lg:items-end">
        <div className="space-y-1.5">
          <Label>Tipo de unidad</Label>
          <AppSelect
            value={unitType}
            onValueChange={(v) => {
              setUnitType(v);
              setOrigin("");
              setDestinationId("");
            }}
            options={unitOptions}
            className="w-full"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Origen</Label>
          <AppSelect
            value={origin}
            onValueChange={(v) => {
              setOrigin(v);
              setDestinationId("");
            }}
            options={originOptions}
            disabled={!unitType}
            className="w-full"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Destino</Label>
          <AppSelect value={destinationId} onValueChange={setDestinationId} options={destinationOptions} disabled={!origin} className="w-full" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cr-cost">Costo ($)</Label>
          <Input id="cr-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(formatMxnLive(e.target.value))} className="w-full" />
        </div>
        <Button onClick={add} disabled={saving || !destinationId}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Agregar
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        El proveedor la ve en su panel aunque la ruta esté inactiva. El costo se puede dejar vacío para que él lo capture.
      </p>
    </div>
  );
}
