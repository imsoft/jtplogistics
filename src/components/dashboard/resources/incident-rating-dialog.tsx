"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StarInput } from "@/components/ui/star-rating";
import { Textarea } from "@/components/ui/textarea";
import { SAVE_CHANGES, useConfirm } from "@/components/ui/confirm-provider";
import { useIncidentTypes } from "@/hooks/use-incident-types";
import { incidentBadgeClass } from "@/lib/constants/incident-colors";
import { monthKeyOf, monthLabel } from "@/lib/carrier-evaluation";

/** El embarque sobre el que se registra la incidencia y se califica al transportista. */
export interface IncidentRatingTarget {
  id: string;
  eco: string | null;
  legalName: string | null;
  /** Fechas (ISO) para saber a qué mes cuenta la calificación. */
  pickupDate: string | null;
  deliveryDate: string | null;
  createdAt: string;
  /** "si", "no" o vacío, y los tipos marcados. */
  incident: string | null;
  incidentTypes: string[];
}

interface Props {
  target: IncidentRatingTarget | null;
  /** Catálogo: incidencia operativa (embarques) o financiera (finanzas). */
  scope: "operativa" | "financiera";
  /** Guarda la incidencia; lanza Error con el motivo si no se pudo. */
  saveIncident: (incident: string, types: string[]) => Promise<void>;
  /** Por qué no se puede cambiar la incidencia (null = sí se puede). */
  incidentLocked?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

type Mine = { stars: number; comment: string | null } | null;

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v) => b.includes(v));

/**
 * Desde la tabla, sin abrir el embarque: marcar si hubo incidencia, de qué
 * tipos (varios) y calificar al transportista. La calificación es la
 * evaluación mensual de quien está en sesión, la misma de "Evaluación mensual".
 */
export function IncidentRatingDialog({ target, scope, saveIncident, incidentLocked = null, onClose, onSaved }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {target && <Body key={target.id} target={target} scope={scope} saveIncident={saveIncident} incidentLocked={incidentLocked} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ target, scope, saveIncident, incidentLocked, onClose, onSaved }: Omit<Props, "target"> & { target: IncidentRatingTarget }) {
  const types = useIncidentTypes(scope);
  const confirm = useConfirm();
  const initialIncident = (target.incident ?? "").trim().toLowerCase();
  const [incident, setIncident] = useState(initialIncident);
  const [picked, setPicked] = useState<string[]>(target.incidentTypes);
  const [busy, setBusy] = useState(false);

  // La calificación cuenta para el mes del embarque (recolección; si no, entrega o captura).
  const month = monthKeyOf(new Date(target.pickupDate ?? target.deliveryDate ?? target.createdAt));
  const legalName = target.legalName?.trim() ?? "";
  // undefined = cargando; "denied" = su rol no evalúa.
  const [mine, setMine] = useState<Mine | "denied" | undefined>(legalName ? undefined : null);
  const [department, setDepartment] = useState("");
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");

  useEffect(() => {
    if (!legalName) return;
    let alive = true;
    fetch(`/api/carrier-evaluations/monthly/mine?legalName=${encodeURIComponent(legalName)}&month=${month}`)
      .then(async (r) => {
        if (!alive) return;
        if (!r.ok) {
          setMine("denied");
          return;
        }
        const d = (await r.json()) as { mine: Mine; department: string };
        if (!alive) return;
        setMine(d.mine);
        setDepartment(d.department);
        setStars(d.mine?.stars ?? 0);
        setComment(d.mine?.comment ?? "");
      })
      .catch(() => alive && setMine("denied"));
    return () => {
      alive = false;
    };
  }, [legalName, month]);

  const saved = mine && mine !== "denied" ? mine : null;
  const incidentDirty = !incidentLocked && (incident !== initialIncident || !sameList(incident === "si" ? picked : [], target.incidentTypes));
  const ratingDirty = mine !== undefined && mine !== "denied" && stars > 0 && (stars !== (saved?.stars ?? 0) || comment.trim() !== (saved?.comment ?? ""));
  const dirty = incidentDirty || ratingDirty;

  async function save() {
    // Cambiar algo que ya estaba guardado pide confirmación.
    if ((initialIncident || saved) && !(await confirm(SAVE_CHANGES))) return;
    setBusy(true);
    try {
      if (incidentDirty) await saveIncident(incident, incident === "si" ? picked : []);
      if (ratingDirty) {
        const res = await fetch("/api/carrier-evaluations/monthly", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ legalName, month, stars, comment }),
        });
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo guardar la calificación.");
      }
      toast.success(incidentDirty && ratingDirty ? "Incidencia y calificación guardadas." : incidentDirty ? "Incidencia guardada." : "Calificación guardada.");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
      // Lo que sí se haya guardado debe verse al cerrar.
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  const yesNo = (value: string, label: string) => (
    <Button type="button" size="sm" variant={incident === value ? "default" : "outline"} aria-pressed={incident === value} disabled={busy || Boolean(incidentLocked)} onClick={() => setIncident(incident === value ? "" : value)}>
      {label}
    </Button>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Incidencias y calificación{target.eco ? ` · ${target.eco}` : ""}</DialogTitle>
        <DialogDescription>{legalName || "Sin transportista asignado"}</DialogDescription>
      </DialogHeader>

      <div className="space-y-5">
        <section className="space-y-2">
          <p className="text-sm font-semibold">{scope === "financiera" ? "Incidencia financiera" : "Incidencia"}</p>
          <div className="flex gap-2">
            {yesNo("si", "Sí hubo")}
            {yesNo("no", "No hubo")}
          </div>
          {incident === "si" && (
            <div>
              <p className="text-muted-foreground mb-2 text-xs">Tipos de incidencia (puedes marcar varios):</p>
              <div className="flex flex-wrap gap-2">
                {types.map((t) => {
                  const on = picked.includes(t.value);
                  return (
                    <button
                      key={t.value}
                      type="button"
                      aria-pressed={on}
                      disabled={busy || Boolean(incidentLocked)}
                      onClick={() => setPicked(on ? picked.filter((v) => v !== t.value) : [...picked, t.value])}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                        on ? `border-transparent ${incidentBadgeClass(t.color)}` : "text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {on && <Check className="size-3.5" aria-hidden />}
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {incidentLocked && <p className="text-muted-foreground text-xs">{incidentLocked}</p>}
        </section>

        <section className="space-y-2 border-t pt-4">
          <p className="text-sm font-semibold">Calificar al transportista</p>
          {!legalName ? (
            <p className="text-muted-foreground text-sm">Este embarque no tiene transportista: asígnalo para poder calificarlo.</p>
          ) : mine === undefined ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : mine === "denied" ? (
            <p className="text-muted-foreground text-sm">Tu usuario no evalúa transportistas.</p>
          ) : (
            <>
              <StarInput value={stars} onChange={setStars} disabled={busy} />
              <div className="space-y-1.5">
                <Label htmlFor="incident-rating-comment">Comentario</Label>
                <Textarea id="incident-rating-comment" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} disabled={busy} />
              </div>
              <p className="text-muted-foreground text-xs">
                Es tu evaluación de {monthLabel(month)}
                {department ? ` como ${department}` : ""}: una por transportista y mes, se promedia con la de los demás.
                {saved ? " Ya lo habías calificado; aquí la puedes cambiar." : ""}
              </p>
            </>
          )}
        </section>
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
          Cancelar
        </Button>
        <Button type="button" onClick={save} disabled={busy || !dirty}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
