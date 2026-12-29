"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { AppSelect } from "@/components/ui/app-select";
import { MonthPicker } from "@/components/ui/month-picker";
import { StarInput, StarRating } from "@/components/ui/star-rating";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SAVE_CHANGES, removeItem, useConfirm } from "@/components/ui/confirm-provider";
import { IncidentTypeBadge, IncidentTypeBadges, shipmentIncidentTypes } from "@/components/dashboard/resources/incident-type-badge";
import { useIncidentTypes } from "@/hooks/use-incident-types";
import { monthLabel, toHalfStars } from "@/lib/carrier-evaluation";
import type { CarrierMonthRow, MonthOverview } from "@/lib/carrier-month-evaluations-server";

const API = "/api/carrier-evaluations/monthly";

type Filter = "all" | "pending" | "done" | "incidents";

/**
 * Evaluación mensual de transportistas: se elige el mes, salen los proveedores
 * que movieron embarques ese mes y cada persona de JTP los califica; el
 * promedio junta la automática con el promedio de cada departamento.
 */
export function MonthlyEvaluationBoard() {
  const [month, setMonth] = useState("");
  const [data, setData] = useState<MonthOverview | null>(null);
  /** Mes de lo que está en pantalla; distinto de `month` mientras carga. */
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const incidentTypes = useIncidentTypes();
  const loading = loadedMonth === null || loadedMonth !== month;

  useEffect(() => {
    if (loadedMonth !== null && loadedMonth === month) return;
    let cancelled = false;
    fetch(`${API}${month ? `?month=${month}` : ""}`)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json() as Promise<MonthOverview>;
      })
      .then((d) => {
        if (cancelled) return;
        // Primera carga: si el mes actual no tiene embarques, se abre el más reciente que sí.
        const latest = !month && d.carriers.length === 0 ? d.months.find((x) => x < d.month) : undefined;
        if (latest) {
          setMonth(latest);
          return;
        }
        setError(null);
        setData(d);
        setLoadedMonth(d.month);
        if (!month) setMonth(d.month);
      })
      .catch(() => {
        if (cancelled) return;
        setError("No se pudieron cargar las evaluaciones.");
        setLoadedMonth(month);
      });
    return () => {
      cancelled = true;
    };
  }, [month, loadedMonth]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.carriers.filter((c) => {
      if (q && !c.legalName.toLowerCase().includes(q)) return false;
      if (filter === "pending" && c.mine) return false;
      if (filter === "done" && !c.mine) return false;
      if (filter === "incidents" && !(c.stats?.withIncident ?? 0)) return false;
      return true;
    });
  }, [data, search, filter]);

  const current = data?.carriers.find((c) => c.legalName === open) ?? null;
  const pending = data ? data.carriers.filter((c) => !c.mine).length : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="flex flex-col gap-1.5 sm:w-48">
          <Label className="text-xs text-muted-foreground">Mes</Label>
          <MonthPicker value={month} onChange={(v) => v && setMonth(v)} className="w-full" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:min-w-60">
          <Label htmlFor="eval-search" className="text-xs text-muted-foreground">
            Buscar proveedor
          </Label>
          <div className="relative">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
            <Input id="eval-search" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5 sm:w-56">
          <Label className="text-xs text-muted-foreground">Mostrar</Label>
          <AppSelect
            value={filter}
            onValueChange={(v) => setFilter((v as Filter) || "all")}
            options={[
              { value: "all", label: "Todos" },
              { value: "pending", label: "Pendientes de evaluar por mí" },
              { value: "done", label: "Ya evaluados por mí" },
              { value: "incidents", label: "Con incidencias" },
            ]}
            className="w-full"
          />
        </div>
      </div>

      {loading && !data ? (
        <div className="space-y-3">
          <Skeleton className="h-5 w-64" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : error ? (
        <p className="text-destructive text-sm">{error}</p>
      ) : data ? (
        <>
          <p className="text-muted-foreground text-xs">
            {data.carriers.length} proveedor{data.carriers.length !== 1 ? "es" : ""} con embarques en {monthLabel(data.month)}
            {data.carriers.length > 0 && ` · te faltan ${pending} por evaluar`} · evalúas como <b>{data.myDepartment}</b>
            {loading && <Loader2 className="ml-2 inline size-3 animate-spin" />}
          </p>
          {rows.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
              {data.carriers.length === 0 ? "Ningún proveedor tuvo embarques este mes." : "Ningún proveedor coincide con la búsqueda."}
            </p>
          ) : (
            <div className="space-y-3">
              {rows.map((c) => (
                <CarrierMonthCard key={c.legalName} row={c} incidentTypes={incidentTypes} onEvaluate={() => setOpen(c.legalName)} />
              ))}
            </div>
          )}
        </>
      ) : null}

      <EvaluateSheet
        row={current}
        month={data?.month ?? month}
        department={data?.myDepartment ?? ""}
        incidentTypes={incidentTypes}
        onClose={() => setOpen(null)}
        onSaved={setData}
      />
    </div>
  );
}

type IncidentTypes = { value: string; label: string; color?: string | null }[];

function IncidentSummary({ row, incidentTypes }: { row: CarrierMonthRow; incidentTypes: IncidentTypes }) {
  const entries = Object.entries(row.incidentsByType);
  if (entries.length === 0) return <span className="text-xs text-green-700">Sin incidencias</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {entries.map(([type, n]) =>
        type === "sin_tipo" ? (
          <span key={type} className="rounded-full bg-muted px-2 py-0.5 text-xs">
            Sin tipo ({n})
          </span>
        ) : (
          <span key={type} className="inline-flex items-center gap-1 text-xs">
            <IncidentTypeBadge value={type} types={incidentTypes} />
            <span className="tabular-nums">({n})</span>
          </span>
        ),
      )}
    </span>
  );
}

function CarrierMonthCard({ row, incidentTypes, onEvaluate }: { row: CarrierMonthRow; incidentTypes: IncidentTypes; onEvaluate: () => void }) {
  const total = row.stats?.total ?? row.shipments.length;
  const incidents = row.stats?.withIncident ?? 0;
  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="space-y-2.5 px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 font-semibold">{row.legalName}</p>
          <span className="text-muted-foreground text-xs">
            {total} embarque{total !== 1 ? "s" : ""} · {incidents === 0 ? "sin incidencias" : `${incidents} con incidencia`}
          </span>
        </div>
        {incidents > 0 && <IncidentSummary row={row} incidentTypes={incidentTypes} />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="text-muted-foreground">Automática</span>
            <StarRating stars={row.autoStars} />
          </span>
          {row.departments.map((d) => (
            <span key={d.department} className="flex items-center gap-1.5">
              <span className="text-muted-foreground">{d.department}</span>
              <StarRating stars={toHalfStars(d.stars)} />
              <span className="tabular-nums">{d.stars.toFixed(1)}</span>
              {d.count > 1 && <span className="text-muted-foreground">({d.count})</span>}
            </span>
          ))}
          {row.departments.length === 0 && <span className="text-muted-foreground">Ningún departamento lo ha evaluado</span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
          <span className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground text-xs font-semibold uppercase">Promedio del mes</span>
            <StarRating stars={toHalfStars(row.average)} size="md" />
            <span className="font-bold tabular-nums">{row.average !== null ? row.average.toFixed(1) : "—"}</span>
          </span>
          <Button size="sm" variant={row.mine ? "outline" : "default"} onClick={onEvaluate}>
            {row.mine ? `Tu evaluación: ${row.mine.stars}` : "Evaluar"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function EvaluateSheet({
  row,
  month,
  department,
  incidentTypes,
  onClose,
  onSaved,
}: {
  row: CarrierMonthRow | null;
  month: string;
  department: string;
  incidentTypes: IncidentTypes;
  onClose: () => void;
  onSaved: (d: MonthOverview) => void;
}) {
  return (
    <Sheet open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-xl">
        {row && (
          <EvaluateForm
            key={`${row.legalName}:${month}`}
            row={row}
            month={month}
            department={department}
            incidentTypes={incidentTypes}
            onSaved={onSaved}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function EvaluateForm({
  row,
  month,
  department,
  incidentTypes,
  onSaved,
}: {
  row: CarrierMonthRow;
  month: string;
  department: string;
  incidentTypes: IncidentTypes;
  onSaved: (d: MonthOverview) => void;
}) {
  const [stars, setStars] = useState(row.mine?.stars ?? 0);
  const [comment, setComment] = useState(row.mine?.comment ?? "");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const dirty = stars !== (row.mine?.stars ?? 0) || comment.trim() !== (row.mine?.comment ?? "");
  const others = row.evaluations.filter((e) => e.userId !== row.mine?.userId);

  async function send(method: "PUT" | "DELETE") {
    setBusy(true);
    try {
      const res = await fetch(API, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ legalName: row.legalName, month, stars, comment }),
      });
      const d = (await res.json().catch(() => ({}))) as MonthOverview & { error?: string };
      if (!res.ok) throw new Error(d.error ?? "No se pudo guardar.");
      onSaved(d);
      if (method === "DELETE") {
        setStars(0);
        setComment("");
      }
      toast.success(method === "PUT" ? "Evaluación guardada." : "Evaluación quitada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (stars < 1) {
      toast.error("Elige de 1 a 5 estrellas.");
      return;
    }
    if (row.mine && !(await confirm(SAVE_CHANGES))) return;
    await send("PUT");
  }

  async function remove() {
    if (!(await confirm(removeItem("tu evaluación de este mes", true)))) return;
    await send("DELETE");
  }

  return (
    <>
      <SheetHeader className="border-b pr-10">
        <SheetTitle>{row.legalName}</SheetTitle>
        <SheetDescription>
          {monthLabel(month)} · evalúas como {department}
        </SheetDescription>
      </SheetHeader>
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <section className="space-y-2">
          <p className="text-sm font-semibold">Referencia del mes</p>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-md border p-2">
              <p className="text-lg font-bold">{row.stats?.total ?? row.shipments.length}</p>
              <p className="text-muted-foreground">Embarques</p>
            </div>
            <div className="rounded-md border p-2">
              <p className="text-lg font-bold">{row.stats?.withIncident ?? 0}</p>
              <p className="text-muted-foreground">Con incidencia</p>
            </div>
            <div className="rounded-md border p-2">
              <StarRating stars={row.autoStars} />
              <p className="text-muted-foreground mt-1">Automática</p>
            </div>
          </div>
          <IncidentSummary row={row} incidentTypes={incidentTypes} />
          {row.shipments.length > 0 && (
            <div className="max-h-56 divide-y overflow-y-auto rounded-md border text-xs">
              {row.shipments.map((s) => (
                <div key={s.id} className="flex items-center gap-2 px-3 py-1.5">
                  <span className="w-20 shrink-0 font-medium">{s.eco ?? "—"}</span>
                  <span className="min-w-0 flex-1 truncate" title={`${s.origin ?? ""} → ${s.destination ?? ""}`}>
                    {s.origin ?? "—"} → {s.destination ?? "—"}
                  </span>
                  <span className="text-muted-foreground shrink-0">{s.status}</span>
                  {s.incident && (shipmentIncidentTypes(s).length > 0 ? <IncidentTypeBadges values={shipmentIncidentTypes(s)} types={incidentTypes} /> : <span className="rounded-full bg-muted px-2 py-0.5">Incidencia</span>)}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2 rounded-lg border p-3">
          <p className="text-sm font-semibold">Tu evaluación</p>
          <StarInput value={stars} onChange={setStars} disabled={busy} />
          <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} disabled={busy} className="resize-none text-sm" />
          <p className="text-muted-foreground text-[11px]">
            Comentario opcional: por qué le das esta calificación. Media estrella con la mitad izquierda. Solo lo ve el equipo de JTP.
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={save} disabled={busy || !dirty || stars < 1}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              {row.mine ? "Guardar cambios" : "Guardar evaluación"}
            </Button>
            {row.mine && (
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={remove} disabled={busy}>
                Quitar
              </Button>
            )}
          </div>
        </section>

        <section className="space-y-2">
          <p className="text-sm font-semibold">Evaluaciones del equipo ({others.length})</p>
          {others.length === 0 ? (
            <p className="text-muted-foreground text-xs">Nadie más lo ha evaluado este mes.</p>
          ) : (
            <div className="divide-y rounded-md border">
              {others.map((e) => (
                <div key={e.userId} className="space-y-1 px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {e.userName} <span className="text-muted-foreground text-xs font-normal">· {e.department}</span>
                    </span>
                    <StarRating stars={e.stars} showNumber />
                  </div>
                  {e.comment && <p className="text-muted-foreground text-xs whitespace-pre-line">{e.comment}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
