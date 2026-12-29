"use client";

import { useMemo, useState, useCallback, useEffect } from "react";
import { DataTableSkeleton } from "@/components/ui/skeletons";
import { useRouter } from "next/navigation";
import { useServerTable } from "@/hooks/use-server-table";
import { type ColumnDef } from "@tanstack/react-table";
import { DataTable, STICKY_ACTIONS_CLASS } from "@/components/ui/data-table";
import { SortableColumnHeader } from "@/components/ui/sortable-column-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/app-select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatMxn, formatPhone } from "@/lib/utils";
import { sortByEco } from "@/lib/shipment-filters";
import { formatIncidentYesNo, incidentAllowsIncidentType } from "@/lib/incident-yes-no";
import { getIncidentTypeLabel } from "@/lib/incident-type-label";
import { useIncidentTypes } from "@/hooks/use-incident-types";
import { IncidentTypeBadges, shipmentIncidentTypes } from "@/components/dashboard/resources/incident-type-badge";
import { IncidentRatingDialog } from "@/components/dashboard/resources/incident-rating-dialog";
import type { Shipment, ShipmentStatus } from "@/types/shipment.types";
import { ChevronDown, FileText, ImageDown, Loader2, MoreVertical, Star, Trash2 } from "lucide-react";
import { trackingFileName, type TrackingCard } from "@/lib/shipment-tracking";

/** Máximo de embarques en un solo seguimiento (igual que en el servidor). */
const TRACKING_MAX = 25;
import { TrackingImageDialog, type TrackingPreview } from "@/components/dashboard/resources/tracking-image-dialog";
import { SHIPMENT_STATUSES, SHIPMENT_STATUS_GROUPS } from "@/lib/shipment-statuses";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUnitTypes } from "@/hooks/use-unit-types";
import { shipmentTotal, SHIPMENT_TOTAL_FORMULA } from "@/lib/shipment-total";
import {
  downloadShipmentLetters,
  instructionLetterFromShipment,
  shipmentLetterMissing,
} from "@/components/dashboard/resources/shipment-pdf-download";
import { toast } from "sonner";
import { useCollaboratorPermissions } from "@/hooks/use-collaborator-permissions";
import { LOCK_TEXT, shipmentLockReason } from "@/lib/shipment-lock";
import { useConfirm } from "@/components/ui/confirm-provider";
import { RowDeleteDialog } from "@/components/dashboard/resources/row-delete-dialog";

function fmtDate(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("es-MX", {
    year: "numeric",
    month: "short",
    day: "numeric",
    // La fecha se guarda a medianoche UTC: en hora de México sería el día anterior.
    timeZone: "UTC",
  });
}

export const SHIPMENT_STATUS_CONFIG = Object.fromEntries(
  SHIPMENT_STATUSES.map((st) => [st.value, { label: st.label, badgeClass: st.badgeClass, rowClass: st.rowClass }])
) as Record<ShipmentStatus, { label: string; badgeClass: string; rowClass: string }>;

/**
 * Cómo se pinta el estado de un embarque. Un cerrado con incidencia se pinta
 * en ámbar (atención) para distinguirlo del cerrado limpio, que va en verde.
 */
export function shipmentStatusDisplay(status: string, incident?: string | null) {
  if (status === "returned" && incidentAllowsIncidentType(incident ?? "")) {
    return { label: "Cerrado con incidencia", badgeClass: "bg-amber-100 text-amber-800", rowClass: "bg-amber-50" };
  }
  return SHIPMENT_STATUS_CONFIG[status as ShipmentStatus] ?? { label: status, badgeClass: "", rowClass: "" };
}

const STATUS_FILTER_ALL = "all" as const;


/**
 * Estado del embarque en la tabla: con permiso de editar, un menú para
 * cambiarlo ahí mismo, también si está "sin incidencias" (sigue su curso
 * hasta cerrarse). Cerrado queda de solo lectura: se reabre desde la ficha
 * confirmando el correo.
 */
function StatusCell({
  shipment,
  canEdit,
  busy,
  onChange,
}: {
  shipment: Shipment;
  canEdit: boolean;
  busy: boolean;
  onChange: (next: ShipmentStatus) => void;
}) {
  const config = shipmentStatusDisplay(shipment.status, shipment.incident);
  const badge = (
    <Badge variant="outline" className={`whitespace-nowrap text-xs font-medium border-0 ${config.badgeClass}`}>
      {config.label}
    </Badge>
  );
  // Sin incidencias, el estado sí se cambia aquí; cerrado, solo desde su ficha.
  const lock = shipmentLockReason(shipment) === "closed" ? "closed" : null;
  if (!canEdit || lock) {
    return lock && canEdit ? <span title={`${LOCK_TEXT[lock].title}: se cambia desde su ficha.`}>{badge}</span> : badge;
  }
  return (
    // El menú vive en un portal, pero sus clics suben por React hasta la fila.
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          disabled={busy}
          aria-label={`Cambiar estado del embarque ${shipment.eco ?? ""}`}
          className="inline-flex items-center gap-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          {badge}
          {busy ? <Loader2 className="size-3 animate-spin" /> : <ChevronDown className="text-muted-foreground size-3 shrink-0" />}
        </DropdownMenuTrigger>
        {/* 41 estados: agrupados por etapa y con scroll para que quepan en pantalla. */}
        <DropdownMenuContent align="start" className="max-h-[min(70vh,32rem)] overflow-y-auto">
          {SHIPMENT_STATUS_GROUPS.map((g, gi) => (
            <DropdownMenuGroup key={g.value}>
              {gi > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="text-muted-foreground text-[10px] tracking-wide uppercase">{g.label}</DropdownMenuLabel>
              {SHIPMENT_STATUSES.filter((st) => st.group === g.value).map((st) => (
                <DropdownMenuItem key={st.value} disabled={st.value === shipment.status} onSelect={() => onChange(st.value)}>
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: st.solid }} aria-hidden />
                  {st.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function getColumns(incidentTypes: { value: string; label: string; color?: string | null }[], showSale: boolean): ColumnDef<Shipment>[] {
  const columns: ColumnDef<Shipment>[] = [
    {
      id: "search",
      accessorFn: (row) => {
        const itLabel = shipmentIncidentTypes(row).map((t) => getIncidentTypeLabel(t, incidentTypes)).join(" ");
        return `${row.eco ?? ""} ${row.client ?? ""} ${row.legalName ?? ""} ${row.origin ?? ""} ${row.destination ?? ""} ${row.product ?? ""} ${row.truck ?? ""} ${row.trailer ?? ""} ${row.unit ?? ""} ${row.phone ?? ""} ${row.comments ?? ""} ${row.incident ?? ""} ${row.incidentType ?? ""} ${itLabel}`;
      },
      filterFn: "fuzzy",
      header: () => null,
      cell: () => null,
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: "status",
      header: ({ column }) => <SortableColumnHeader column={column} title="Estado" />,
      cell: ({ row }) => {
        const config = shipmentStatusDisplay(row.getValue<ShipmentStatus>("status"), row.original.incident);
        return (
          <Badge variant="outline" className={`whitespace-nowrap text-xs font-medium border-0 ${config.badgeClass}`}>
            {config.label}
          </Badge>
        );
      },
    },
    {
      accessorKey: "eco",
      header: ({ column }) => <SortableColumnHeader column={column} title="ECO" />,
      cell: ({ row }) => row.getValue("eco") ?? <span className="text-muted-foreground">—</span>,
    },
    {
      accessorKey: "client",
      header: ({ column }) => <SortableColumnHeader column={column} title="Cliente" />,
      cell: ({ row }) => {
        const v = row.getValue<string | null>("client");
        return v ? (
          <span className="block max-w-45 truncate sm:max-w-55" title={v}>
            {v}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
    {
      accessorKey: "origin",
      meta: { className: "hidden @xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Origen" />,
      cell: ({ row }) => row.getValue("origin") ?? <span className="text-muted-foreground">—</span>,
    },
    {
      accessorKey: "destination",
      meta: { className: "hidden @xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Destino" />,
      cell: ({ row }) => row.getValue("destination") ?? <span className="text-muted-foreground">—</span>,
    },
    {
      accessorKey: "pickupDate",
      meta: { className: "hidden @3xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Recolección" />,
      cell: ({ row }) => {
        const v = row.getValue<string | null>("pickupDate");
        return v ? fmtDate(v) : <span className="text-muted-foreground">—</span>;
      },
    },
    {
      accessorKey: "deliveryDate",
      meta: { className: "hidden @3xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Entrega" />,
      cell: ({ row }) => {
        const v = row.getValue<string | null>("deliveryDate");
        return v ? fmtDate(v) : <span className="text-muted-foreground">—</span>;
      },
    },
    {
      accessorKey: "legalName",
      meta: { className: "hidden @4xl/table:table-cell" },
      header: ({ column }) => (
        <SortableColumnHeader column={column} title="Proveedor" />
      ),
      cell: ({ row }) => {
        const v = row.getValue<string | null>("legalName");
        return v ? (
          <span className="block max-w-35 truncate sm:max-w-45" title={v}>
            {v}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
    ...(showSale
      ? [
          {
            accessorKey: "sale",
            header: ({ column }) => <SortableColumnHeader column={column} title="Tarifa de venta" />,
            cell: ({ row }) => {
              const v = row.original.sale;
              return v != null ? (
                <span className="whitespace-nowrap tabular-nums">${formatMxn(v)}</span>
              ) : (
                <span className="text-muted-foreground">—</span>
              );
            },
            enableSorting: false,
          } satisfies ColumnDef<Shipment>,
          {
            id: "total",
            header: () => (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="cursor-help whitespace-nowrap" title={SHIPMENT_TOTAL_FORMULA}>
                    Total
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">{SHIPMENT_TOTAL_FORMULA}</TooltipContent>
              </Tooltip>
            ),
            cell: ({ row }) => {
              const v = shipmentTotal(row.original.cost);
              return v != null ? (
                <span className="whitespace-nowrap tabular-nums">${formatMxn(v)}</span>
              ) : (
                <span className="text-muted-foreground">—</span>
              );
            },
            enableSorting: false,
          } satisfies ColumnDef<Shipment>,
        ]
      : []),
    {
      accessorKey: "comments",
      meta: { className: "hidden @6xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Comentarios" />,
      cell: ({ row }) => {
        const v = row.getValue<string | null>("comments")?.trim();
        if (!v) return <span className="text-muted-foreground">—</span>;
        const shortText = v.length > 48 ? `${v.slice(0, 48)}…` : v;
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="block max-w-50 cursor-default truncate text-left sm:max-w-65">
                {shortText}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-xs whitespace-pre-wrap">
              {v}
            </TooltipContent>
          </Tooltip>
        );
      },
    },
    {
      accessorKey: "incidentType",
      meta: { className: "hidden @5xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Tipos de incidencia" />,
      cell: ({ row }) => {
        // Cada tipo con el color que se le eligió en "Tipos de incidencia".
        return <IncidentTypeBadges values={shipmentIncidentTypes(row.original)} types={incidentTypes} />;
      },
    },
    {
      accessorKey: "phone",
      meta: { className: "hidden @5xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Celular" />,
      cell: ({ row }) => {
        const v = row.getValue<string | null>("phone");
        return v ? (
          <span className="whitespace-nowrap font-mono text-xs">{formatPhone(v)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
    {
      accessorKey: "incident",
      meta: { className: "hidden @6xl/table:table-cell" },
      header: ({ column }) => <SortableColumnHeader column={column} title="Incidencia" />,
      cell: ({ row }) => {
        const v = row.getValue<string | null>("incident")?.trim();
        if (!v) return <span className="text-muted-foreground">—</span>;
        const display = formatIncidentYesNo(v);
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="block max-w-35 cursor-default truncate sm:max-w-45">{display}</span>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-xs whitespace-pre-wrap">
              {display}
            </TooltipContent>
          </Tooltip>
        );
      },
    },
  ];
  return columns;
}

function getRowClassName(shipment: Shipment): string {
  return shipmentStatusDisplay(shipment.status, shipment.incident).rowClass;
}

interface ShipmentsTableProps {
  apiEndpoint?: string;
  detailBasePath?: string;
  /** Dirección elimina siempre (cerrados, confirmando su correo); el colaborador según su permiso. */
  isAdmin?: boolean;
}

export function ShipmentsTable({
  apiEndpoint = "/api/admin/shipments",
  detailBasePath = "/admin/dashboard/shipments",
  isAdmin = true,
}: ShipmentsTableProps = {}) {
  const endpoint = apiEndpoint;
  const detailBase = detailBasePath;
  const router = useRouter();
  const incidentTypes = useIncidentTypes();
  const [compactView, setCompactView] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 1500
  );

  const [statusFilter, setStatusFilter] = useState<string>(STATUS_FILTER_ALL);
  const [pickupFrom, setPickupFrom] = useState("");
  const [pickupTo, setPickupTo] = useState("");
  const [incidentFilter, setIncidentFilter] = useState<string>(STATUS_FILTER_ALL);

  const filters: Record<string, string> = {
    ...(statusFilter !== STATUS_FILTER_ALL ? { status: statusFilter } : {}),
    ...(pickupFrom ? { pickupFrom } : {}),
    ...(pickupTo ? { pickupTo } : {}),
    ...(incidentFilter !== STATUS_FILTER_ALL ? { incident: incidentFilter } : {}),
  };

  const {
    data: shipments,
    total,
    pageIndex,
    pageCount,
    pageSize,
    setPageIndex,
    setPageSize,
    sorting,
    setSorting,
    search,
    setSearch,
    isLoading,
    isFetching,
    error,
    buildQuery,
    refetch,
  } = useServerTable<Shipment>({
    endpoint,
    pageSize: 20,
    filters,
    errorMessage: "Error al cargar embarques",
  });

  // Tarifa de venta y Total aparecen solo cuando la API manda las tarifas (dirección, o colaborador que ve Finanzas).
  const showSale = useMemo(() => shipments.some((s) => "sale" in s), [shipments]);
  const { permissions } = useCollaboratorPermissions();
  const canDelete = isAdmin || Boolean(permissions?.canDeleteShipments);
  const canUpdate = isAdmin || Boolean(permissions?.canUpdateShipments);
  const confirm = useConfirm();
  const [savingStatus, setSavingStatus] = useState<string | null>(null);

  // Cambio rápido de estado desde la tabla. Solo "Cerrado" se confirma: deja
  // el embarque de solo lectura y pasa su registro a finanzas.
  const changeStatus = useCallback(
    async (shipment: Shipment, next: ShipmentStatus) => {
      if (next === "returned") {
        const ok = await confirm({
          title: `¿Cerrar el embarque ${shipment.eco ?? ""}?`.replace(" ?", "?"),
          description: "Queda de solo lectura y su registro pasa a la tabla de finanzas. Para volver a editarlo hay que reabrirlo confirmando el correo.",
          confirmLabel: "Cerrar embarque",
        });
        if (!ok) return;
      }
      setSavingStatus(shipment.id);
      try {
        const res = await fetch(`${endpoint}/${shipment.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "No se pudo cambiar el estado.");
        toast.success(`Estado: ${SHIPMENT_STATUS_CONFIG[next].label}.`);
        refetch();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "No se pudo cambiar el estado.");
      } finally {
        setSavingStatus(null);
      }
    },
    [confirm, endpoint, refetch]
  );
  const [deleting, setDeleting] = useState<Shipment | null>(null);
  const unitTypes = useUnitTypes();
  const [generating, setGenerating] = useState<string | null>(null);

  const generatePdf = useCallback(
    async (shipment: Shipment) => {
      const missing = shipmentLetterMissing(shipment);
      if (missing.length) {
        toast.error(`Para las cartas falta: ${missing.join(", ")}.`);
        return;
      }
      const unitLabel = unitTypes.find((u) => u.value === shipment.unit)?.label ?? shipment.unit ?? "";
      setGenerating(shipment.id);
      try {
        // Un solo PDF: primero la carta de instrucciones y después la carta porte.
        await downloadShipmentLetters(instructionLetterFromShipment(shipment, unitLabel), shipment.cartaPorte);
      } catch (e) {
        console.error(e);
        toast.error("No se pudieron generar las cartas.");
      } finally {
        setGenerating(null);
      }
    },
    [unitTypes]
  );

  // Imagen cuadrada de seguimiento para mandarle al cliente por WhatsApp:
  // primero se ve en una vista previa y desde ahí se descarga o se copia.
  const [trackingPreview, setTrackingPreview] = useState<TrackingPreview | null>(null);
  const closeTrackingPreview = useCallback(() => {
    setTrackingPreview((cur) => {
      if (cur) URL.revokeObjectURL(cur.url);
      return null;
    });
  }, []);
  const downloadTracking = useCallback(async (shipment: Shipment) => {
    setGenerating(shipment.id);
    try {
      const res = await fetch(`/api/shipments/${shipment.id}/tracking-image`);
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error ?? "No se pudo generar la imagen.");
      }
      const blob = await res.blob();
      setTrackingPreview({ url: URL.createObjectURL(blob), blob, fileName: trackingFileName(shipment.eco), eco: shipment.eco });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar la imagen.");
    } finally {
      setGenerating(null);
    }
  }, []);

  // Varios embarques elegidos (se conservan al cambiar de página) para mandar
  // un solo seguimiento en imagen o PDF.
  const [picked, setPicked] = useState<{ id: string; eco: string | null }[]>([]);
  const togglePicked = useCallback((shipment: Shipment) => {
    setPicked((prev) => {
      if (prev.some((p) => p.id === shipment.id)) return prev.filter((p) => p.id !== shipment.id);
      if (prev.length >= TRACKING_MAX) {
        toast.error(`Elige máximo ${TRACKING_MAX} embarques por seguimiento.`);
        return prev;
      }
      return [...prev, { id: shipment.id, eco: shipment.eco }];
    });
  }, []);
  const [boardBusy, setBoardBusy] = useState<"image" | "pdf" | null>(null);
  const trackingBoard = useCallback(
    async (format: "image" | "pdf") => {
      if (picked.length === 0) return;
      setBoardBusy(format);
      const ids = picked.map((p) => p.id).join(",");
      try {
        const res = await fetch(`/api/shipments/tracking?ids=${ids}${format === "pdf" ? "&format=json" : ""}`);
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo generar el seguimiento.");
        if (format === "image") {
          const blob = await res.blob();
          setTrackingPreview({ url: URL.createObjectURL(blob), blob, fileName: "seguimiento-embarques.png", eco: null, count: picked.length });
          return;
        }
        const { cards } = (await res.json()) as { cards: TrackingCard[] };
        const [{ pdf }, { TrackingPdf }] = await Promise.all([import("@react-pdf/renderer"), import("./tracking-pdf")]);
        const blob = await pdf(<TrackingPdf cards={cards} logoUrl={`${window.location.origin}/images/logo/jtp-logistics.png`} />).toBlob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "seguimiento-embarques.pdf";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "No se pudo generar el seguimiento.");
      } finally {
        setBoardBusy(null);
      }
    },
    [picked]
  );

  // Incidencias (varios tipos) y calificación del transportista, sin abrir el embarque.
  const [rating, setRating] = useState<Shipment | null>(null);
  const saveIncident = useCallback(
    async (incident: string, types: string[]) => {
      if (!rating) return;
      const res = await fetch(`${endpoint}/${rating.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incident, incidentTypes: types }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo guardar la incidencia.");
    },
    [endpoint, rating]
  );

  const columns = useMemo(() => {
    const select: ColumnDef<Shipment> = {
      id: "select",
      enableSorting: false,
      enableHiding: false,
      header: () => <span className="sr-only">Elegir para seguimiento</span>,
      cell: ({ row }) => (
        // El clic no debe abrir el embarque.
        <div onClick={(e) => e.stopPropagation()} className="flex items-center">
          <input
            type="checkbox"
            checked={picked.some((p) => p.id === row.original.id)}
            onChange={() => togglePicked(row.original)}
            className="accent-primary size-4"
            aria-label={`Elegir el embarque ${row.original.eco ?? ""} para el seguimiento`}
          />
        </div>
      ),
    };
    const base = getColumns(incidentTypes, showSale).map((col) =>
      "accessorKey" in col && col.accessorKey === "status"
        ? ({
            ...col,
            cell: ({ row }) => (
              <StatusCell
                shipment={row.original}
                canEdit={canUpdate}
                busy={savingStatus === row.original.id}
                onChange={(next) => void changeStatus(row.original, next)}
              />
            ),
          } as ColumnDef<Shipment>)
        : col
    );
    const actions: ColumnDef<Shipment> = {
      id: "actions",
      // Pegada al borde derecho: en laptops la tabla se recorre de lado y el
      // botón quedaría escondido al final.
      meta: { className: STICKY_ACTIONS_CLASS },
      enableSorting: false,
      enableHiding: false,
      header: () => <span className="sr-only">Acciones</span>,
      cell: ({ row }) => {
        const shipment = row.original;
        // Cerrado: solo dirección lo elimina.
        const showDelete = canDelete && (isAdmin || !shipmentLockReason(shipment));
        const busy = generating === shipment.id;
        return (
          // El menú vive en un portal, pero sus clics suben por React hasta la fila.
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={`Acciones del embarque ${shipment.eco ?? ""}`}
                  disabled={busy}
                >
                  {busy ? <Loader2 className="size-3.5 animate-spin" /> : <MoreVertical className="size-3.5" />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => generatePdf(shipment)}>
                  <FileText className="size-4" />
                  Carta de instrucciones y carta porte
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void downloadTracking(shipment)}>
                  <ImageDown className="size-4" />
                  Imagen de seguimiento
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setRating(shipment)}>
                  <Star className="size-4" />
                  Incidencias y calificación
                </DropdownMenuItem>
                {showDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(shipment)}>
                      <Trash2 className="size-4" />
                      Eliminar
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    };
    return [select, ...base, actions];
  }, [incidentTypes, showSale, canDelete, isAdmin, generating, generatePdf, canUpdate, savingStatus, changeStatus, downloadTracking, picked, togglePicked]);

  async function deleteShipment(confirmEmail: string) {
    if (!deleting) return;
    const res = await fetch(`${endpoint}/${deleting.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmEmail }),
    });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo eliminar.");
    toast.success("Embarque eliminado.");
    refetch();
  }

  const hasActiveQuery =
    search.trim() !== "" || Object.keys(filters).length > 0;

  const clearFilters = useCallback(() => {
    setStatusFilter(STATUS_FILTER_ALL);
    setPickupFrom("");
    setPickupTo("");
    setIncidentFilter(STATUS_FILTER_ALL);
  }, []);

  useEffect(() => {
    const onResize = () => {
      setCompactView(window.innerWidth < 1500);
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Exportar: todas las filas con la búsqueda, los filtros y el orden actuales.
  const fetchAllForExport = useCallback(async () => {
    const res = await fetch(`${endpoint}?${buildQuery({ all: "1" })}`);
    if (!res.ok) throw new Error();
    const rows = ((await res.json()) as { data: Shipment[] }).data;
    // Sin orden elegido (o al ordenar por ECO), los J-XXX salen por número: J - 9 antes que J - 10.
    const sort = sorting[0];
    if (!sort) return sortByEco(rows);
    if (sort.id === "eco") return sortByEco(rows, sort.desc ? "desc" : "asc");
    return rows;
  }, [buildQuery, endpoint, sorting]);

  if (isLoading) return <DataTableSkeleton />;
  if (error) return <p className="text-destructive text-sm">{error}</p>;
  if (total === 0 && !hasActiveQuery) {
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
        No hay embarques registrados.
      </p>
    );
  }

  return (
    <>
    <TrackingImageDialog preview={trackingPreview} onClose={closeTrackingPreview} />
    <IncidentRatingDialog
      target={
        rating && {
          id: rating.id,
          eco: rating.eco,
          legalName: rating.legalName,
          pickupDate: rating.pickupDate,
          deliveryDate: rating.deliveryDate,
          createdAt: rating.createdAt,
          incident: rating.incident,
          incidentTypes: shipmentIncidentTypes(rating),
        }
      }
      scope="operativa"
      saveIncident={saveIncident}
      incidentLocked={
        !rating
          ? null
          : !canUpdate
            ? "No tienes permiso para editar embarques; sí puedes calificar al transportista."
            : shipmentLockReason(rating)
              ? "Embarque cerrado: para cambiar su incidencia hay que reabrirlo. La incidencia financiera se registra en Finanzas."
              : null
      }
      onClose={() => setRating(null)}
      onSaved={() => {
        setRating(null);
        refetch();
      }}
    />
    {picked.length > 0 && (
      <div className="bg-primary/5 border-primary/30 mb-3 flex flex-col gap-2 rounded-lg border p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <span>
          <b>{picked.length}</b> {picked.length === 1 ? "embarque elegido" : "embarques elegidos"} para el seguimiento
          <span className="text-muted-foreground"> · {picked.map((p) => p.eco ?? "sin ECO").join(", ")}</span>
        </span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => setPicked([])} disabled={boardBusy !== null}>
            Quitar selección
          </Button>
          <Button size="sm" variant="outline" onClick={() => void trackingBoard("pdf")} disabled={boardBusy !== null}>
            {boardBusy === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
            Seguimiento en PDF
          </Button>
          <Button size="sm" onClick={() => void trackingBoard("image")} disabled={boardBusy !== null}>
            {boardBusy === "image" ? <Loader2 className="size-4 animate-spin" /> : <ImageDown className="size-4" />}
            Seguimiento en imagen
          </Button>
        </div>
      </div>
    )}
    <RowDeleteDialog
      open={deleting !== null}
      title="¿Eliminar embarque?"
      description={
        <>
          Se eliminará el embarque <strong>{deleting?.eco ?? "sin ECO"}</strong>
          {deleting?.origin || deleting?.destination ? ` (${deleting?.origin ?? "—"} → ${deleting?.destination ?? "—"})` : ""} junto con sus
          tarifas en Finanzas. Las facturas que se hayan hecho de él se conservan. No se puede deshacer.
        </>
      }
      requireEmail={deleting !== null && shipmentLockReason(deleting) !== null}
      onConfirm={deleteShipment}
      onClose={() => setDeleting(null)}
    />
    <DataTable<Shipment, unknown>
      exportTitle="Tabla de embarques"
      fetchAllForExport={fetchAllForExport}
      key={compactView ? "shipments-compact" : "shipments-full"}
      columns={columns}
      data={shipments}
      filterPlaceholder="Buscar…"
      manualPagination
      pageCount={pageCount}
      pageIndex={pageIndex}
      totalCount={total}
      onPageChange={setPageIndex}
      pageSize={pageSize}
      onPageSizeChange={setPageSize}
      manualSorting
      sorting={sorting}
      onSortingChange={setSorting}
      search={search}
      onSearchChange={setSearch}
      isFetching={isFetching}
      initialColumnVisibility={
        compactView
          ? {
              search: false,
              legalName: false,
              comments: false,
              phone: false,
              incident: false,
              incidentType: false,
            }
          : { search: false }
      }
      getRowId={(row) => row.id}
      onRowClick={(shipment) => router.push(`${detailBase}/${shipment.id}`)}
      getRowClassName={getRowClassName}
      searchOnOwnRow
      toolbar={
        // Un solo renglón en escritorio: estado, incidencia, las dos fechas, "Limpiar
        // filtros" y (lo pone la tabla) "Exportar", todos alineados abajo.
        <div className="flex w-full min-w-0 flex-col gap-3 sm:w-auto sm:flex-1 sm:flex-row sm:flex-wrap sm:items-end sm:gap-2">
          {/* flex + gap (no space-y): la lista trae un elemento oculto que con
              space-y sumaba margen y subía "Estado" sobre las fechas. */}
          <div className="flex w-full flex-col gap-1.5 sm:w-52">
            <Label htmlFor="shipment-filter-status" className="text-xs text-muted-foreground">
              Estado
            </Label>
            <AppSelect
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v || STATUS_FILTER_ALL)}
              options={[{value: STATUS_FILTER_ALL, label: "Todos los estados"}, ...(Object.keys(SHIPMENT_STATUS_CONFIG) as ShipmentStatus[]).map((key) => ({value: key, label: SHIPMENT_STATUS_CONFIG[key].label}))]}
              className="w-full"
            />
          </div>
          <div className="flex w-full flex-col gap-1.5 sm:w-40">
            <Label htmlFor="shipment-filter-incident" className="text-xs text-muted-foreground">
              Incidencia
            </Label>
            <AppSelect
              value={incidentFilter}
              onValueChange={(v) => setIncidentFilter(v || STATUS_FILTER_ALL)}
              options={[
                { value: STATUS_FILTER_ALL, label: "Todas" },
                { value: "si", label: "Con incidencia" },
                { value: "no", label: "Sin incidencia" },
              ]}
              className="w-full"
            />
          </div>
          {/* Un solo calendario de recolección: se eligen inicio y fin en el mismo. */}
          <div className="flex min-w-0 flex-col gap-1.5 sm:w-56">
            <Label htmlFor="shipment-filter-pickup" className="text-xs text-muted-foreground">
              Recolección
            </Label>
            <DateRangePicker
              id="shipment-filter-pickup"
              from={pickupFrom}
              to={pickupTo}
              onChange={(from, to) => {
                setPickupFrom(from);
                setPickupTo(to);
              }}
            />
          </div>
          <div className="flex w-full flex-col gap-2 sm:ml-auto sm:w-auto sm:shrink-0 sm:flex-row">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          </div>
        </div>
      }
    />
    </>
  );
}
