"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { AppSelect } from "@/components/ui/app-select";
import type { CarrierRating } from "@/app/api/admin/carriers/ratings/route";
import { useConfirm } from "@/components/ui/confirm-provider";
import { StarInput, StarRating } from "@/components/ui/star-rating";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MonthlyEvaluations, OverallCard, saveMonthEvaluation } from "@/components/dashboard/evaluations/evaluations-view";
import type { CarrierEvaluations } from "@/lib/carrier-evaluation-server";
import { MonthlyEvaluationBoard } from "@/components/dashboard/evaluations/monthly-evaluation-board";

// ── Score bar ────────────────────────────────────────────────────────────────

function ScoreBar({ label, value, color }: { label: string; value: number | null; color: string }) {
  if (value === null) {
    return (
      <div className="space-y-0.5">
        <div className="flex justify-between text-[10px] text-muted-foreground">
          <span>{label}</span>
          <span>N/A</span>
        </div>
        <div className="h-1.5 rounded-full bg-muted" />
      </div>
    );
  }
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>{label}</span>
        <span>{value}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

// ── Score badge ──────────────────────────────────────────────────────────────

function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) {
    return <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-600">Sin embarques</span>;
  }
  const color =
    score >= 90 ? "bg-green-100 text-green-800" :
    score >= 75 ? "bg-blue-100 text-blue-800" :
    score >= 58 ? "bg-amber-100 text-amber-800" :
    "bg-red-100 text-red-800";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${color}`}>
      {score}
    </span>
  );
}

// ── Carrier card ─────────────────────────────────────────────────────────────

type ManualPatch = Pick<
  CarrierRating,
  "manualStars" | "manualNotes" | "manualRatedByName" | "manualRatedAt"
>;

function ManualRatingEditor({
  carrier,
  onSaved,
}: {
  carrier: CarrierRating;
  onSaved: (legalName: string, patch: ManualPatch) => void;
}) {
  const [stars, setStars] = useState(carrier.manualStars ?? 0);
  const [notes, setNotes] = useState(carrier.manualNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  const dirty =
    stars !== (carrier.manualStars ?? 0) ||
    notes.trim() !== (carrier.manualNotes ?? "");

  async function handleSave() {
    if (stars < 1) {
      setError("Selecciona de 1 a 5 estrellas.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/carriers/manual-rating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ legalName: carrier.legalName, stars, notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "No se pudo guardar.");
        return;
      }
      onSaved(carrier.legalName, {
        manualStars: data.stars,
        manualNotes: data.notes,
        manualRatedByName: data.ratedByName,
        manualRatedAt: data.ratedAt,
      });
    } catch {
      setError("Error de red. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  async function handleClear() {
    if (
      !(await confirm({
        title: "¿Quitar la calificación manual?",
        description: `${carrier.legalName} se quedará solo con la calificación automática; las notas que escribiste se pierden.`,
        confirmLabel: "Quitar",
        destructive: true,
      }))
    )
      return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/carriers/manual-rating", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ legalName: carrier.legalName }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "No se pudo borrar.");
        return;
      }
      setStars(0);
      setNotes("");
      onSaved(carrier.legalName, {
        manualStars: null,
        manualNotes: null,
        manualRatedByName: null,
        manualRatedAt: null,
      });
    } catch {
      setError("Error de red. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 border-t pt-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Calificación JTP (la ve el proveedor)
        </p>
        {carrier.manualRatedByName && carrier.manualRatedAt && (
          <span className="text-[10px] text-muted-foreground truncate">
            {carrier.manualRatedByName} ·{" "}
            {new Date(carrier.manualRatedAt).toLocaleDateString("es-MX", {
              day: "numeric",
              month: "short",
            })}
          </span>
        )}
      </div>

      <StarInput value={stars} onChange={setStars} disabled={saving} />

      <Textarea
        rows={2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        className="resize-none text-sm"
        disabled={saving}
      />

      <p className="text-muted-foreground text-[10px]">Notas opcionales: por qué le das esta calificación. Media estrella con la mitad izquierda.</p>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex items-center gap-2">
        <Button size="sm" onClick={handleSave} disabled={saving || !dirty}>
          {saving ? "Guardando…" : carrier.manualStars ? "Actualizar" : "Calificar"}
        </Button>
        {carrier.manualStars != null && (
          <Button
            size="sm"
            variant="ghost"
            onClick={handleClear}
            disabled={saving}
            className="text-muted-foreground"
          >
            Quitar
          </Button>
        )}
      </div>
    </div>
  );
}

function CarrierCard({
  carrier,
  rank,
  onManualSaved,
  onOpenMonthly,
}: {
  carrier: CarrierRating;
  rank: number;
  onManualSaved: (legalName: string, patch: ManualPatch) => void;
  onOpenMonthly: (legalName: string) => void;
}) {
  return (
    <Card className="relative overflow-hidden transition-shadow hover:shadow-md">
      <CardContent className="px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {/* Header row */}
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-xs font-bold text-muted-foreground tabular-nums">#{rank}</span>
              <p className="font-semibold text-sm leading-tight truncate max-w-60" title={carrier.legalName}>
                {carrier.legalName}
              </p>
              <ScoreBadge score={carrier.overallScore} />
            </div>

            {/* Automatic stars + shipments count */}
            <div className="flex items-center gap-3 mb-3">
              <StarRating stars={carrier.stars} showNumber />
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Automático · {carrier.totalShipments} embarque{carrier.totalShipments !== 1 ? "s" : ""}
              </span>
            </div>
            {carrier.teamAverage !== null && (
              <div className="-mt-1.5 mb-3 flex items-center gap-3">
                <StarRating stars={carrier.generalStars} showNumber />
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Con evaluaciones del equipo · {carrier.teamAverage.toFixed(1)}
                </span>
              </div>
            )}

            {/* Score bars */}
            <div className="space-y-1.5">
              <ScoreBar
                label="Puntualidad"
                value={carrier.punctualityScore}
                color="bg-blue-500"
              />
              <ScoreBar
                label="Sin incidencias"
                value={carrier.incidentFreeScore}
                color="bg-green-500"
              />
              <ScoreBar
                label="Tasa de entrega"
                value={carrier.deliveryRateScore}
                color="bg-blue-500"
              />
            </div>
          </div>

          {/* Right side stats */}
          <div className="shrink-0 flex flex-col items-end gap-1.5 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-full bg-blue-400 inline-block" />
              {carrier.delivered} entregado{carrier.delivered !== 1 ? "s" : ""}
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-full bg-amber-400 inline-block" />
              {carrier.deliveredWithDelay} con retraso
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-full bg-red-400 inline-block" />
              {carrier.notDelivered} no entregado{carrier.notDelivered !== 1 ? "s" : ""}
            </span>
            {carrier.withIncident > 0 && (
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-gray-400 inline-block" />
                {carrier.withIncident} incidencia{carrier.withIncident !== 1 ? "s" : ""}
              </span>
            )}
          </div>
        </div>

        <Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => onOpenMonthly(carrier.legalName)}>
          <CalendarDays className="size-4" />
          Evaluaciones mensuales
        </Button>

        {/* Manual rating */}
        <ManualRatingEditor carrier={carrier} onSaved={onManualSaved} />
      </CardContent>
    </Card>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

const STAR_FILTER_OPTIONS = [
  { value: "all", label: "Todas las estrellas" },
  { value: "5", label: "★★★★★  Excelente" },
  { value: "4", label: "★★★★☆  Muy bueno" },
  { value: "3", label: "★★★☆☆  Regular" },
  { value: "2", label: "★★☆☆☆  Deficiente" },
  { value: "1", label: "★☆☆☆☆  Crítico" },
];

export default function CarrierRatingsPage() {
  const [ratings, setRatings] = useState<CarrierRating[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [starFilter, setStarFilter] = useState("all");
  const [minShipments, setMinShipments] = useState("0");
  const [monthlyFor, setMonthlyFor] = useState<string | null>(null);
  const [view, setView] = useState<"monthly" | "overall">("monthly");

  useEffect(() => {
    fetch("/api/admin/carriers/ratings")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: CarrierRating[]) => { setRatings(data); setIsLoaded(true); })
      .catch(() => setIsLoaded(true));
  }, []);

  function handleManualSaved(legalName: string, patch: ManualPatch) {
    setRatings((prev) =>
      prev.map((r) => (r.legalName === legalName ? { ...r, ...patch } : r))
    );
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = parseInt(minShipments, 10) || 0;
    return ratings.filter((r) => {
      if (q && !r.legalName.toLowerCase().includes(q)) return false;
      const shown = r.manualStars ?? r.generalStars;
      if (starFilter !== "all" && (shown === null || Math.floor(shown) !== parseInt(starFilter, 10))) return false;
      if (r.totalShipments < min) return false;
      return true;
    });
  }, [ratings, search, starFilter, minShipments]);

  // KPIs
  // El promedio solo cuenta a quienes tienen embarques.
  const scored = ratings.filter((r) => r.overallScore !== null);
  const avgScore = scored.length > 0
    ? Math.round(scored.reduce((sum, r) => sum + (r.overallScore ?? 0), 0) / scored.length)
    : null;
  const topCarriers = ratings.filter((r) => (r.manualStars ?? r.generalStars ?? 0) >= 4).length;
  const criticalCarriers = ratings.filter((r) => { const v = r.manualStars ?? r.generalStars; return v !== null && v <= 2; }).length;

  return (
    <div className="min-w-0 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild className="shrink-0">
          <Link href="/admin/dashboard/providers" aria-label="Volver a proveedores">
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <div>
          <h1 className="page-heading">Evaluación de transportistas</h1>
          <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:text-sm">
            Cada mes, cada persona de JTP evalúa a los proveedores que movieron embarques
          </p>
        </div>
      </div>

      <div className="inline-flex rounded-lg border p-1">
        {([["monthly", "Evaluación mensual"], ["overall", "Calificación general"]] as const).map(([v, label]) => (
          <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} onClick={() => setView(v)}>
            {label}
          </Button>
        ))}
      </div>

      {view === "monthly" ? (
        <MonthlyEvaluationBoard />
      ) : (
      <>
      {/* Las métricas no se capturan: salen de los embarques de cada transportista. */}
      <div className="rounded-lg border bg-muted/30 p-4 text-sm">
        <p className="font-medium">Cómo se calcula</p>
        <ul className="text-muted-foreground mt-1 list-disc space-y-0.5 pl-5 text-xs">
          <li><b>Puntualidad:</b> entregado cuenta completo, entregado con retraso la mitad y no entregado cero.</li>
          <li><b>Tasa de entrega:</b> de los embarques con entrega registrada, cuántos llegaron (a tiempo o con retraso).</li>
          <li><b>Sin incidencias:</b> el porcentaje de embarques con la incidencia en «No».</li>
          <li>Se actualizan solas al cambiar el estado y la incidencia en la tabla de embarques. Un embarque cerrado cuenta con el resultado que tuvo su entrega.</li>
          <li>La calificación automática pondera Puntualidad 40 %, Sin incidencias 30 % y Tasa de entrega 30 %. Solo cuentan los embarques con transportista registrado.</li>
          <li>Si el equipo ya lo evaluó en la Evaluación mensual, la calificación general es el promedio de sus meses (automática del mes + cada departamento); es la que sale en la lista de proveedores.</li>
          <li>«Calificación JTP», al pie de cada tarjeta, manda sobre todo lo demás: estrellas y, si quieres, una nota.</li>
        </ul>
      </div>

      {!isLoaded ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
          <Skeleton className="h-48 w-full" />
        </div>
      ) : ratings.length === 0 ? (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-8 text-center">
          No hay embarques con razón social registrada para calcular ratings.
        </p>
      ) : (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Card>
              <CardContent className="px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Transportistas</p>
                <p className="mt-1 text-2xl font-bold">{ratings.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Score promedio</p>
                <p className="mt-1 text-2xl font-bold">{avgScore ?? "—"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">4–5 estrellas</p>
                <p className="mt-1 text-2xl font-bold text-green-600">{topCarriers}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">1–2 estrellas</p>
                <p className="mt-1 text-2xl font-bold text-destructive">{criticalCarriers}</p>
              </CardContent>
            </Card>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-50">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                className="pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <AppSelect
              value={starFilter}
              onValueChange={(v) => setStarFilter(v || "all")}
              options={STAR_FILTER_OPTIONS}
              className="w-45"
            />
            <AppSelect
              value={minShipments}
              onValueChange={(v) => setMinShipments(v || "0")}
              options={[
                {value: "0", label: "Todos los proveedores"},
                {value: "1", label: "Mín. 1 embarque"},
                {value: "3", label: "Mín. 3 embarques"},
                {value: "5", label: "Mín. 5 embarques"},
                {value: "10", label: "Mín. 10 embarques"},
              ]}
              className="w-40"
            />
          </div>

          {/* Results count */}
          <p className="text-xs text-muted-foreground -mt-2">
            {filtered.length} de {ratings.length} transportista{ratings.length !== 1 ? "s" : ""}
          </p>

          {/* Cards */}
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8 rounded-lg border border-dashed">
              Ningún transportista coincide con los filtros.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((carrier) => (
                <CarrierCard
                  key={carrier.legalName}
                  carrier={carrier}
                  rank={ratings.indexOf(carrier) + 1}
                  onManualSaved={handleManualSaved}
                  onOpenMonthly={setMonthlyFor}
                />
              ))}
            </div>
          )}
        </div>
      )}

      </>
      )}

      <MonthlySheet legalName={monthlyFor} onClose={() => setMonthlyFor(null)} />
    </div>
  );
}

/** Evaluación general y mes por mes de un transportista; cada mes se puede ajustar y comentar. */
function MonthlySheet({ legalName, onClose }: { legalName: string | null; onClose: () => void }) {
  const [loaded, setLoaded] = useState<{ for: string; data: CarrierEvaluations | null } | null>(null);
  const data = loaded && loaded.for === legalName ? loaded.data : undefined;

  useEffect(() => {
    if (!legalName) return;
    fetch(`/api/admin/carriers/evaluations?legalName=${encodeURIComponent(legalName)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: CarrierEvaluations | null) => setLoaded({ for: legalName, data: d }))
      .catch(() => setLoaded({ for: legalName, data: null }));
  }, [legalName]);

  return (
    <Sheet open={legalName !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-xl">
        <SheetHeader className="border-b pr-10">
          <SheetTitle>{legalName}</SheetTitle>
          <SheetDescription>Evaluaciones mensuales. El proveedor las ve en «Mis evaluaciones», con tus comentarios.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {data === undefined ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : data === null ? (
            <p className="text-destructive text-sm">No se pudieron cargar las evaluaciones.</p>
          ) : (
            <>
              <OverallCard data={data} />
              <MonthlyEvaluations
                months={data.months}
                onSave={async (month, stars, comment) => {
                  const next = await saveMonthEvaluation(data.legalName, month, stars, comment);
                  if (next) setLoaded({ for: data.legalName, data: next });
                  return next !== null;
                }}
              />
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
