import { adminHandler } from "@/lib/api-handler";
import { logAudit } from "@/lib/audit-log";
import { importShipmentSheets } from "@/lib/shipment-import-server";
import type { CellValue } from "@/lib/shipment-import";

const MAX_ROWS = 5000;

/**
 * Importa embarques del Excel (el navegador manda las hojas ya leídas).
 * `dryRun: true` solo regresa el resumen; sin él, guarda los nuevos.
 */
export function POST(request: Request) {
  return adminHandler(async (session) => {
    const body = (await request.json().catch(() => null)) as { sheets?: unknown; dryRun?: unknown } | null;
    const sheets = Array.isArray(body?.sheets) ? body.sheets : null;
    const valid =
      sheets?.every(
        (s) => s && typeof s.name === "string" && Array.isArray(s.rows) && s.rows.every((r: unknown) => Array.isArray(r)),
      ) ?? false;
    if (!sheets || !valid) return Response.json({ error: "Archivo no válido." }, { status: 400 });
    const totalRows = sheets.reduce((n: number, s: { rows: unknown[] }) => n + s.rows.length, 0);
    if (totalRows > MAX_ROWS) return Response.json({ error: `El archivo trae más de ${MAX_ROWS} filas.` }, { status: 400 });

    const dryRun = body?.dryRun !== false;
    const summary = await importShipmentSheets(sheets as { name: string; rows: CellValue[][] }[], { dryRun });
    if (summary.sheets.length === 0) {
      return Response.json({ error: "No se encontró ninguna hoja con las columnas ECO y CLIENTE." }, { status: 400 });
    }

    if (!dryRun && summary.created > 0) {
      void logAudit({
        resource: "shipment",
        resourceId: "import",
        resourceLabel: `Importación de Excel: ${summary.created} embarques (${summary.sheets.map((s) => s.name).join(", ")})`,
        action: "created",
        userId: session.user.id,
        userName: session.user.name,
      });
    }
    return Response.json(summary);
  });
}
