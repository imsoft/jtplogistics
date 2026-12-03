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
  const [routeId, setRouteId] = useState("");
  const [unitType, setUnitType] = useState("");
  const [cost, setCost] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/routes")
      .then((r) => (r.ok ? r.json() : []))
      .then((d: Route[]) => setRoutes(Array.isArray(d) ? d : []))
      .catch(() => setRoutes([]));
  }, []);

  const routeOptions = useMemo(
    () =>
      routes
        .map((r) => ({ value: r.id, label: `${r.origin} → ${r.destination}${r.destinationState ? ` (${r.destinationState})` : ""}` }))
        .sort((a, b) => a.label.localeCompare(b.label, "es")),
    [routes]
  );
  const route = routes.find((r) => r.id === routeId);
  const unitOptions = useMemo(() => {
    const values = route ? (route.unitTargets?.length ? route.unitTargets.map((u) => u.unitType) : [route.unitType]) : [];
    return values.map((v) => ({ value: v, label: unitTypes.find((t) => t.value === v)?.label ?? v }));
  }, [route, unitTypes]);

  async function add() {
    if (!routeId || !unitType) {
      toast.error("Elige la ruta y el tipo de unidad.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/carriers/${carrierId}/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routeId, unitType, carrierTarget: parseMxn(cost) ?? null }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error ?? "No se pudo agregar.");
      toast.success("Ruta agregada al proveedor.");
      setRouteId("");
      setUnitType("");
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
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label>Ruta</Label>
          <AppSelect
            value={routeId}
            onValueChange={(v) => {
              setRouteId(v);
              const r = routes.find((x) => x.id === v);
              const types = r ? (r.unitTargets?.length ? r.unitTargets.map((u) => u.unitType) : [r.unitType]) : [];
              setUnitType(types.length === 1 ? types[0] : "");
            }}
            options={routeOptions}
            className="w-full"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Tipo de unidad</Label>
          <AppSelect value={unitType} onValueChange={setUnitType} options={unitOptions} disabled={!route} className="w-full" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cr-cost">Costo ($)</Label>
          <Input
            id="cr-cost"
            inputMode="decimal"
            value={cost}
            onChange={(e) => setCost(formatMxnLive(e.target.value))}
            className="w-full"
          />
        </div>
        <Button onClick={add} disabled={saving || !routeId || !unitType}>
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
