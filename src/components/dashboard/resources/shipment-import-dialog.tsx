"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CellValue } from "@/lib/shipment-import";

interface Summary {
  created: number;
  toCreate: number;
  skippedExisting: number;
  skippedEmpty: number;
  warnings: string[];
  sheets: { name: string; rows: number }[];
}

type Sheet = { name: string; rows: CellValue[][] };

/** Lee todas las hojas del Excel en el navegador (fechas como Date, fórmulas por su resultado). */
async function readWorkbook(file: File): Promise<Sheet[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  return wb.worksheets.map((sheet) => {
    const rows: CellValue[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      rows.push(
        (row.values as unknown[]).slice(1).map((v): CellValue => {
          if (v === null || v === undefined) return null;
          if (v instanceof Date || typeof v === "number" || typeof v === "string" || typeof v === "boolean") return v;
          const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
          if (o.richText) return o.richText.map((t) => t.text).join("");
          if (o.result !== undefined) return o.result as CellValue;
          if (o.text !== undefined) return String(o.text);
          return String(v);
        }),
      );
    });
    return { name: sheet.name, rows };
  });
}

/** Botón + diálogo para subir el Excel mensual de embarques. */
export function ShipmentImportButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="w-full sm:w-fit" onClick={() => setOpen(true)}>
        <FileSpreadsheet className="size-4" />
        Importar Excel
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">{open && <ImportForm onClose={() => setOpen(false)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function ImportForm({ onClose }: { onClose: () => void }) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send(data: Sheet[], dryRun: boolean): Promise<Summary> {
    const res = await fetch("/api/admin/shipments/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheets: data, dryRun }),
    });
    const d = (await res.json().catch(() => ({}))) as Summary & { error?: string };
    if (!res.ok) throw new Error(d.error ?? "No se pudo leer el archivo.");
    return d;
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setSummary(null);
    setFileName(file.name);
    try {
      const data = await readWorkbook(file);
      setSummary(await send(data, true));
      setSheets(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo leer el archivo.");
      setFileName(null);
      setSheets(null);
    } finally {
      setReading(false);
    }
  }

  async function confirm() {
    if (!sheets) return;
    setBusy(true);
    try {
      const d = await send(sheets, false);
      toast.success(`${d.created} embarques importados.`);
      onClose();
      window.location.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo importar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Importar embarques desde Excel</DialogTitle>
        <DialogDescription>
          Sube el Excel mensual (.xlsx) con las columnas ECO, CLIENTE, ORIGEN, DESTINO… Se lee cada hoja; los ECO que ya están en el
          sistema no se tocan y los embarques nuevos entran como entregados.
        </DialogDescription>
      </DialogHeader>

      <div className="max-h-[60vh] space-y-4 overflow-y-auto px-1">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" disabled={reading || busy} asChild>
            <label className="cursor-pointer">
              {reading ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
              {fileName ? "Elegir otro archivo" : "Elegir archivo"}
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                disabled={reading || busy}
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </Button>
          {fileName && <span className="text-muted-foreground truncate text-sm">{fileName}</span>}
        </div>

        {summary && (
          <div className="space-y-3 text-sm">
            <div className="divide-y rounded-md border">
              {summary.sheets.map((s) => (
                <div key={s.name} className="flex justify-between px-3 py-2">
                  <span>{s.name}</span>
                  <span className="font-semibold tabular-nums">{s.rows} nuevos</span>
                </div>
              ))}
            </div>
            <p>
              <span className="font-semibold">{summary.toCreate}</span> embarques por importar.
              {summary.skippedExisting > 0 && (
                <span className="text-muted-foreground"> {summary.skippedExisting} ya estaban en el sistema (no se tocan).</span>
              )}
              {summary.skippedEmpty > 0 && (
                <span className="text-muted-foreground"> {summary.skippedEmpty} filas solo con ECO se saltan.</span>
              )}
            </p>
            {summary.warnings.length > 0 && (
              <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="mb-1 font-semibold">Revisa antes de importar</p>
                <ul className="list-disc space-y-0.5 pl-5 text-xs">
                  {summary.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Cancelar
        </Button>
        <Button onClick={confirm} disabled={busy || !summary || summary.toCreate === 0}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          Importar {summary?.toCreate ?? 0}
        </Button>
      </DialogFooter>
    </>
  );
}
